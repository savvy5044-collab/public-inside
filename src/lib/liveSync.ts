import type {
  EducationLevel,
  EmploymentType,
  HireType,
  JobPosting,
  JobPosition,
  JobRequirement,
  LanguageRequirement,
  PostingStatus,
  PublicInsideDataset,
  UserState,
} from '../types/schema';

export interface LiveSyncSource {
  url: string;
  title: string;
}

export interface LiveSyncPostingItem {
  title: string;
  status: PostingStatus;
  hireType: HireType;
  employmentType: EmploymentType;
  openDate: string; // YYYY-MM-DD or '미정'
  closeDate: string; // YYYY-MM-DD or '미정'
  jobFamilies: string[];
  positionTitle: string;
  headcount: number | null;
  educationRequirement: string;
  requiredCertificates: string[];
  preferredCertificates: string[];
  languageRequirement: string;
  preferredLanguage: string;
  ncsSubjects: string[];
  majorSubjects: string[];
  announcementUrl: string;
  summary: string;
  sourceQuotes: string[];
  confidenceNote: string;
}

export interface LiveSyncResponse {
  institutionName: string;
  checkedAt: string;
  referenceDate: string;
  model: string;
  foundPostings: LiveSyncPostingItem[];
  sources: LiveSyncSource[];
  noActivePostingReason: string;
  parseWarning: string | null;
}

export interface LiveSyncApplySummary {
  dataset: PublicInsideDataset;
  addedCount: number;
  updatedCount: number;
  replacedPlaceholder: boolean;
}

