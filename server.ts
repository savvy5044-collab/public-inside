import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'crypto';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// ---------------------------------------------------------------------------
// Gemini Client
// ---------------------------------------------------------------------------
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function isSafeString(value: unknown, maxLen: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= maxLen;
}

function sanitizeUrl(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim()) return '';
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

// ---------------------------------------------------------------------------
// Sliding-window Rate Limiter (in-memory per-IP)
// ---------------------------------------------------------------------------
function createRateLimiter(maxRequests: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = (req.headers['x-forwarded-for']?.toString().split(',')[0] ?? req.socket.remoteAddress ?? 'unknown').trim();
    const now = Date.now();
    const timestamps = (hits.get(ip) ?? []).filter((ts) => now - ts < windowMs);
    if (timestamps.length >= maxRequests) {
      res.status(429).json({
        error: '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.',
      });
      return;
    }
    timestamps.push(now);
    hits.set(ip, timestamps);
    if (hits.size > 2000) {
      for (const [k, v] of hits.entries()) {
        if (v.every((ts) => now - ts >= windowMs)) hits.delete(k);
      }
    }
    next();
  };
}

// ---------------------------------------------------------------------------
// Admin Auth (scrypt + random salt + timingSafeEqual + in-memory Bearer)
// ---------------------------------------------------------------------------
interface PasswordHashRecord {
  salt: string;
  hash: string;
}

const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours
let claimedAdminHash: PasswordHashRecord | null = null;
const adminSessions = new Map<string, number>(); // token -> expiresAt

function getEnvPasscode(): string {
  return process.env.ADMIN_PASSCODE?.trim() ?? '';
}