export interface CalendarEventItem {
  id: string;
  dateStr: string;
  type: 'posting_open' | 'posting_close' | 'my_deadline' | 'cert_goal';
  label: string;
  institutionId?: string;
  institutionName?: string;
  postingId?: string;
  title: string;
  status?: PostingStatus;
  applyUrl?: string;
  isAiSynced?: boolean;
  isUnverified?: boolean;
  isBookmarked?: boolean;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidIsoDate(value: string | undefined | null): value is string {
  if (!value || !ISO_DATE_RE.test(value.trim())) return false;
  const parsed = new Date(`${value.trim()}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime());
}

export function isPlaceholderPosting(posting: Pick<JobPosting, 'title' | 'closeDate' | 'verificationStatus'>): boolean {
  return (
    posting.title.includes('실시간 일정 미연동') ||
    (posting.title.includes('채용 기준 요약') && posting.closeDate === '미정')
  );
}

function normalizeTitle(raw: string): string {
  return raw.toLowerCase().replace(/\s+/g, '').replace(/[()[\]·.,_-]/g, '');
}

function parseLanguageRequirement(raw: string): LanguageRequirement | null {
  const clean = raw.trim();
  if (!clean || clean === '미확인' || clean === '미공개' || clean === '정보없음') {
    return null;
  }
  if (/무관|없음|제한\s*없음|요구\s*없음/.test(clean)) {
    return { examType: '없음', minScoreLabel: '어학 무관', minNumericScore: null };
  }
  const toeicMatch = clean.match(/TOEIC\s*(\d{3})\s*점?/i) || clean.match(/토익\s*(\d{3})\s*점?/i);
  if (toeicMatch) {
    const score = Number(toeicMatch[1]);
    return { examType: 'TOEIC', minScoreLabel: `${score}점 이상`, minNumericScore: score };
  }
  const tepsMatch = clean.match(/TEPS\s*(\d{3})\s*점?/i);
  if (tepsMatch) {
    const score = Number(tepsMatch[1]);
    return { examType: 'TEPS', minScoreLabel: `${score}점 이상`, minNumericScore: score };
  }
  if (/OPIc|오픽/i.test(clean)) {
    return { examType: 'OPIC', minScoreLabel: clean, minNumericScore: null };
  }
  if (/TOEIC\s*Speaking|토스/i.test(clean)) {
    return { examType: 'TOEIC Speaking', minScoreLabel: clean, minNumericScore: null };
  }
  if (/TOEIC|토익/i.test(clean)) {
    return { examType: 'TOEIC', minScoreLabel: clean, minNumericScore: null };
  }
  return { examType: '기타', minScoreLabel: clean, minNumericScore: null };
}

function parseEducation(raw: string): EducationLevel {
  if (raw.includes('박사')) return '박사';
  if (raw.includes('석사')) return '석사';
  if (raw.includes('전문학사') || raw.includes('초대졸')) return '전문학사';
  if (raw.includes('학사') || raw.includes('대졸')) return '학사';
  return '학력무관';
}

function extractYearAndMonth(openDate: string, closeDate: string, referenceDate: string): { year: number; month: number; half: '상반기' | '하반기' } {
  const candidate = isValidIsoDate(openDate)
    ? openDate
    : isValidIsoDate(closeDate)
      ? closeDate
      : isValidIsoDate(referenceDate)
        ? referenceDate
        : new Date().toISOString().slice(0, 10);
  const year = Number(candidate.slice(0, 4));
  const month = Number(candidate.slice(5, 7));
  return {
    year: Number.isFinite(year) ? year : 2026,
    month: Number.isFinite(month) && month >= 1 && month <= 12 ? month : 12,
    half: month <= 6 ? '상반기' : '하반기',
  };
}

export async function fetchLiveSyncPosting(params: {
  institutionName: string;
  region?: string;
  websiteUrl?: string;
  recruitUrl?: string;
  jobFamilies?: string[];
}): Promise<LiveSyncResponse> {
  const res = await fetch('/api/postings/live-sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (res.status === 404) {
    throw new Error('정적 배포(GitHub Pages) 환경에서는 실시간 공고 검색을 지원하지 않습니다. AI Studio 작업 공간에서 이용해 주세요.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : `요청 실패 (HTTP ${res.status})`);
  }
  return data as LiveSyncResponse;
}

/**
 * Merges live search-parsed postings into the active dataset cleanly.
 * - Strictly preserves mode & isDemo=false on LIVE datasets.
 * - Tags every synced posting as origin='AI_EXTRACTED' and verificationStatus='UNVERIFIED'.
 * - Deduplicates by (institutionId, normalizedTitle) or exact real (institutionId, openDate, closeDate).
 * - Removes placeholder "실시간 일정 미연동" summary rows for that institution ONLY when real postings were found.
 */
export function applyLiveSyncResultToDataset(
  dataset: PublicInsideDataset,
  institutionId: string,
  result: LiveSyncResponse
): LiveSyncApplySummary {
  const institution = dataset.institutions.find((i) => i.id === institutionId);
  if (!institution) {
    return { dataset, addedCount: 0, updatedCount: 0, replacedPlaceholder: false };
  }

  const hqRegion =
    dataset.locations.find((l) => l.institutionId === institutionId && l.isHeadquarters)?.region ?? '본사';
  const todayStr = isValidIsoDate(result.referenceDate)
    ? result.referenceDate
    : new Date().toISOString().slice(0, 10);

  let nextPostings = [...dataset.postings];
  let nextPositions = [...dataset.positions];
  let nextRequirements = [...dataset.requirements];
  let nextLogs = [...dataset.verificationLogs];
  let nextCollectorLogs = [...(dataset.collectorLogs ?? [])];

  let addedCount = 0;
  let updatedCount = 0;
  let replacedPlaceholder = false;

  if (result.foundPostings.length > 0) {
    const placeholderIds = new Set(
      nextPostings
        .filter((p) => p.institutionId === institutionId && isPlaceholderPosting(p))
        .map((p) => p.id)
    );
    if (placeholderIds.size > 0) {
      replacedPlaceholder = true;
      nextPostings = nextPostings.filter((p) => !placeholderIds.has(p.id));
      nextPositions = nextPositions.filter((pos) => !placeholderIds.has(pos.postingId));
      nextRequirements = nextRequirements.filter((req) => !placeholderIds.has(req.postingId));
    }

    const baseTs = Date.now();
    const sourcesNote =
      result.sources.length > 0
        ? `\n\n[웹 검색 근거 출처]\n${result.sources.map((s) => `- ${s.title}: ${s.url}`).join('\n')}`
        : '';

    result.foundPostings.forEach((item, idx) => {
      const cleanTitle = item.title.trim();
      const normTitle = normalizeTitle(cleanTitle);
      const hasRealDatePair = isValidIsoDate(item.openDate) && isValidIsoDate(item.closeDate);

      const existingIdx = nextPostings.findIndex((p) => {
        if (p.institutionId !== institutionId) return false;
        if (normalizeTitle(p.title) === normTitle) return true;
        if (hasRealDatePair && p.openDate === item.openDate && p.closeDate === item.closeDate) {
          return true;
        }
        return false;
      });

      const { year, month, half } = extractYearAndMonth(item.openDate, item.closeDate, todayStr);
      const openDate = isValidIsoDate(item.openDate) ? item.openDate : '미정';
      const closeDate = isValidIsoDate(item.closeDate) ? item.closeDate : '미정';
      const applyUrl = item.announcementUrl || institution.recruitUrl || institution.websiteUrl;

      const summaryParts: string[] = [];
      if (item.summary) summaryParts.push(item.summary);
      if (item.confidenceNote) summaryParts.push(`확인 안내: ${item.confidenceNote}`);
      if (item.sourceQuotes.length > 0) {
        summaryParts.push(`근거 문장:\n${item.sourceQuotes.map((q) => `> ${q}`).join('\n')}`);
      }
      const rawSummaryText = `${summaryParts.join('\n')}${sourcesNote}`.trim();

      let postingId: string;
      if (existingIdx >= 0) {
        const existing = nextPostings[existingIdx];
        // Never silently overwrite a manually VERIFIED official posting's status/data
        if (existing.origin === 'OFFICIAL_RAW' && existing.verificationStatus === 'VERIFIED') {
          return;
        }
        postingId = existing.id;
        nextPostings[existingIdx] = {
          ...existing,
          year,
          half,
          month,
          title: cleanTitle,
          hireType: item.hireType,
          employmentType: item.employmentType,
          status: item.status,
          openDate,
          closeDate,
          announcementUrl: applyUrl,
          applyUrl,
          verificationStatus: 'UNVERIFIED',
          collectedAt: todayStr,
          baseDate: todayStr,
          origin: 'AI_EXTRACTED',
          isDemo: dataset.mode === 'DEMO',
          rawSummaryText,
        };
        updatedCount += 1;
      } else {
        postingId = `live-sync-${institutionId}-${baseTs}-${idx}`;
        const newPosting: JobPosting = {
          id: postingId,
          institutionId,
          year,
          half,
          month,
          title: cleanTitle,
          hireType: item.hireType,
          employmentType: item.employmentType,
          status: item.status,
          openDate,
          closeDate,
          announcementUrl: applyUrl,
          applyUrl,
          competitionRate: null,
          isDemo: dataset.mode === 'DEMO',
          verificationStatus: 'UNVERIFIED',
          dataSourceId: institution.dataSourceId,
          baseDate: todayStr,
          collectedAt: todayStr,
          origin: 'AI_EXTRACTED',
          rawSummaryText,
        };
        nextPostings = [newPosting, ...nextPostings];
        addedCount += 1;
      }

      // Refresh positions for this synced posting
      nextPositions = nextPositions.filter((pos) => pos.postingId !== postingId);
      const families = item.jobFamilies.length > 0 ? item.jobFamilies : ['전산'];
      const newPositions: JobPosition[] = families.map((jf, fIdx) => ({
        id: `pos-${postingId}-${fIdx}`,
        postingId,
        jobFamily: jf,
        positionTitle: item.positionTitle || jf,
        headcount: fIdx === 0 && typeof item.headcount === 'number' ? item.headcount : 0,
        workLocation: hqRegion,
      }));
      nextPositions = [...nextPositions, ...newPositions];

      // Refresh requirement for this synced posting
      nextRequirements = nextRequirements.filter((req) => req.postingId !== postingId);
      const parsedLang = parseLanguageRequirement(item.languageRequirement);
      const newReq: JobRequirement = {
        id: `req-${postingId}`,
        postingId,
        educationRequired: parseEducation(item.educationRequirement),
        requiresExperience: item.hireType === '경력',
        requiredCertificates: item.requiredCertificates,
        requiredCertificateMode: 'ANY',
        preferredCertificates: item.preferredCertificates,
        requiredLanguage: parsedLang,
        preferredLanguage: item.preferredLanguage || '미확인',
        ncsSubjects: item.ncsSubjects,
        majorSubjects: item.majorSubjects,
        isIncompleteInfo: parsedLang === null && item.requiredCertificates.length === 0,
        notes: item.confidenceNote,
      };
      nextRequirements = [...nextRequirements, newReq];

      nextLogs = [
        {
          id: `vlog-${baseTs}-${idx}`,
          entityType: 'job_posting' as const,
          entityId: postingId,
          entityName: `${institution.name} · ${cleanTitle}`,
          action: (existingIdx >= 0 ? 'UPDATE' : 'CREATE') as 'UPDATE' | 'CREATE',
          newStatus: 'UNVERIFIED' as const,
          origin: 'AI_EXTRACTED' as const,
          actor: 'AI 실시간 공고 검색',
          message: `웹 검색 수집 반영 (${openDate} ~ ${closeDate}). 원문 확인 필요.`,
          createdAt: result.checkedAt,
        },
        ...nextLogs,
      ].slice(0, 120);
    });
  }

  const collectorStatus: 'SUCCESS' | 'PARTIAL' | 'SKIPPED' = result.parseWarning
    ? 'PARTIAL'
    : result.foundPostings.length > 0
      ? 'SUCCESS'
      : 'SKIPPED';

  nextCollectorLogs = [
    {
      id: `clog-${Date.now()}-${institutionId}`,
      sourceName: `${institution.name} 실시간 공고 검색`,
      status: collectorStatus,
      recordsChecked: 1,
      recordsUpdated: addedCount + updatedCount,
      message:
        result.foundPostings.length > 0
          ? `신규 ${addedCount}건 · 갱신 ${updatedCount}건 반영 (AI 웹 검색 · 원문 확인 필요)`
          : result.noActivePostingReason || '확인된 진행·예정 공고 없음',
      ranAt: result.checkedAt,
    },
    ...nextCollectorLogs,
  ].slice(0, 60);

  return {
    dataset: {
      ...dataset,
      lastUpdated: todayStr,
      postings: nextPostings,
      positions: nextPositions,
      requirements: nextRequirements,
      verificationLogs: nextLogs,
      collectorLogs: nextCollectorLogs,
    },
    addedCount,
    updatedCount,
    replacedPlaceholder,
  };
}

/**
 * Extracts real YYYY-MM-DD calendar events from synced/active/upcoming postings,
 * personal application deadlines, and certificate target goals.
 * Filters out '미정', '상시', and unparseable date strings cleanly.
 */
export function buildCalendarEvents(
  dataset: PublicInsideDataset,
  userState: UserState,
  options?: {
    scope?: 'ALL' | 'BOOKMARKED';
    includeClosed?: boolean;
  }
): CalendarEventItem[] {
  const scope = options?.scope ?? 'ALL';
  const includeClosed = options?.includeClosed ?? false;

  const instMap = new Map(dataset.institutions.map((i) => [i.id, i]));
  const bookmarkedInstIds = new Set(
    userState.bookmarks.filter((b) => b.targetType === 'institution').map((b) => b.targetId)
  );
  const bookmarkedPostingIds = new Set(
    userState.bookmarks.filter((b) => b.targetType === 'posting').map((b) => b.targetId)
  );
  const appliedPostingIds = new Set(
    userState.applications.map((a) => a.postingId).filter((x): x is string => Boolean(x))
  );

  const events: CalendarEventItem[] = [];

  for (const p of dataset.postings) {
    if (isPlaceholderPosting(p)) continue;
    if (!includeClosed && p.status === 'CLOSED') continue;

    const isBookmarked = bookmarkedInstIds.has(p.institutionId) || bookmarkedPostingIds.has(p.id);
    const isApplied = appliedPostingIds.has(p.id);
    if (scope === 'BOOKMARKED' && !isBookmarked && !isApplied) continue;

    const inst = instMap.get(p.institutionId);
    const shortName = (inst?.name ?? '기관').replace(/\(가상\)/g, '');
    const isAiSynced = p.origin === 'AI_EXTRACTED';
    const isUnverified = p.verificationStatus === 'UNVERIFIED';

    if (isValidIsoDate(p.openDate)) {
      events.push({
        id: `ev-open-${p.id}`,
        dateStr: p.openDate,
        type: 'posting_open',
        label: `${shortName} 접수시작`,
        institutionId: p.institutionId,
        institutionName: shortName,
        postingId: p.id,
        title: p.title,
        status: p.status,
        applyUrl: p.applyUrl,
        isAiSynced,
        isUnverified,
        isBookmarked,
      });
    }

    if (isValidIsoDate(p.closeDate)) {
      events.push({
        id: `ev-close-${p.id}`,
        dateStr: p.closeDate,
        type: 'posting_close',
        label: `${shortName} 마감`,
        institutionId: p.institutionId,
        institutionName: shortName,
        postingId: p.id,
        title: p.title,
        status: p.status,
        applyUrl: p.applyUrl,
        isAiSynced,
        isUnverified,
        isBookmarked,
      });
    }
  }

  for (const app of userState.applications) {
    if (!isValidIsoDate(app.deadlineDate)) continue;
    const inst = instMap.get(app.institutionId);
    const shortName = (inst?.name ?? '내 지원').replace(/\(가상\)/g, '');
    events.push({
      id: `ev-app-${app.id}`,
      dateStr: app.deadlineDate,
      type: 'my_deadline',
      label: `[지원] ${shortName}`,
      institutionId: app.institutionId,
      institutionName: shortName,
      postingId: app.postingId,
      title: `${app.title} (${app.status})`,
    });
  }

  for (const goal of userState.certGoals) {
    if (!isValidIsoDate(goal.targetDate) || goal.status === '취득완료') continue;
    events.push({
      id: `ev-cert-${goal.id}`,
      dateStr: goal.targetDate,
      type: 'cert_goal',
      label: `[자격] ${goal.certificateName}`,
      title: `${goal.certificateName} 취득 목표 (${goal.status})`,
    });
  }

  return events.sort((a, b) => a.dateStr.localeCompare(b.dateStr));
}