function hashPasscode(passcode: string): PasswordHashRecord {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function verifyPasscodeRecord(passcode: string, record: PasswordHashRecord): boolean {
  const candidate = crypto.scryptSync(passcode, record.salt, 64);
  const expected = Buffer.from(record.hash, 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

function verifyAdminPasscode(passcode: string): boolean {
  const envPasscode = getEnvPasscode();
  if (envPasscode) {
    const a = crypto.createHash('sha256').update(passcode).digest();
    const b = crypto.createHash('sha256').update(envPasscode).digest();
    return crypto.timingSafeEqual(a, b);
  }
  if (claimedAdminHash) {
    return verifyPasscodeRecord(passcode, claimedAdminHash);
  }
  return false;
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token.length > 0 ? token : null;
}

function isTokenValid(token: string | null): boolean {
  if (!token) return false;
  const expiresAt = adminSessions.get(token);
  if (!expiresAt) return false;
  if (Date.now() > expiresAt) {
    adminSessions.delete(token);
    return false;
  }
  return true;
}

function requireAdminAuth(req: Request, res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  if (!isTokenValid(token)) {
    res.status(401).json({
      error: '관리자 인증이 필요합니다. 로그인 후 다시 시도해 주세요.',
      code: 'ADMIN_AUTH_REQUIRED',
    });
    return;
  }
  next();
}

// ---------------------------------------------------------------------------
// In-memory Server Snapshot Backup & Collector Status
// ---------------------------------------------------------------------------
interface BackupSnapshot {
  mode: 'LIVE' | 'DEMO';
  savedAt: string;
  institutionCount: number;
  postingCount: number;
  data: unknown;
}

let serverBackups: { LIVE: BackupSnapshot | null; DEMO: BackupSnapshot | null } = {
  LIVE: null,
  DEMO: null,
};

interface CollectorLogServerEntry {
  id: string;
  sourceName: string;
  url: string;
  status: 'SUCCESS' | 'PARTIAL' | 'FAILED' | 'SKIPPED';
  recordsChecked: number;
  recordsUpdated: number;
  httpStatus: number | null;
  message: string;
  ranAt: string;
}

// Hardcoded allowlist of official public-sector domains (prevents SSRF)
const OFFICIAL_COLLECTOR_SOURCES = [
  { name: 'ALIO 공공기관 경영정보 공개시스템', url: 'https://www.alio.go.kr', category: 'ALIO' },
  { name: 'JOB-ALIO 공공기관 채용정보시스템', url: 'https://job.alio.go.kr', category: 'JOB_ALIO' },
  { name: '공공데이터포털', url: 'https://www.data.go.kr', category: 'DATA_GO_KR' },
  { name: 'NCS 국가직무능력표준', url: 'https://www.ncs.go.kr', category: 'NCS' },
  { name: '클린아이 지방공기업 경영정보', url: 'https://www.cleaneye.go.kr', category: 'CLEANEYE' },
] as const;

let lastCollectorRunAt: string | null = null;
let collectorLogs: CollectorLogServerEntry[] = [
  {
    id: 'init-scheduler',
    sourceName: '자동 수집 스케줄러',
    url: 'https://www.alio.go.kr',
    status: 'SKIPPED',
    recordsChecked: 0,
    recordsUpdated: 0,
    httpStatus: null,
    message: '외부 공공 API 키 및 정기 스케줄러(Cron) 미연동 상태입니다. 관리자 수동 연결 점검만 지원합니다.',
    ranAt: new Date().toISOString(),
  },
];

async function checkOfficialSourceReachability(url: string): Promise<{ ok: boolean; status: number | null; note: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, {
      method: 'HEAD',
      redirect: 'manual',
      signal: controller.signal,
      headers: { 'User-Agent': 'PUBLIC-INSIDE-HealthCheck/1.0' },
    });
    const ok = res.status >= 200 && res.status < 400;
    return { ok, status: res.status, note: ok ? `응답 정상 (HTTP ${res.status})` : `응답 코드 확인 필요 (HTTP ${res.status})` };
  } catch (err) {
    const message = err instanceof Error ? err.message : '연결 실패';
    return { ok: false, status: null, note: `외부 접근 제한 또는 타임아웃 (${message.slice(0, 60)})` };
  } finally {
    clearTimeout(timeout);
  }
}

// ---------------------------------------------------------------------------
// Allowed Multimodal MIME Types for AI Posting Extractor
// ---------------------------------------------------------------------------
const ALLOWED_UPLOAD_MIMES = new Set(['application/pdf', 'image/png', 'image/jpeg', 'image/webp']);
const MAX_BASE64_LENGTH = 8_500_000; // ~6MB decoded

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  const apiLimiter = createRateLimiter(120, 60_000);
  const sensitiveLimiter = createRateLimiter(20, 60_000);
  app.use('/api', apiLimiter);

  // Health Check
  app.get('/api/health', (_req, res) => {
    const geminiConfigured = Boolean(getGeminiClient());
    res.json({
      status: 'ok',
      geminiConfigured,
      adminEnvConfigured: Boolean(getEnvPasscode()),
      schedulerStatus: 'NOT_CONNECTED',
      timestamp: new Date().toISOString(),
      mode: isProduction ? 'production' : 'development',
    });
  });

  // -------------------------------------------------------------------------
  // Admin Auth Endpoints
  // -------------------------------------------------------------------------
  app.get('/api/admin/auth/status', (req, res) => {
    const envConfigured = Boolean(getEnvPasscode());
    const setupRequired = !envConfigured && claimedAdminHash === null;
    const authenticated = isTokenValid(extractBearerToken(req));
    res.json({
      setupRequired,
      authenticated,
      envConfigured,
      authSource: envConfigured ? 'ENV' : claimedAdminHash ? 'CLAIMED_LOCAL' : 'NONE',
    });
  });

  app.post('/api/admin/auth/setup', sensitiveLimiter, (req, res) => {
    if (getEnvPasscode()) {
      res.status(409).json({ error: '환경변수(ADMIN_PASSCODE)가 이미 설정되어 있습니다.' });
      return;
    }
    if (claimedAdminHash !== null) {
      res.status(409).json({ error: '초기 관리자 비밀번호가 이미 설정되었습니다. 로그인해 주세요.' });
      return;
    }
    const { passcode } = req.body ?? {};
    if (typeof passcode !== 'string' || passcode.trim().length < 8 || passcode.length > 128) {
      res.status(400).json({ error: '관리자 비밀번호는 8자 이상 128자 이하로 설정해 주세요.' });
      return;
    }
    claimedAdminHash = hashPasscode(passcode.trim());
    const token = crypto.randomBytes(32).toString('hex');
    adminSessions.set(token, Date.now() + SESSION_TTL_MS);
    res.status(201).json({
      token,
      expiresInMs: SESSION_TTL_MS,
      authSource: 'CLAIMED_LOCAL',
    });
  });

  app.post('/api/admin/auth/login', sensitiveLimiter, (req, res) => {
    const envConfigured = Boolean(getEnvPasscode());
    if (!envConfigured && claimedAdminHash === null) {
      res.status(409).json({ error: '초기 관리자 비밀번호 설정이 먼저 필요합니다.', setupRequired: true });
      return;
    }
    const { passcode } = req.body ?? {};
    if (typeof passcode !== 'string' || !passcode.trim()) {
      res.status(400).json({ error: '관리자 비밀번호를 입력해 주세요.' });
      return;
    }
    if (!verifyAdminPasscode(passcode.trim())) {
      res.status(401).json({ error: '비밀번호가 일치하지 않습니다.' });
      return;
    }
    const token = crypto.randomBytes(32).toString('hex');
    adminSessions.set(token, Date.now() + SESSION_TTL_MS);
    res.json({
      token,
      expiresInMs: SESSION_TTL_MS,
      authSource: envConfigured ? 'ENV' : 'CLAIMED_LOCAL',
    });
  });

  app.post('/api/admin/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) adminSessions.delete(token);
    res.json({ ok: true });
  });

  // -------------------------------------------------------------------------
  // Protected Backup & Restore Endpoints (server memory snapshot)
  // -------------------------------------------------------------------------
  app.get('/api/admin/backup', requireAdminAuth, (req, res) => {
    const mode = req.query.mode === 'DEMO' ? 'DEMO' : 'LIVE';
    const snap = serverBackups[mode];
    res.json({
      mode,
      backup: snap,
      summary: {
        hasLiveBackup: Boolean(serverBackups.LIVE),
        liveSavedAt: serverBackups.LIVE?.savedAt ?? null,
        hasDemoBackup: Boolean(serverBackups.DEMO),
        demoSavedAt: serverBackups.DEMO?.savedAt ?? null,
      },
    });
  });

  app.post('/api/admin/backup', requireAdminAuth, (req, res) => {
    const { mode, dataset } = req.body ?? {};
    if (mode !== 'LIVE' && mode !== 'DEMO') {
      res.status(400).json({ error: '유효하지 않은 데이터 모드입니다 (LIVE 또는 DEMO).' });
      return;
    }
    if (!dataset || typeof dataset !== 'object' || (dataset as { mode?: string }).mode !== mode) {
      res.status(400).json({ error: '데이터셋 모드 불일치로 백업을 거부했습니다.' });
      return;
    }
    const institutions = Array.isArray((dataset as { institutions?: unknown[] }).institutions)
      ? (dataset as { institutions: unknown[] }).institutions
      : [];
    const postings = Array.isArray((dataset as { postings?: unknown[] }).postings)
      ? (dataset as { postings: unknown[] }).postings
      : [];

    const snapshot: BackupSnapshot = {
      mode,
      savedAt: new Date().toISOString(),
      institutionCount: institutions.length,
      postingCount: postings.length,
      data: dataset,
    };
    serverBackups = { ...serverBackups, [mode]: snapshot };
    res.status(201).json({
      ok: true,
      savedAt: snapshot.savedAt,
      mode: snapshot.mode,
      institutionCount: snapshot.institutionCount,
      postingCount: snapshot.postingCount,
    });
  });

  // -------------------------------------------------------------------------
  // Collector Status (public summary) & Manual Reachability Trigger (protected)
  // -------------------------------------------------------------------------
  app.get('/api/collector/status', (_req, res) => {
    res.json({
      schedulerStatus: 'NOT_CONNECTED',
      schedulerNote: '자동 스케줄러(Cron) 및 공공데이터포털 OpenAPI 인증키 미연동. 수동 연결 상태 점검만 지원합니다.',
      lastRunAt: lastCollectorRunAt,
      sources: OFFICIAL_COLLECTOR_SOURCES,
      logs: collectorLogs.slice(0, 20),
    });
  });

  app.post('/api/collector/run', sensitiveLimiter, requireAdminAuth, async (_req, res) => {
    const ranAt = new Date().toISOString();
    const results = await Promise.all(
      OFFICIAL_COLLECTOR_SOURCES.map(async (src) => {
        const check = await checkOfficialSourceReachability(src.url);
        const entry: CollectorLogServerEntry = {
          id: `col-${Date.now()}-${src.category}`,
          sourceName: src.name,
          url: src.url,
          status: check.ok ? 'PARTIAL' : 'FAILED',
          recordsChecked: 1,
          recordsUpdated: 0,
          httpStatus: check.status,
          message: `${check.note} · 자동 파싱/스케줄러 미연동 (공식 API 키 필요)`,
          ranAt,
        };
        return entry;
      })
    );
    lastCollectorRunAt = ranAt;
    collectorLogs = [...results, ...collectorLogs].slice(0, 30);
    res.json({
      ranAt,
      schedulerStatus: 'NOT_CONNECTED',
      results,
      logs: collectorLogs.slice(0, 20),
    });
  });

  // -------------------------------------------------------------------------
  // Route 1: AI Career Consultant — strictly grounded in provided snapshot
  // -------------------------------------------------------------------------
  app.post('/api/ai/consult', sensitiveLimiter, async (req, res) => {
    try {
      const { question, dataMode, institutions, postings, userProfile, deterministicSummary } = req.body ?? {};
      if (!isSafeString(question, 1000)) {
        res.status(400).json({ error: '질문을 1자 이상 1,000자 이하로 입력해 주세요.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'GEMINI_API_KEY가 설정되어 있지 않아 AI 응답을 생성할 수 없습니다. 아래 데이터베이스 기반 검색 결과는 계속 확인할 수 있습니다.',
          code: 'GEMINI_NOT_CONFIGURED',
        });
        return;
      }

      const activeMode = dataMode === 'DEMO' ? 'DEMO' : 'LIVE';
      const safeInstitutions = Array.isArray(institutions) ? institutions.slice(0, 30) : [];
      const safePostings = Array.isArray(postings) ? postings.slice(0, 40) : [];

      const systemInstruction = `당신은 '공기업 인사이드(PUBLIC INSIDE)'의 데이터 기반 AI 취업 컨설턴트입니다.
현재 데이터 모드: ${activeMode === 'LIVE' ? 'LIVE (실제 ALIO 2025 결산 공식 데이터 기반)' : 'DEMO (가상 테스트 데이터)'}.

절대 원칙:
1. 반드시 전달된 JSON 데이터베이스(institutions, postings, userProfile, deterministicSummary)에 존재하는 수치·기관명·자격증·어학조건·출처 URL만 근거로 답변하세요.
2. 데이터베이스에 없는 연봉, 전산직 별도 급여, 근속연수, 직원 수, 채용 인원, 경쟁률, 합격 확률, 마감일, 출처 URL을 절대 임의로 생성하거나 추측하지 마세요.
3. 정보가 없거나 null/"미공개"/"미확인"/"미정"인 항목은 반드시 "데이터 미공개/미확인으로 확인 불가"라고 정직하게 밝히세요.
4. "지원 조건 충족"을 "합격 가능성 높음" 또는 퍼센트 확률로 표현하지 마세요.
5. 한국어로 명확하고 구조화된 분석(핵심 결론, 근거 수치 비교, 실행 전략, 데이터 한계 안내)을 제공하세요.
6.referencedInstitutionIds에는 답변에서 직접 언급한 기관의 id 값을 정확히 넣고, referencedSources에는 해당 기관들의 공식 출처(url, name)를 그대로 옮겨 담으세요.`;

      const promptPayload = JSON.stringify({
        dataMode: activeMode,
        question: question.trim(),
        userProfile: userProfile ?? null,
        deterministicSummary: deterministicSummary ?? null,
        institutions: safeInstitutions,
        postings: safePostings,
      });

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: systemInstruction,
        input: `다음 데이터베이스 스냅샷과 사용자 질문을 분석하여 JSON으로 답변하세요.\n\n${promptPayload}`,
        store: false,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: {
                type: 'string',
                description: '질문에 대한 핵심 결론 2~3문장',
              },
              detectedFilters: {
                type: 'object',
                properties: {
                  regions: { type: 'array', items: { type: 'string' } },
                  jobFamilies: { type: 'array', items: { type: 'string' } },
                  noLanguageRequired: { type: 'boolean' },
                  certificatesMentioned: { type: 'array', items: { type: 'string' } },
                  comparisonTargets: { type: 'array', items: { type: 'string' } },
                  sortPreference: { type: 'string' },
                },
              },
              keyFindings: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    detail: { type: 'string' },
                    institutionNames: { type: 'array', items: { type: 'string' } },
                  },
                  required: ['title', 'detail'],
                },
              },
              actionableAdvice: {
                type: 'array',
                items: { type: 'string' },
              },
              referencedInstitutionNames: {
                type: 'array',
                items: { type: 'string' },
              },
              referencedInstitutionIds: {
                type: 'array',
                items: { type: 'string' },
              },
              referencedSources: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    label: { type: 'string' },
                    url: { type: 'string' },
                  },
                  required: ['label', 'url'],
                },
              },
              dataDisclaimer: {
                type: 'string',
                description: 'LIVE/DEMO 여부 및 미공개/확인불가 항목 안내 1문장',
              },
            },
            required: ['summary', 'keyFindings', 'actionableAdvice', 'dataDisclaimer'],
          },
        },
      });

      const text = interaction.output_text?.trim();
      if (!text) {
        res.status(502).json({ error: 'Gemini 응답이 비어 있습니다. 잠시 후 다시 시도해 주세요.' });
        return;
      }

      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(text) as Record<string, unknown>;
      } catch {
        res.status(502).json({ error: 'AI 응답 형식을 해석하지 못했습니다. 다시 시도해 주세요.' });
        return;
      }

      // Sanitize any returned source URLs server-side
      if (Array.isArray(parsed.referencedSources)) {
        parsed.referencedSources = parsed.referencedSources
          .map((s) => {
            if (!s || typeof s !== 'object') return null;
            const rec = s as { label?: unknown; url?: unknown };
            const clean = sanitizeUrl(rec.url);
            if (!clean) return null;
            return { label: typeof rec.label === 'string' ? rec.label.slice(0, 80) : clean, url: clean };
          })
          .filter(Boolean);
      }

      res.json({
        result: parsed,
        model: 'gemini-helium',
        dataMode: activeMode,
        generatedAt: new Date().toISOString(),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : '알 수 없는 서버 오류';
      const status = message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID') ? 401 : 500;
      res.status(status).json({
        error:
          status === 401
            ? 'Gemini API 키가 유효하지 않거나 권한이 없습니다. Settings > Secrets에서 확인해 주세요.'
            : `AI 분석 요청 중 오류가 발생했습니다: ${message}`,
      });
    }
  });

  // -------------------------------------------------------------------------
  // Route 2: Multimodal PDF / Image / Text Posting Extractor
  // -------------------------------------------------------------------------
  app.post('/api/ai/extract-posting', sensitiveLimiter, async (req, res) => {
    try {
      const { rawText, sourceUrl, fileBase64, mimeType, fileName } = req.body ?? {};
      const hasFile = typeof fileBase64 === 'string' && fileBase64.trim().length > 0;
      const hasText = typeof rawText === 'string' && rawText.trim().length > 0;

      if (!hasFile && !hasText) {
        res.status(400).json({ error: '분석할 채용공고 본문 텍스트 또는 PDF/이미지 파일을 입력해 주세요.' });
        return;
      }
      if (hasText && rawText.length > 25000) {
        res.status(400).json({ error: '본문 텍스트는 25,000자 이하로 입력해 주세요.' });
        return;
      }

      let cleanMime = '';
      let cleanBase64 = '';
      if (hasFile) {
        if (typeof mimeType !== 'string' || !ALLOWED_UPLOAD_MIMES.has(mimeType)) {
          res.status(400).json({ error: '지원하지 않는 파일 형식입니다. (PDF, PNG, JPG, WEBP 가능)' });
          return;
        }
        cleanMime = mimeType;
        cleanBase64 = fileBase64.includes(',') ? fileBase64.split(',')[1].trim() : fileBase64.trim();
        if (cleanBase64.length > MAX_BASE64_LENGTH) {
          res.status(400).json({ error: '파일 크기가 너무 큽니다. (약 6MB 이하 권장)' });
          return;
        }
      }

      const cleanSourceUrl = sanitizeUrl(sourceUrl);
      const cleanFileName = typeof fileName === 'string' ? fileName.slice(0, 120) : undefined;

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'GEMINI_API_KEY가 설정되어 있지 않아 AI 공고 추출을 실행할 수 없습니다.',
          code: 'GEMINI_NOT_CONFIGURED',
        });
        return;
      }

      const systemInstruction = `당신은 공공기관 채용공고(PDF/이미지/텍스트) 구조화 추출 도구입니다.
규칙:
1. 첨부된 문서/이미지 또는 본문에 명시적으로 적힌 사실만 추출하세요.
2. 문서에 없는 정보는 빈 문자열("") 또는 빈 배열([]) 또는 null로 두세요. 절대 추측하거나 만들어내지 마세요.
3. sourceQuotes 배열에는 핵심 항목(기관명, 필수자격증, 어학조건, 채용인원, 마감일 등)을 추출한 근거 원문 문장과 가능하면 페이지 위치(pageHint)를 함께 기록하세요.`;

      const instructionPrompt = `다음 채용공고에서 구조화된 채용 정보를 추출해 주세요.
출처 URL: ${cleanSourceUrl || '미입력'}
파일명: ${cleanFileName || '텍스트 직접 입력'}
${hasText ? `\n추가 본문:\n${rawText.trim()}` : ''}`;

      const inputContent = hasFile
        ? [
            {
              type: (cleanMime === 'application/pdf' ? 'document' : 'image') as 'document' | 'image',
              mime_type: cleanMime,
              data: cleanBase64,
            },
            {
              type: 'text' as const,
              text: instructionPrompt,
            },
          ]
        : instructionPrompt;

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: systemInstruction,
        input: inputContent,
        store: false,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              institutionName: { type: 'string' },
              title: { type: 'string' },
              region: { type: 'string' },
              workLocation: { type: 'string' },
              jobFamily: { type: 'string' },
              hireType: { type: 'string', description: '신입 | 경력 | 신입·경력 중 하나 또는 미확인' },
              employmentType: { type: 'string', description: '정규직 | 무기계약직 | 계약직 중 하나 또는 미확인' },
              headcount: { type: ['integer', 'null'] },
              educationRequirement: { type: 'string' },
              experienceRequirement: { type: 'string' },
              requiredCertificates: { type: 'array', items: { type: 'string' } },
              preferredCertificates: { type: 'array', items: { type: 'string' } },
              languageRequirement: { type: 'string' },
              preferredLanguage: { type: 'string' },
              bonusPoints: { type: 'string' },
              restrictions: { type: 'string' },
              ncsSubjects: { type: 'array', items: { type: 'string' } },
              majorSubjects: { type: 'array', items: { type: 'string' } },
              stages: { type: 'array', items: { type: 'string' } },
              openDate: { type: 'string', description: 'YYYY-MM-DD 또는 빈 문자열' },
              closeDate: { type: 'string', description: 'YYYY-MM-DD 또는 빈 문자열' },
              sourceQuotes: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    field: { type: 'string' },
                    quote: { type: 'string' },
                    pageHint: { type: 'string' },
                  },
                  required: ['field', 'quote'],
                },
              },
              missingOrAmbiguousNotes: { type: 'array', items: { type: 'string' } },
            },
            required: ['institutionName', 'title', 'requiredCertificates', 'preferredCertificates', 'missingOrAmbiguousNotes'],
          },
        },
      });

      const text = interaction.output_text?.trim();
      if (!text) {
        res.status(502).json({ error: 'Gemini 추출 결과가 비어 있습니다.' });
        return;
      }

      const extracted = JSON.parse(text);
      res.json({
        extracted,
        sourceUrl: cleanSourceUrl,
        fileName: cleanFileName,
        mimeType: cleanMime || 'text/plain',
        model: 'gemini-helium',
        extractedAt: new Date().toISOString(),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : '알 수 없는 오류';
      res.status(500).json({ error: `공고 추출 중 오류가 발생했습니다: ${message}` });
    }
  });

  // -------------------------------------------------------------------------
  // Route 3: Live Grounded Job Posting Check & Parser (Google Search Grounding)
  // -------------------------------------------------------------------------
  const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

  function extractJsonObject(raw: string): Record<string, unknown> | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      const direct = JSON.parse(trimmed);
      if (direct && typeof direct === 'object' && !Array.isArray(direct)) {
        return direct as Record<string, unknown>;
      }
    } catch {
      // fall through to fenced / substring extraction
    }
    const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenceMatch && fenceMatch[1]) {
      try {
        const fenced = JSON.parse(fenceMatch[1].trim());
        if (fenced && typeof fenced === 'object' && !Array.isArray(fenced)) {
          return fenced as Record<string, unknown>;
        }
      } catch {
        // fall through
      }
    }
    const firstBrace = trimmed.indexOf('{');
    const lastBrace = trimmed.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        const slice = JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
        if (slice && typeof slice === 'object' && !Array.isArray(slice)) {
          return slice as Record<string, unknown>;
        }
      } catch {
        return null;
      }
    }
    return null;
  }

  function computeSafePostingStatus(
    openDate: string,
    closeDate: string,
    suggested: unknown,
    todayStr: string
  ): 'ACTIVE' | 'CLOSING_SOON' | 'UPCOMING' | 'CLOSED' {
    const todayMs = new Date(`${todayStr}T00:00:00Z`).getTime();
    if (ISO_DATE_RE.test(closeDate)) {
      const closeMs = new Date(`${closeDate}T00:00:00Z`).getTime();
      if (!Number.isNaN(closeMs)) {
        const diffDays = Math.round((closeMs - todayMs) / (1000 * 60 * 60 * 24));
        if (diffDays < 0) return 'CLOSED';
        if (ISO_DATE_RE.test(openDate)) {
          const openMs = new Date(`${openDate}T00:00:00Z`).getTime();
          if (!Number.isNaN(openMs) && openMs > todayMs) return 'UPCOMING';
        }
        if (diffDays <= 7) return 'CLOSING_SOON';
        return 'ACTIVE';
      }
    }
    if (ISO_DATE_RE.test(openDate)) {
      const openMs = new Date(`${openDate}T00:00:00Z`).getTime();
      if (!Number.isNaN(openMs) && openMs > todayMs) return 'UPCOMING';
    }
    if (suggested === 'ACTIVE' || suggested === 'CLOSING_SOON' || suggested === 'UPCOMING' || suggested === 'CLOSED') {
      return suggested;
    }
    return 'UPCOMING';
  }

  function sanitizeStringArray(value: unknown, maxItems = 12, maxLen = 80): string[] {
    if (!Array.isArray(value)) return [];
    const out: string[] = [];
    const seen = new Set<string>();
    for (const item of value) {
      if (typeof item !== 'string') continue;
      const clean = item.trim().slice(0, maxLen);
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      out.push(clean);
      if (out.length >= maxItems) break;
    }
    return out;
  }

  app.post('/api/postings/live-sync', sensitiveLimiter, async (req, res) => {
    try {
      const { institutionName, region, websiteUrl, recruitUrl, jobFamilies } = req.body ?? {};
      if (!isSafeString(institutionName, 100)) {
        res.status(400).json({ error: '확인할 기관명(institutionName)이 필요합니다.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'GEMINI_API_KEY가 설정되어 있지 않아 실시간 공고 확인을 실행할 수 없습니다.',
          code: 'GEMINI_NOT_CONFIGURED',
        });
        return;
      }

      const cleanName = institutionName.trim();
      const cleanRegion = isSafeString(region, 40) ? region.trim() : '';
      const cleanWebsiteUrl = sanitizeUrl(websiteUrl);
      const cleanRecruitUrl = sanitizeUrl(recruitUrl);
      const cleanFamilies = sanitizeStringArray(jobFamilies, 8, 30);
      const todayStr = new Date().toISOString().slice(0, 10);

      const systemInstruction = `당신은 대한민국 공공기관 공식 채용공고 검증·수집 도우미입니다.
반드시 Google Search 결과를 근거로만 응답하세요.
엄격한 사실 원칙:
1. 검색 결과에 실제로 확인된 공고만 foundPostings 배열에 담으세요. 추측하거나 가상의 공고·날짜·인원·자격증을 절대 만들어내지 마세요.
2. 우선 확인 대상: JOB-ALIO(job.alio.go.kr), 기관 공식 채용 페이지(${cleanRecruitUrl || '미제공'}), 기관 공식 홈페이지(${cleanWebsiteUrl || '미제공'}), 공공기관 공식 보도·채용공고.
3. 오늘 기준일(${todayStr}) 전후로 진행 중이거나 예정된 공고, 또는 최근(2025~2027년) 공식 신입 정규직 전산/IT/ICT/정보보안/정보통신(또는 해당 직렬을 포함하는 일반·통합) 채용공고를 최대 3건까지 찾으세요.
4. 날짜는 반드시 YYYY-MM-DD 형식이어야 하며, 검색 결과에서 정확한 일자를 확인하지 못했으면 빈 문자열("")로 두세요.
5. 채용 인원(headcount)을 확인하지 못하면 null로 두세요.
6. 진행·예정 또는 최근 공고가 검색되지 않으면 foundPostings를 빈 배열([])로 반환하고, noActivePostingReason에 솔직한 이유를 1~2문장으로 적으세요.
7. 최종 응답은 설명 문장 없이 반드시 순수 JSON 객체 하나만 반환하세요.`;

      const userPrompt = `기준일: ${todayStr}
기관명: ${cleanName}${cleanRegion ? ` (본사: ${cleanRegion})` : ''}
공식 채용 URL: ${cleanRecruitUrl || '미입력'}
공식 홈페이지 URL: ${cleanWebsiteUrl || '미입력'}
관심 직렬: ${cleanFamilies.length > 0 ? cleanFamilies.join(', ') : '전산, IT, ICT, 정보보안, 정보통신'}

위 기관의 현재 진행·예정 또는 최근(2025~2027년) 공식 채용공고를 검색해 아래 JSON 형식으로 반환하세요:
{
  "foundPostings": [
    {
      "title": "공고 원문 제목",
      "status": "ACTIVE | CLOSING_SOON | UPCOMING | CLOSED",
      "hireType": "신입 | 경력 | 신입·경력",
      "employmentType": "정규직 | 무기계약직 | 계약직",
      "openDate": "YYYY-MM-DD 또는 빈 문자열",
      "closeDate": "YYYY-MM-DD 또는 빈 문자열",
      "jobFamilies": ["전산", "정보보안"],
      "positionTitle": "모집 분야 요약",
      "headcount": 정수 또는 null,
      "educationRequirement": "학력무관 | 전문학사 | 학사 | 석사 | 박사 또는 빈 문자열",
      "requiredCertificates": ["필수 자격증"],
      "preferredCertificates": ["우대 자격증"],
      "languageRequirement": "예: TOEIC 700점 이상 / 어학 무관 / 미확인",
      "preferredLanguage": "우대 어학 설명 또는 빈 문자열",
      "ncsSubjects": ["NCS 영역"],
      "majorSubjects": ["전공 과목"],
      "announcementUrl": "확인된 공고 원문 URL 또는 빈 문자열",
      "summary": "핵심 내용 1~2문장",
      "sourceQuotes": ["근거 문장 1"],
      "confidenceNote": "확인 수준/미확인 항목 안내 1문장"
    }
  ],
  "noActivePostingReason": "찾은 공고가 없거나 진행 중인 공고가 없는 경우 이유"
}`;

      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        system_instruction: systemInstruction,
        input: userPrompt,
        tools: [{ type: 'google_search' }],
        store: false,
      });

      const rawText = interaction.output_text?.trim() ?? '';
      const parsed = extractJsonObject(rawText);

      // Extract grounded web citation URLs from interaction steps
      const citationMap = new Map<string, { url: string; title: string }>();
      for (const step of interaction.steps ?? []) {
        if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'text') {
              for (const ann of block.annotations ?? []) {
                if (ann.type === 'url_citation' && ann.url) {
                  const cleanUrl = sanitizeUrl(ann.url);
                  if (cleanUrl && !citationMap.has(cleanUrl)) {
                    citationMap.set(cleanUrl, {
                      url: cleanUrl,
                      title: typeof ann.title === 'string' && ann.title.trim() ? ann.title.trim().slice(0, 100) : cleanUrl,
                    });
                  }
                }
              }
            }
          }
        }
      }

      const rawPostings = Array.isArray(parsed?.foundPostings) ? parsed.foundPostings.slice(0, 3) : [];
      const foundPostings = rawPostings
        .map((item) => {
          if (!item || typeof item !== 'object') return null;
          const rec = item as Record<string, unknown>;
          const title = typeof rec.title === 'string' ? rec.title.trim().slice(0, 180) : '';
          if (!title) return null;

          const openRaw = typeof rec.openDate === 'string' ? rec.openDate.trim() : '';
          const closeRaw = typeof rec.closeDate === 'string' ? rec.closeDate.trim() : '';
          const openDate = ISO_DATE_RE.test(openRaw) ? openRaw : '미정';
          const closeDate = ISO_DATE_RE.test(closeRaw) ? closeRaw : '미정';

          const status = computeSafePostingStatus(openDate, closeDate, rec.status, todayStr);
          const hireType =
            rec.hireType === '신입' || rec.hireType === '경력' || rec.hireType === '신입·경력'
              ? rec.hireType
              : '신입·경력';
          const employmentType =
            rec.employmentType === '정규직' || rec.employmentType === '무기계약직' || rec.employmentType === '계약직'
              ? rec.employmentType
              : '정규직';

          const headcountRaw = rec.headcount;
          const headcount =
            typeof headcountRaw === 'number' && Number.isFinite(headcountRaw) && headcountRaw >= 0 && headcountRaw < 10000
              ? Math.floor(headcountRaw)
              : null;

          const announcementUrl = sanitizeUrl(rec.announcementUrl) || cleanRecruitUrl || cleanWebsiteUrl;
          if (announcementUrl && !citationMap.has(announcementUrl)) {
            // Keep announcement URL traceable without masquerading as search citation
          }

          const rawFamilies = sanitizeStringArray(rec.jobFamilies, 6, 30);
          const resolvedFamilies = rawFamilies.length > 0 ? rawFamilies : cleanFamilies.length > 0 ? cleanFamilies.slice(0, 2) : ['전산·IT'];

          return {
            title,
            status,
            hireType,
            employmentType,
            openDate,
            closeDate,
            jobFamilies: resolvedFamilies,
            positionTitle:
              typeof rec.positionTitle === 'string' && rec.positionTitle.trim()
                ? rec.positionTitle.trim().slice(0, 120)
                : resolvedFamilies.join('·'),
            headcount,
            educationRequirement:
              typeof rec.educationRequirement === 'string' ? rec.educationRequirement.trim().slice(0, 20) : '',
            requiredCertificates: sanitizeStringArray(rec.requiredCertificates, 8, 50),
            preferredCertificates: sanitizeStringArray(rec.preferredCertificates, 10, 50),
            languageRequirement:
              typeof rec.languageRequirement === 'string' ? rec.languageRequirement.trim().slice(0, 80) : '',
            preferredLanguage:
              typeof rec.preferredLanguage === 'string' ? rec.preferredLanguage.trim().slice(0, 120) : '',
            ncsSubjects: sanitizeStringArray(rec.ncsSubjects, 8, 40),
            majorSubjects: sanitizeStringArray(rec.majorSubjects, 8, 40),
            announcementUrl,
            summary: typeof rec.summary === 'string' ? rec.summary.trim().slice(0, 300) : '',
            sourceQuotes: sanitizeStringArray(rec.sourceQuotes, 5, 240),
            confidenceNote:
              typeof rec.confidenceNote === 'string'
                ? rec.confidenceNote.trim().slice(0, 220)
                : 'AI 웹 검색으로 수집된 정보입니다. 지원 전 공식 원문을 반드시 확인하세요.',
          };
        })
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      const noActivePostingReason =
        typeof parsed?.noActivePostingReason === 'string' && parsed.noActivePostingReason.trim()
          ? parsed.noActivePostingReason.trim().slice(0, 280)
          : foundPostings.length === 0
            ? '현재 검색 결과에서 확인 가능한 공식 진행·예정 채용공고를 찾지 못했습니다. 기관 공식 채용 페이지에서 직접 확인해 주세요.'
            : '';

      res.json({
        institutionName: cleanName,
        checkedAt: new Date().toISOString(),
        referenceDate: todayStr,
        model: 'gemini-helium',
        foundPostings,
        sources: Array.from(citationMap.values()).slice(0, 10),
        noActivePostingReason,
        parseWarning: parsed ? null : '응답 형식이 불완전하여 공고 목록을 해석하지 못했습니다.',
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : '알 수 없는 서버 오류';
      const isAuthErr = message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID');
      const isQuotaErr =
        message.includes('429') ||
        message.includes('RESOURCE_EXHAUSTED') ||
        message.toLowerCase().includes('quota') ||
        message.toLowerCase().includes('rate limit');
      const status = isAuthErr ? 401 : isQuotaErr ? 429 : 500;
      res.status(status).json({
        error: isAuthErr
          ? 'Gemini API 키가 유효하지 않거나 권한이 없습니다. Settings > Secrets에서 확인해 주세요.'
          : isQuotaErr
            ? '현재 Gemini API 호출 한도(Quota)를 초과했습니다. 잠시 후 다시 시도하거나 AI Studio에서 사용량·결제 상태를 확인해 주세요. (또는 기관 상세의 관리자 공고 PDF 업로드 기능을 이용할 수 있습니다.)'
            : `실시간 공고 검색 중 오류가 발생했습니다: ${message}`,
        code: isAuthErr ? 'AUTH_ERROR' : isQuotaErr ? 'QUOTA_EXCEEDED' : 'INTERNAL_ERROR',
      });
    }
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PUBLIC INSIDE server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
