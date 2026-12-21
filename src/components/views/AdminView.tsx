import React, { useEffect, useMemo, useState } from 'react';
import {
  Upload,
  Plus,
  Check,
  X,
  RotateCcw,
  Loader2,
  ExternalLink,
  AlertCircle,
  Lock,
  LogOut,
  RefreshCw,
  Download,
  FileText,
  Database,
} from 'lucide-react';
import type {
  PublicInsideDataset,
  VerificationStatus,
  InstitutionType,
  AiExtractionDraft,
} from '../../types/schema';
import { detectDataQualityIssues, formatManwon } from '../../lib/analytics';
import { parseCsv, sanitizeExternalUrl } from '../../lib/csv';
import { downloadJsonFile } from '../../lib/excel';
import { LIVE_INTEGRATION_REQUIREMENTS, type DataMode } from '../../data/adapter';
import { VerificationText } from '../ui/Primitives';

interface AdminViewProps {
  dataset: PublicInsideDataset;
  dataMode: DataMode;
  onSwitchMode: (mode: DataMode) => void;
  onUpdateDataset: (updater: (prev: PublicInsideDataset) => PublicInsideDataset) => void;
  onResetDemoData: () => void;
}

type AdminTab = 'overview' | 'register' | 'ai-extract' | 'quality' | 'collector' | 'sources';

interface AuthStatus {
  setupRequired: boolean;
  authenticated: boolean;
  envConfigured: boolean;
  authSource: 'ENV' | 'CLAIMED_LOCAL' | 'NONE';
}

interface BatchUploadItem {
  id: string;
  file: File;
  status: 'QUEUED' | 'PROCESSING' | 'DONE' | 'FAILED';
  message: string;
}

interface CollectorStatusPayload {
  schedulerStatus: string;
  schedulerNote: string;
  lastRunAt: string | null;
  sources: Array<{ name: string; url: string; category: string }>;
  logs: Array<{
    id: string;
    sourceName: string;
    url: string;
    status: string;
    httpStatus: number | null;
    message: string;
    ranAt: string;
  }>;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('파일을 읽지 못했습니다.'));
    reader.readAsDataURL(file);
  });
}

function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('텍스트 파일을 읽지 못했습니다.'));
    reader.readAsText(file, 'utf-8');
  });
}

export function AdminView({
  dataset,
  dataMode,
  onSwitchMode,
  onUpdateDataset,
  onResetDemoData,
}: AdminViewProps) {
  const [tab, setTab] = useState<AdminTab>('overview');

  // Admin Auth State (token lives strictly in React memory, never in localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [serverUnavailable, setServerUnavailable] = useState(false);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Confirm reset inline
  const [confirmReset, setConfirmReset] = useState(false);

  // Register institution form
  const [instName, setInstName] = useState('');
  const [instRegion, setInstRegion] = useState('대전');
  const [instType, setInstType] = useState<InstitutionType>('준정부기관');
  const [instAvgSalary, setInstAvgSalary] = useState(7200);
  const [instStartSalary, setInstStartSalary] = useState(3900);
  const [instTenure, setInstTenure] = useState('');
  const [instMsg, setInstMsg] = useState('');

  // Salary Editor form
  const [editSalInstId, setEditSalInstId] = useState(dataset.institutions[0]?.id ?? '');
  const [editSalYear, setEditSalYear] = useState(2025);
  const [editSalAvg, setEditSalAvg] = useState(7500);
  const [editSalStart, setEditSalStart] = useState(4000);
  const [editSalItStart, setEditSalItStart] = useState('');
  const [editSalBonus, setEditSalBonus] = useState('');
  const [salNotice, setSalNotice] = useState('');

  // Register posting form
  const [postInstId, setPostInstId] = useState(dataset.institutions[0]?.id ?? '');
  const [postTitle, setPostTitle] = useState('');
  const [postOpen, setPostOpen] = useState('2026-12-20');
  const [postClose, setPostClose] = useState('미정');
  const [postStatus, setPostStatus] = useState<'ACTIVE' | 'UPCOMING' | 'CLOSED'>('UPCOMING');

  // CSV Import state
  const [csvPreview, setCsvPreview] = useState<{ headers: string[]; rows: string[][] } | null>(null);
  const [csvNotice, setCsvNotice] = useState('');

  // AI Extractor (Text + Batch PDF/Image)
  const [rawPostingText, setRawPostingText] = useState('');
  const [rawSourceUrl, setRawSourceUrl] = useState('https://job.alio.go.kr/');
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState('');
  const [batchQueue, setBatchQueue] = useState<BatchUploadItem[]>([]);

  // Collector & Backup state
  const [collectorStatus, setCollectorStatus] = useState<CollectorStatusPayload | null>(null);
  const [collectorRunning, setCollectorRunning] = useState(false);
  const [backupNotice, setBackupNotice] = useState('');

  const quality = useMemo(() => detectDataQualityIssues(dataset), [dataset]);

  const fetchAuthStatus = async (token?: string | null) => {
    setAuthLoading(true);
    try {
      const headers: Record<string, string> = {};
      if (token) headers.Authorization = `Bearer ${token}`;
      const res = await fetch('/api/admin/auth/status', { headers });
      if (res.ok) {
        setServerUnavailable(false);
        const data = (await res.json()) as AuthStatus;
        setAuthStatus(data);
        if (!data.authenticated && token) {
          setAdminToken(null);
        }
      } else if (res.status === 404) {
        setServerUnavailable(true);
      }
    } catch {
      setServerUnavailable(true);
    } finally {
      setAuthLoading(false);
    }
  };

  const fetchCollectorStatus = async () => {
    try {
      const res = await fetch('/api/collector/status');
      if (res.ok) {
        setCollectorStatus((await res.json()) as CollectorStatusPayload);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void fetchAuthStatus(adminToken);
    void fetchCollectorStatus();
  }, []);

  const handleAuthSetupOrLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthSubmitting(true);
    const endpoint = authStatus?.setupRequired ? '/api/admin/auth/setup' : '/api/admin/auth/login';
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcodeInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data?.error || '인증에 실패했습니다.');
        return;
      }
      setAdminToken(data.token);
      setPasscodeInput('');
      await fetchAuthStatus(data.token);
    } catch {
      setAuthError('네트워크 오류로 인증 서버에 연결하지 못했습니다.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    if (adminToken) {
      await fetch('/api/admin/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      }).catch(() => {});
    }
    setAdminToken(null);
    await fetchAuthStatus(null);
  };

  const handleAddInstitution = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = instName.trim();
    if (!cleanName) return;
    const id = `inst-admin-${Date.now()}`;
    const today = new Date().toISOString().slice(0, 10);
    const tenureVal = instTenure.trim() ? Number(instTenure) : null;

    onUpdateDataset((prev) => ({
      ...prev,
      lastUpdated: today,
      institutions: [
        ...prev.institutions,
        {
          id,
          name: cleanName,
          shortCode: cleanName.slice(0, 2).toUpperCase(),
          accentColor: '#1E3A63',
          type: instType,
          sector: '관리자 등록',
          websiteUrl: 'https://www.alio.go.kr/',
          recruitUrl: 'https://job.alio.go.kr/',
          establishedYear: 2020,
          summary: '관리자 페이지에서 직접 등록한 기관 정보입니다.',
          isDemo: prev.mode === 'DEMO',
          verificationStatus: 'UNVERIFIED',
          dataSourceId: prev.dataSources[0]?.id ?? 'src-manual',
          baseDate: today,
          collectedAt: today,
          origin: 'MANUAL_ADMIN',
        },
      ],
      locations: [
        ...prev.locations,
        {
          id: `loc-${id}`,
          institutionId: id,
          region: instRegion,
          address: `${instRegion} (상세주소 미입력)`,
          isHeadquarters: true,
        },
      ],
      salaries: [
        ...prev.salaries,
        {
          id: `sal-${id}-2025`,
          institutionId: id,
          year: 2025,
          avgSalary: instAvgSalary,
          startingSalary: instStartSalary,
          performanceBonusAvg: null,
          bonusDisclosureNote: '미공개',
          itTrackStartingSalary: null,
          itTrackAvgSalary: null,
          itSalaryNote: '전산직 별도 급여 미공개',
          verificationStatus: 'UNVERIFIED',
          dataSourceId: prev.dataSources[0]?.id ?? 'src-manual',
          baseDate: today,
        },
      ],
      employeeStats: [
        ...prev.employeeStats,
        {
          id: `stat-${id}-2025`,
          institutionId: id,
          year: 2025,
          totalEmployees: null,
          regularEmployees: null,
          avgTenureYears: tenureVal !== null && Number.isFinite(tenureVal) ? tenureVal : null,
          newHiresCount: null,
          verificationStatus: 'UNVERIFIED',
        },
      ],
      verificationLogs: [
        {
          id: `vlog-${Date.now()}`,
          entityType: 'institution',
          entityId: id,
          entityName: cleanName,
          action: 'CREATE',
          newStatus: 'UNVERIFIED',
          origin: 'MANUAL_ADMIN',
          actor: 'authenticated-admin',
          message: '관리자 직접 등록',
          createdAt: new Date().toISOString(),
        },
        ...prev.verificationLogs,
      ],
    }));
    setInstName('');
    setInstTenure('');
    setInstMsg(`${cleanName} 등록 완료 (상태: UNVERIFIED)`);
  };

  const handleSaveSalary = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editSalInstId) return;
    const today = new Date().toISOString().slice(0, 10);
    const itStartNum = editSalItStart.trim() ? Number(editSalItStart) : null;
    const bonusNum = editSalBonus.trim() ? Number(editSalBonus) : null;

    onUpdateDataset((prev) => {
      const existingIdx = prev.salaries.findIndex(
        (s) => s.institutionId === editSalInstId && s.year === editSalYear
      );
      const nextSalaries = [...prev.salaries];
      const newRecord = {
        id: existingIdx >= 0 ? nextSalaries[existingIdx].id : `sal-${editSalInstId}-${editSalYear}`,
        institutionId: editSalInstId,
        year: editSalYear,
        avgSalary: editSalAvg,
        startingSalary: editSalStart,
        performanceBonusAvg: bonusNum !== null && Number.isFinite(bonusNum) ? bonusNum : null,
        bonusDisclosureNote: bonusNum !== null ? '관리자 입력 (확인 필요)' : '미공개',
        itTrackStartingSalary: itStartNum !== null && Number.isFinite(itStartNum) ? itStartNum : null,
        itTrackAvgSalary: null,
        itSalaryNote: itStartNum !== null ? '전산직 별도 초임 입력됨' : '기관 전체 기준 / 전산직 별도 미공개',
        verificationStatus: 'UNVERIFIED' as const,
        dataSourceId: prev.dataSources[0]?.id ?? 'src-manual',
        baseDate: today,
      };
      if (existingIdx >= 0) nextSalaries[existingIdx] = newRecord;
      else nextSalaries.push(newRecord);
      const targetName = prev.institutions.find((i) => i.id === editSalInstId)?.name ?? editSalInstId;
      return {
        ...prev,
        lastUpdated: today,
        salaries: nextSalaries,
        verificationLogs: [
          {
            id: `vlog-sal-${Date.now()}`,
            entityType: 'salary',
            entityId: newRecord.id,
            entityName: `${targetName} (${editSalYear})`,
            action: existingIdx >= 0 ? 'UPDATE' : 'CREATE',
            newStatus: 'UNVERIFIED',
            origin: 'MANUAL_ADMIN',
            actor: 'authenticated-admin',
            message: `연봉 수정: 평균 ${formatManwon(editSalAvg)} / 초임 ${formatManwon(editSalStart)}`,
            createdAt: new Date().toISOString(),
          },
          ...prev.verificationLogs,
        ],
      };
    });
    setSalNotice(`${editSalYear}년 연봉 데이터를 저장했습니다 (UNVERIFIED).`);
  };

  const handleAddPosting = (e: React.FormEvent) => {
    e.preventDefault();
    if (!postInstId || !postTitle.trim()) return;
    const id = `post-admin-${Date.now()}`;
    const today = new Date().toISOString().slice(0, 10);
    onUpdateDataset((prev) => ({
      ...prev,
      lastUpdated: today,
      postings: [
        {
          id,
          institutionId: postInstId,
          year: Number(postOpen.slice(0, 4)) || 2026,
          half: Number(postOpen.slice(5, 7)) <= 6 ? '상반기' : '하반기',
          month: Number(postOpen.slice(5, 7)) || 12,
          title: postTitle.trim(),
          hireType: '신입',
          employmentType: '정규직',
          status: postStatus,
          openDate: postOpen,
          closeDate: postClose.trim() || '미정',
          announcementUrl: 'https://job.alio.go.kr/',
          applyUrl: 'https://job.alio.go.kr/',
          competitionRate: null,
          isDemo: prev.mode === 'DEMO',
          verificationStatus: 'UNVERIFIED',
          dataSourceId: prev.dataSources[0]?.id ?? 'src-manual',
          baseDate: today,
          collectedAt: today,
          origin: 'MANUAL_ADMIN',
        },
        ...prev.postings,
      ],
      positions: [
        ...prev.positions,
        {
          id: `pos-${id}-0`,
          postingId: id,
          jobFamily: '전산',
          positionTitle: '전산 (신입)',
          headcount: 1,
          workLocation: prev.locations.find((l) => l.institutionId === postInstId)?.region ?? '미분류',
        },
      ],
      requirements: [
        ...prev.requirements,
        {
          id: `req-${id}`,
          postingId: id,
          educationRequired: '학사',
          requiresExperience: false,
          requiredCertificates: [],
          requiredCertificateMode: 'ANY',
          preferredCertificates: [],
          requiredLanguage: null,
          preferredLanguage: '원문 확인 필요',
          ncsSubjects: [],
          majorSubjects: [],
          isIncompleteInfo: true,
        },
      ],
      verificationLogs: [
        {
          id: `vlog-${Date.now()}`,
          entityType: 'job_posting',
          entityId: id,
          entityName: postTitle.trim(),
          action: 'CREATE',
          newStatus: 'UNVERIFIED',
          origin: 'MANUAL_ADMIN',
          actor: 'authenticated-admin',
          message: '관리자 채용공고 수동 등록',
          createdAt: new Date().toISOString(),
        },
        ...prev.verificationLogs,
      ],
    }));
    setPostTitle('');
  };

  const handleCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = parseCsv(String(reader.result ?? ''));
      setCsvPreview(parsed);
      setCsvNotice(`파일 파싱 완료: 컬럼 ${parsed.headers.length}개 / 행 ${parsed.rows.length}건`);
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleApplyCsvImport = () => {
    if (!csvPreview || csvPreview.rows.length === 0) return;
    const nameIdx = csvPreview.headers.findIndex((h) => h.includes('기관'));
    const regionIdx = csvPreview.headers.findIndex((h) => h.includes('지역'));
    const avgIdx = csvPreview.headers.findIndex((h) => h.includes('평균연봉'));
    const startIdx = csvPreview.headers.findIndex((h) => h.includes('초임'));
    if (nameIdx === -1) {
      setCsvNotice('오류: CSV 헤더에 "기관명" 컬럼이 필요합니다.');
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    let importedCount = 0;
    onUpdateDataset((prev) => {
      const nextInst = [...prev.institutions];
      const nextLoc = [...prev.locations];
      const nextSal = [...prev.salaries];
      const nextStats = [...prev.employeeStats];
      csvPreview.rows.forEach((row, i) => {
        const name = row[nameIdx]?.trim();
        if (!name) return;
        const id = `inst-csv-${Date.now()}-${i}`;
        nextInst.push({
          id,
          name,
          shortCode: name.slice(0, 2).toUpperCase(),
          accentColor: '#334155',
          type: '기타공공기관',
          sector: 'CSV 가져오기',
          websiteUrl: 'https://www.alio.go.kr/',
          recruitUrl: 'https://job.alio.go.kr/',
          establishedYear: 2020,
          summary: 'CSV 업로드로 일괄 등록된 데이터입니다.',
          isDemo: prev.mode === 'DEMO',
          verificationStatus: 'UNVERIFIED',
          dataSourceId: prev.dataSources[0]?.id ?? 'src-manual',
          baseDate: today,
          collectedAt: today,
          origin: 'MANUAL_ADMIN',
        });
        nextLoc.push({
          id: `loc-${id}`,
          institutionId: id,
          region: (regionIdx >= 0 ? row[regionIdx] : '') || '미분류',
          address: 'CSV 등록 (주소 미입력)',
          isHeadquarters: true,
        });
        nextSal.push({
          id: `sal-${id}-2025`,
          institutionId: id,
          year: 2025,
          avgSalary: avgIdx >= 0 ? Number(row[avgIdx]?.replace(/[^\d]/g, '')) || 0 : 0,
          startingSalary: startIdx >= 0 ? Number(row[startIdx]?.replace(/[^\d]/g, '')) || 0 : 0,
          performanceBonusAvg: null,
          bonusDisclosureNote: '미공개',
          itTrackStartingSalary: null,
          itTrackAvgSalary: null,
          itSalaryNote: '미공개',
          verificationStatus: 'UNVERIFIED',
          dataSourceId: prev.dataSources[0]?.id ?? 'src-manual',
          baseDate: today,
        });
        nextStats.push({
          id: `stat-${id}-2025`,
          institutionId: id,
          year: 2025,
          totalEmployees: null,
          regularEmployees: null,
          avgTenureYears: null,
          newHiresCount: null,
          verificationStatus: 'UNVERIFIED',
        });
        importedCount += 1;
      });
      return {
        ...prev,
        lastUpdated: today,
        institutions: nextInst,
        locations: nextLoc,
        salaries: nextSal,
        employeeStats: nextStats,
        verificationLogs: [
          {
            id: `vlog-csv-${Date.now()}`,
            entityType: 'institution',
            entityId: 'batch-csv',
            entityName: `CSV 일괄 가져오기 (${importedCount}건)`,
            action: 'CSV_IMPORT',
            newStatus: 'UNVERIFIED',
            origin: 'MANUAL_ADMIN',
            actor: 'authenticated-admin',
            message: `${importedCount}개 기관 추가됨`,
            createdAt: new Date().toISOString(),
          },
          ...prev.verificationLogs,
        ],
      };
    });
    setCsvPreview(null);
    setCsvNotice(`${importedCount}개 기관을 UNVERIFIED 상태로 반영했습니다.`);
  };

  // Text AI Extract
  const handleRunAiExtract = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawPostingText.trim()) return;
    setExtracting(true);
    setExtractError('');
    try {
      const res = await fetch('/api/ai/extract-posting', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rawText: rawPostingText, sourceUrl: rawSourceUrl }),
      });
      const data = await res.json();
      if (!res.ok) {
        setExtractError(data?.error || 'AI 공고 분석에 실패했습니다.');
        return;
      }
      const draft: AiExtractionDraft = {
        id: `draft-${Date.now()}`,
        rawText: rawPostingText,
        sourceUrl: data.sourceUrl || '',
        extractedAt: data.extractedAt,
        model: data.model,
        status: 'PENDING',
        extracted: data.extracted,
      };
      onUpdateDataset((prev) => ({ ...prev, aiDrafts: [draft, ...prev.aiDrafts] }));
      setRawPostingText('');
    } catch {
      setExtractError('네트워크 오류로 AI 공고 분석을 실행하지 못했습니다.');
    } finally {
      setExtracting(false);
    }
  };

  // Batch PDF / Image / TXT upload
  const processSingleBatchFile = async (item: BatchUploadItem) => {
    setBatchQueue((prev) =>
      prev.map((q) => (q.id === item.id ? { ...q, status: 'PROCESSING', message: '분석 중...' } : q))
    );
    try {
      const isText = item.file.type === 'text/plain' || item.file.name.toLowerCase().endsWith('.txt');
      let payload: Record<string, unknown>;
      let previewRawText = '';

      if (isText) {
        previewRawText = await readFileAsText(item.file);
        payload = {
          rawText: previewRawText.slice(0, 24000),
          sourceUrl: rawSourceUrl,
          fileName: item.file.name,
        };
      } else {
        const dataUrl = await readFileAsBase64(item.file);
        const mimeType = item.file.type || (item.file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/png');
        previewRawText = `[첨부 파일] ${item.file.name} (${mimeType})`;
        payload = {
          fileBase64: dataUrl,
          mimeType,
          fileName: item.file.name,
          sourceUrl: rawSourceUrl,
        };
      }

      const res = await fetch('/api/ai/extract-posting', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setBatchQueue((prev) =>
          prev.map((q) =>
            q.id === item.id ? { ...q, status: 'FAILED', message: data?.error || '분석 실패' } : q
          )
        );
        return;
      }

      const draft: AiExtractionDraft = {
        id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        fileName: item.file.name,
        mimeType: data.mimeType,
        rawText: previewRawText,
        sourceUrl: data.sourceUrl || '',
        extractedAt: data.extractedAt,
        model: data.model,
        status: 'PENDING',
        extracted: data.extracted,
      };
      onUpdateDataset((prev) => ({ ...prev, aiDrafts: [draft, ...prev.aiDrafts] }));
      setBatchQueue((prev) =>
        prev.map((q) => (q.id === item.id ? { ...q, status: 'DONE', message: '검토 대기열에 추가됨' } : q))
      );
    } catch (err) {
      setBatchQueue((prev) =>
        prev.map((q) =>
          q.id === item.id
            ? { ...q, status: 'FAILED', message: err instanceof Error ? err.message : '처리 오류' }
            : q
        )
      );
    }
  };

  const handleBatchFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    const newItems: BatchUploadItem[] = files.map((file, idx) => ({
      id: `batch-${Date.now()}-${idx}`,
      file,
      status: 'QUEUED',
      message: '대기 중',
    }));
    setBatchQueue((prev) => [...newItems, ...prev]);
    for (const item of newItems) {
      await processSingleBatchFile(item);
    }
    e.target.value = '';
  };

  // Real approve: actually inserts posting + position + requirement into active dataset!
  const handleApproveDraft = (draftId: string) => {
    onUpdateDataset((prev) => {
      const draft = prev.aiDrafts.find((d) => d.id === draftId);
      if (!draft) return prev;
      const ex = draft.extracted;
      const today = new Date().toISOString().slice(0, 10);

      const matchedInst = prev.institutions.find((inst) => {
        const cleanInst = inst.name.replace(/\s+/g, '').toLowerCase();
        const cleanEx = (ex.institutionName || '').replace(/\s+/g, '').toLowerCase();
        return cleanEx && (cleanInst === cleanEx || cleanInst.includes(cleanEx) || cleanEx.includes(cleanInst));
      });

      const postingId = `post-ai-${Date.now()}`;
      const openDate = ex.openDate && /^\d{4}-\d{2}-\d{2}$/.test(ex.openDate) ? ex.openDate : today;
      const closeDate = ex.closeDate && /^\d{4}-\d{2}-\d{2}$/.test(ex.closeDate) ? ex.closeDate : '미정';

      const nextPostings = matchedInst
        ? [
            {
              id: postingId,
              institutionId: matchedInst.id,
              year: Number(openDate.slice(0, 4)) || 2026,
              half: (Number(openDate.slice(5, 7)) <= 6 ? '상반기' : '하반기') as '상반기' | '하반기',
              month: Number(openDate.slice(5, 7)) || 12,
              title: ex.title || `${ex.institutionName} 채용공고 (AI 추출)`,
              hireType: (ex.hireType === '경력' ? '경력' : ex.hireType === '신입·경력' ? '신입·경력' : '신입') as '신입' | '경력' | '신입·경력',
              employmentType: (ex.employmentType === '계약직' ? '계약직' : ex.employmentType === '무기계약직' ? '무기계약직' : '정규직') as '정규직' | '무기계약직' | '계약직',
              status: 'ACTIVE' as const,
              openDate,
              closeDate,
              announcementUrl: draft.sourceUrl || matchedInst.recruitUrl,
              applyUrl: draft.sourceUrl || matchedInst.recruitUrl,
              competitionRate: null,
              isDemo: prev.mode === 'DEMO',
              verificationStatus: 'VERIFIED' as const,
              dataSourceId: prev.dataSources[0]?.id ?? 'src-manual',
              baseDate: today,
              collectedAt: today,
              origin: 'AI_EXTRACTED' as const,
            },
            ...prev.postings,
          ]
        : prev.postings;

      const nextPositions = matchedInst
        ? [
            ...prev.positions,
            {
              id: `pos-${postingId}`,
              postingId,
              jobFamily: ex.jobFamily || '전산',
              positionTitle: ex.title || 'IT·전산',
              headcount: typeof ex.headcount === 'number' && ex.headcount > 0 ? ex.headcount : 0,
              workLocation: ex.workLocation || ex.region || '미확인',
            },
          ]
        : prev.positions;

      const nextRequirements = matchedInst
        ? [
            ...prev.requirements,
            {
              id: `req-${postingId}`,
              postingId,
              educationRequired: (ex.educationRequirement?.includes('무관') ? '학력무관' : '학사') as '학력무관' | '학사',
              requiresExperience: Boolean(ex.hireType === '경력'),
              requiredCertificates: ex.requiredCertificates ?? [],
              requiredCertificateMode: 'ANY' as const,
              preferredCertificates: ex.preferredCertificates ?? [],
              requiredLanguage: ex.languageRequirement?.includes('무관')
                ? { examType: '없음', minScoreLabel: '어학 무관', minNumericScore: null }
                : null,
              preferredLanguage: ex.preferredLanguage || '',
              ncsSubjects: ex.ncsSubjects ?? [],
              majorSubjects: ex.majorSubjects ?? [],
              isIncompleteInfo: !ex.languageRequirement,
              notes: ex.missingOrAmbiguousNotes.join(' / '),
            },
          ]
        : prev.requirements;

      return {
        ...prev,
        lastUpdated: today,
        postings: nextPostings,
        positions: nextPositions,
        requirements: nextRequirements,
        aiDrafts: prev.aiDrafts.map((d) => (d.id === draftId ? { ...d, status: 'APPROVED' } : d)),
        verificationLogs: [
          {
            id: `vlog-${Date.now()}`,
            entityType: 'job_posting',
            entityId: matchedInst ? postingId : draftId,
            entityName: ex.title || ex.institutionName,
            action: 'AI_APPROVE',
            previousStatus: 'UNVERIFIED',
            newStatus: 'VERIFIED',
            origin: 'AI_EXTRACTED',
            actor: 'authenticated-admin',
            message: matchedInst
              ? `승인 및 ${matchedInst.name} 채용공고 실제 반영 완료`
              : '승인 완료 (일치하는 기존 기관 없음 — 기관 먼저 등록 필요)',
            createdAt: new Date().toISOString(),
          },
          ...prev.verificationLogs,
        ],
      };
    });
  };

  const handleRejectDraft = (draftId: string) => {
    onUpdateDataset((prev) => ({
      ...prev,
      aiDrafts: prev.aiDrafts.map((d) => (d.id === draftId ? { ...d, status: 'REJECTED' } : d)),
    }));
  };

  const handleChangeInstStatus = (instId: string, nextStatus: VerificationStatus) => {
    onUpdateDataset((prev) => {
      const target = prev.institutions.find((i) => i.id === instId);
      if (!target) return prev;
      return {
        ...prev,
        institutions: prev.institutions.map((i) =>
          i.id === instId ? { ...i, verificationStatus: nextStatus } : i
        ),
        verificationLogs: [
          {
            id: `vlog-${Date.now()}`,
            entityType: 'institution',
            entityId: instId,
            entityName: target.name,
            action: 'VERIFY',
            previousStatus: target.verificationStatus,
            newStatus: nextStatus,
            origin: 'MANUAL_ADMIN',
            actor: 'authenticated-admin',
            message: `검증 상태 변경: ${target.verificationStatus} → ${nextStatus}`,
            createdAt: new Date().toISOString(),
          },
          ...prev.verificationLogs,
        ],
      };
    });
  };

  const handleRunCollector = async () => {
    if (!adminToken) return;
    setCollectorRunning(true);
    try {
      const res = await fetch('/api/collector/run', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        await fetchCollectorStatus();
      }
    } finally {
      setCollectorRunning(false);
    }
  };

  const handleServerBackup = async () => {
    if (!adminToken) return;
    setBackupNotice('');
    const res = await fetch('/api/admin/backup', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ mode: dataMode, dataset }),
    });
    const data = await res.json();
    if (res.ok) {
      setBackupNotice(`서버 메모리 백업 완료 (${data.mode}, 기관 ${data.institutionCount}개 · ${data.savedAt.slice(0, 19).replace('T', ' ')})`);
    } else {
      setBackupNotice(data?.error || '서버 백업 실패');
    }
  };

  const handleServerRestore = async () => {
    if (!adminToken) return;
    setBackupNotice('');
    const res = await fetch(`/api/admin/backup?mode=${dataMode}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const data = await res.json();
    if (res.ok && data.backup?.data) {
      onUpdateDataset(() => data.backup.data as PublicInsideDataset);
      setBackupNotice(`서버 백업 복원 완료 (${data.backup.institutionCount}개 기관)`);
    } else {
      setBackupNotice('해당 모드의 서버 백업 스냅샷이 없습니다.');
    }
  };

  const handleJsonImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result ?? '')) as PublicInsideDataset;
        if (!parsed || parsed.mode !== dataMode || !Array.isArray(parsed.institutions)) {
          setBackupNotice(`오류: 현재 모드(${dataMode})와 일치하는 올바른 JSON 백업 파일이 아닙니다.`);
          return;
        }
        onUpdateDataset(() => parsed);
        setBackupNotice(`JSON 백업 복원 완료 (기관 ${parsed.institutions.length}개)`);
      } catch {
        setBackupNotice('JSON 파일 형식을 해석하지 못했습니다.');
      }
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  // Auth Gate Render
  if (authLoading) {
    return (
      <div className="flex items-center justify-center py-20 text-sm text-slate-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        관리자 인증 상태 확인 중...
      </div>
    );
  }

  if (serverUnavailable) {
    return (
      <div className="mx-auto max-w-md py-12">
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3 dark:border-slate-800 dark:bg-[#111A2E]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0F1D36] text-white dark:bg-blue-600">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900 dark:text-white">
                관리자 기능 안내
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                현재 주소는 정적 배포(GitHub Pages) 환경입니다.
              </p>
            </div>
          </div>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            관리자 인증, PDF 공고 추출, 실시간 동기화, 서버 백업은 백엔드 서버가 포함된{' '}
            <strong className="font-semibold text-slate-900 dark:text-white">AI Studio 작업 공간</strong>
            에서 이용해 주세요.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            기관·연봉 조회, 비교, 자격증 ROI, 캘린더, 마이페이지 백업·복원은 지금 화면에서도 모두 정상 동작합니다.
          </p>
        </div>
      </div>
    );
  }

  if (!authStatus?.authenticated || !adminToken) {
    return (
      <div className="mx-auto max-w-md py-12">
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5 dark:border-slate-800 dark:bg-[#111A2E]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0F1D36] text-white dark:bg-blue-600">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                {authStatus?.setupRequired ? '관리자 초기 비밀번호 설정' : '관리자 인증 로그인'}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {authStatus?.setupRequired
                  ? '최초 1회 관리자 비밀번호(8자 이상)를 설정하여 관리자 기능을 잠금 해제합니다.'
                  : 'ADMIN_PASSCODE 또는 설정된 관리자 비밀번호를 입력하세요.'}
              </p>
            </div>
          </div>

          <form onSubmit={handleAuthSetupOrLogin} className="space-y-3">
            <input
              type="password"
              required
              minLength={authStatus?.setupRequired ? 8 : 1}
              value={passcodeInput}
              onChange={(e) => setPasscodeInput(e.target.value)}
              placeholder={authStatus?.setupRequired ? '새 관리자 비밀번호 (8자 이상)' : '관리자 비밀번호'}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm dark:border-slate-700 dark:bg-slate-900"
            />
            {authError && (
              <p className="text-xs text-rose-700 dark:text-rose-400">{authError}</p>
            )}
            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full rounded-lg bg-[#0F1D36] py-2.5 text-sm font-medium text-white hover:bg-[#1A2F54] disabled:opacity-50 dark:bg-blue-600"
            >
              {authSubmitting
                ? '확인 중...'
                : authStatus?.setupRequired
                  ? '초기 비밀번호 설정 및 로그인'
                  : '로그인'}
            </button>
          </form>

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            인증 토큰은 브라우저 메모리에만 보관되며 새로고침 시 다시 로그인해야 합니다. 배포 환경에서는{' '}
            <code className="font-mono">ADMIN_PASSCODE</code> 환경변수를 Settings &gt; Secrets에 설정하는 것을 권장합니다.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            관리자 데이터 스튜디오 ({dataMode})
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            인증 방식: {authStatus.authSource === 'ENV' ? '환경변수(ADMIN_PASSCODE)' : '로컬 초기 설정'} · LIVE와 DEMO 데이터는 저장소가 완전히 분리됩니다.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 p-0.5 dark:border-slate-700">
            <button
              type="button"
              onClick={() => onSwitchMode('LIVE')}
              className={`rounded-md px-2.5 py-1.5 text-xs font-semibold ${
                dataMode === 'LIVE' ? 'bg-[#0F1D36] text-white dark:bg-emerald-600' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              LIVE
            </button>
            <button
              type="button"
              onClick={() => onSwitchMode('DEMO')}
              className={`rounded-md px-2.5 py-1.5 text-xs font-semibold ${
                dataMode === 'DEMO' ? 'bg-blue-600 text-white' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              DEMO
            </button>
          </div>
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111A2E] dark:text-slate-200"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{dataMode} 초기화</span>
            </button>
          ) : (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-xs dark:border-rose-800 dark:bg-rose-950/60">
              <span>초기화?</span>
              <button
                type="button"
                onClick={() => {
                  onResetDemoData();
                  setConfirmReset(false);
                }}
                className="rounded bg-rose-700 px-2 py-0.5 font-medium text-white"
              >
                확인
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded border border-slate-300 bg-white px-2 py-0.5 text-slate-700"
              >
                취소
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111A2E] dark:text-slate-300"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>로그아웃</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800 overflow-x-auto w-fit max-w-full">
        {([
          { id: 'overview', label: '현황·검증이력' },
          { id: 'register', label: '등록·연봉수정·CSV' },
          { id: 'ai-extract', label: 'AI PDF·텍스트 업로드' },
          { id: 'quality', label: `중복·누락 점검 (${quality.missing.length + quality.conflicts.length})` },
          { id: 'collector', label: '수집·백업 관리' },
          { id: 'sources', label: '출처·연동 현황' },
        ] as Array<{ id: AdminTab; label: string }>).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
              tab === t.id
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111A2E]">
              <div className="text-xs text-slate-500">전체 기관 ({dataMode})</div>
              <div className="mt-1 font-mono text-2xl font-bold tabular-nums">{dataset.institutions.length}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111A2E]">
              <div className="text-xs text-slate-500">채용공고/프로파일</div>
              <div className="mt-1 font-mono text-2xl font-bold tabular-nums">{dataset.postings.length}</div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111A2E]">
              <div className="text-xs text-slate-500">AI 검토 대기</div>
              <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-blue-700 dark:text-blue-400">
                {dataset.aiDrafts.filter((d) => d.status === 'PENDING').length}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#111A2E]">
              <div className="text-xs text-slate-500">미확인·누락·상충</div>
              <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-400">
                {quality.conflicts.length + quality.missing.length}
              </div>
            </div>
          </div>

          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-[#111A2E]">
            <div className="p-5 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold">데이터 업데이트 및 검증 이력</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500 dark:border-slate-800">
                    <th className="py-2.5 pl-5 pr-2 text-left font-medium">일시</th>
                    <th className="py-2.5 px-2 text-left font-medium">대상</th>
                    <th className="py-2.5 px-2 text-left font-medium">출처 구분</th>
                    <th className="py-2.5 px-2 text-left font-medium">상태</th>
                    <th className="py-2.5 pl-2 pr-5 text-left font-medium">내용</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {dataset.verificationLogs.slice(0, 20).map((log) => (
                    <tr key={log.id}>
                      <td className="py-2.5 pl-5 pr-2 font-mono text-slate-500 whitespace-nowrap">
                        {log.createdAt.slice(0, 16).replace('T', ' ')}
                      </td>
                      <td className="py-2.5 px-2 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {log.entityName}
                      </td>
                      <td className="py-2.5 px-2 text-slate-500 whitespace-nowrap">{log.origin}</td>
                      <td className="py-2.5 px-2 whitespace-nowrap">
                        <VerificationText status={log.newStatus} />
                      </td>
                      <td className="py-2.5 pl-2 pr-5 text-slate-600 dark:text-slate-400">{log.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {tab === 'register' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={handleAddInstitution} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-[#111A2E]">
            <h2 className="text-base font-semibold">기관 신규 등록</h2>
            {instMsg && <div className="text-xs text-emerald-700 dark:text-emerald-400">{instMsg}</div>}
            <input
              type="text"
              required
              value={instName}
              onChange={(e) => setInstName(e.target.value)}
              placeholder="기관명"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            />
            <div className="grid grid-cols-2 gap-2 text-xs">
              <input
                type="text"
                value={instRegion}
                onChange={(e) => setInstRegion(e.target.value)}
                placeholder="본사 지역"
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
              />
              <select
                value={instType}
                onChange={(e) => setInstType(e.target.value as InstitutionType)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="공기업">공기업</option>
                <option value="준정부기관">준정부기관</option>
                <option value="기타공공기관">기타공공기관</option>
                <option value="지방공기업">지방공기업</option>
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <label className="space-y-1">
                <span className="text-slate-500">평균연봉(만원)</span>
                <input
                  type="number"
                  value={instAvgSalary}
                  onChange={(e) => setInstAvgSalary(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-900"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">신입초임(만원)</span>
                <input
                  type="number"
                  value={instStartSalary}
                  onChange={(e) => setInstStartSalary(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-900"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">근속(선택)</span>
                <input
                  type="number"
                  step="0.1"
                  placeholder="미확인"
                  value={instTenure}
                  onChange={(e) => setInstTenure(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-900"
                />
              </label>
            </div>
            <button type="submit" className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0F1D36] py-2 text-sm font-medium text-white dark:bg-blue-600">
              <Plus className="h-4 w-4" />
              <span>기관 등록 (UNVERIFIED)</span>
            </button>
          </form>

          {/* Salary Editor */}
          <form onSubmit={handleSaveSalary} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-[#111A2E]">
            <h2 className="text-base font-semibold">연도별 연봉 등록·수정</h2>
            {salNotice && <div className="text-xs text-emerald-700 dark:text-emerald-400">{salNotice}</div>}
            <div className="grid grid-cols-3 gap-2 text-xs">
              <select
                value={editSalInstId}
                onChange={(e) => setEditSalInstId(e.target.value)}
                className="col-span-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
              >
                {dataset.institutions.map((i) => (
                  <option key={i.id} value={i.id}>{i.name}</option>
                ))}
              </select>
              <input
                type="number"
                value={editSalYear}
                onChange={(e) => setEditSalYear(Number(e.target.value))}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 font-mono dark:border-slate-700 dark:bg-slate-900"
              />
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <label className="space-y-1">
                <span className="text-slate-500">기관 평균연봉(만원)</span>
                <input
                  type="number"
                  value={editSalAvg}
                  onChange={(e) => setEditSalAvg(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-900"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">기관 신입초임(만원)</span>
                <input
                  type="number"
                  value={editSalStart}
                  onChange={(e) => setEditSalStart(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-900"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">전산직 초임(미공개 시 비움)</span>
                <input
                  type="number"
                  placeholder="미공개"
                  value={editSalItStart}
                  onChange={(e) => setEditSalItStart(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-900"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">성과급 평균(미공개 시 비움)</span>
                <input
                  type="number"
                  placeholder="미공개"
                  value={editSalBonus}
                  onChange={(e) => setEditSalBonus(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-mono dark:border-slate-700 dark:bg-slate-900"
                />
              </label>
            </div>
            <button type="submit" className="w-full rounded-lg bg-[#0F1D36] py-2 text-sm font-medium text-white dark:bg-blue-600">
              연봉 저장 (UNVERIFIED)
            </button>
          </form>

          <form onSubmit={handleAddPosting} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-[#111A2E]">
            <h2 className="text-base font-semibold">채용공고 수동 등록</h2>
            <select
              value={postInstId}
              onChange={(e) => setPostInstId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            >
              {dataset.institutions.map((inst) => (
                <option key={inst.id} value={inst.id}>{inst.name}</option>
              ))}
            </select>
            <input
              type="text"
              required
              value={postTitle}
              onChange={(e) => setPostTitle(e.target.value)}
              placeholder="채용공고 제목"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
            />
            <div className="grid grid-cols-3 gap-2 text-xs">
              <input
                type="date"
                value={postOpen}
                onChange={(e) => setPostOpen(e.target.value)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 font-mono dark:border-slate-700 dark:bg-slate-900"
              />
              <input
                type="text"
                value={postClose}
                onChange={(e) => setPostClose(e.target.value)}
                placeholder="YYYY-MM-DD 또는 미정"
                className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 font-mono dark:border-slate-700 dark:bg-slate-900"
              />
              <select
                value={postStatus}
                onChange={(e) => setPostStatus(e.target.value as 'ACTIVE' | 'UPCOMING' | 'CLOSED')}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="UPCOMING">채용예정</option>
                <option value="ACTIVE">접수중</option>
                <option value="CLOSED">마감됨</option>
              </select>
            </div>
            <button type="submit" className="w-full rounded-lg bg-[#0F1D36] py-2 text-sm font-medium text-white dark:bg-blue-600">
              공고 등록
            </button>
          </form>

          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-[#111A2E]">
            <h2 className="text-base font-semibold">CSV 일괄 가져오기</h2>
            <p className="text-xs text-slate-500">권장 컬럼: 기관명, 지역, 평균연봉, 초임</p>
            <label className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-4 py-2 text-xs font-medium cursor-pointer hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900">
              <Upload className="h-4 w-4" />
              <span>CSV 파일 선택</span>
              <input type="file" accept=".csv,text/csv" onChange={handleCsvUpload} className="hidden" />
            </label>
            {csvNotice && <p className="text-xs text-blue-700 dark:text-blue-400">{csvNotice}</p>}
            {csvPreview && csvPreview.rows.length > 0 && (
              <button
                type="button"
                onClick={handleApplyCsvImport}
                className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-600"
              >
                미리보기 확인 후 반영 ({csvPreview.rows.length}건)
              </button>
            )}
          </section>
        </div>
      )}

      {tab === 'ai-extract' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-[#111A2E]">
              <h2 className="text-base font-semibold flex items-center gap-2">
                <FileText className="h-4 w-4 text-blue-600" />
                <span>PDF · 이미지 다중 파일 AI 업로드</span>
              </h2>
              <p className="text-xs text-slate-500">
                채용공고 PDF, 캡처 이미지(PNG/JPG/WEBP), TXT 파일을 여러 개 선택하면 Gemini 멀티모달로 지원자격·자격증·근거 문장을 추출해 대기열에 올립니다. (파일당 6MB 이하 권장)
              </p>
              <input
                type="url"
                value={rawSourceUrl}
                onChange={(e) => setRawSourceUrl(e.target.value)}
                placeholder="공식 출처 URL"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
              />
              <label className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center cursor-pointer hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900/50">
                <Upload className="h-5 w-5 text-slate-400" />
                <span className="mt-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                  PDF / 이미지 / TXT 파일 여러 개 선택
                </span>
                <input
                  type="file"
                  multiple
                  accept=".pdf,image/png,image/jpeg,image/webp,.txt"
                  onChange={handleBatchFilesSelected}
                  className="hidden"
                />
              </label>

              {batchQueue.length > 0 && (
                <ul className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
                  {batchQueue.map((item) => (
                    <li key={item.id} className="py-2 flex items-center justify-between gap-2">
                      <span className="truncate text-slate-800 dark:text-slate-200">{item.file.name}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={
                            item.status === 'DONE'
                              ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                              : item.status === 'FAILED'
                                ? 'text-rose-700 dark:text-rose-400 font-semibold'
                                : 'text-blue-700 dark:text-blue-400'
                          }
                        >
                          {item.status === 'PROCESSING' ? '처리중' : item.status === 'DONE' ? '성공' : item.status === 'FAILED' ? '실패' : '대기'}
                        </span>
                        {item.status === 'FAILED' && (
                          <button
                            type="button"
                            onClick={() => void processSingleBatchFile(item)}
                            className="text-blue-700 underline"
                          >
                            재시도
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <form onSubmit={handleRunAiExtract} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-[#111A2E]">
              <h2 className="text-base font-semibold">채용공고 텍스트 직접 붙여넣기</h2>
              <textarea
                rows={7}
                value={rawPostingText}
                onChange={(e) => setRawPostingText(e.target.value)}
                placeholder="PDF 또는 웹에서 복사한 채용공고 원문 텍스트..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm dark:border-slate-700 dark:bg-slate-900"
              />
              {extractError && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{extractError}</span>
                </div>
              )}
              <button
                type="submit"
                disabled={extracting || !rawPostingText.trim()}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0F1D36] px-4 py-2 text-xs font-medium text-white disabled:opacity-40 dark:bg-blue-600"
              >
                {extracting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>AI 구조화 추출 실행</span>
              </button>
            </form>
          </div>

          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              검토 대기열 ({dataset.aiDrafts.length}건) — 승인 시 실제 채용공고 DB에 반영됩니다
            </h3>
            {dataset.aiDrafts.map((d) => (
              <article key={d.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-[#111A2E]">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {d.extracted.institutionName || '기관 미확인'}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="font-mono text-slate-500">{d.fileName || d.model}</span>
                    <span className="text-slate-400">·</span>
                    <span
                      className={`font-semibold ${
                        d.status === 'APPROVED'
                          ? 'text-emerald-700'
                          : d.status === 'REJECTED'
                            ? 'text-rose-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {d.status === 'APPROVED' ? '승인·반영됨' : d.status === 'REJECTED' ? '반려됨' : '검토 대기'}
                    </span>
                  </div>
                  {d.status === 'PENDING' && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleApproveDraft(d.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-600"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>승인 및 반영</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRejectDraft(d.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                      >
                        <X className="h-3.5 w-3.5" />
                        <span>반려</span>
                      </button>
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="rounded-lg bg-slate-50 p-3 space-y-1.5 dark:bg-slate-900">
                    <div className="font-semibold text-blue-700 dark:text-blue-400">AI 추출 결과</div>
                    <div>공고명: {d.extracted.title}</div>
                    <div>지역 / 근무지: {d.extracted.region || '미확인'} / {d.extracted.workLocation || '미확인'}</div>
                    <div>직렬 / 인원: {d.extracted.jobFamily || '미확인'} / {d.extracted.headcount ?? '미공개'}명</div>
                    <div>필수 자격증: {d.extracted.requiredCertificates.join(', ') || '없음/미기재'}</div>
                    <div>우대 자격증: {d.extracted.preferredCertificates.join(', ') || '없음/미기재'}</div>
                    <div>어학 기준: {d.extracted.languageRequirement || '미확인'}</div>
                    <div>검토 메모: {d.extracted.missingOrAmbiguousNotes.join(' / ') || '없음'}</div>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3 space-y-1.5 dark:bg-slate-900">
                    <div className="font-semibold text-slate-500">근거 원문 문장 (sourceQuotes)</div>
                    {d.extracted.sourceQuotes && d.extracted.sourceQuotes.length > 0 ? (
                      <ul className="space-y-1 text-slate-700 dark:text-slate-300">
                        {d.extracted.sourceQuotes.map((q, qi) => (
                          <li key={qi}>
                            <span className="font-semibold">{q.field}:</span> &ldquo;{q.quote}&rdquo;{' '}
                            {q.pageHint && <span className="font-mono text-slate-400">({q.pageHint})</span>}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="whitespace-pre-wrap text-slate-600 dark:text-slate-400 line-clamp-6">
                        {d.rawText}
                      </p>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </section>
        </div>
      )}

      {tab === 'quality' && (
        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-[#111A2E]">
            <h2 className="text-base font-semibold">중복 데이터 탐지 ({quality.duplicates.length}건)</h2>
            {quality.duplicates.length === 0 ? (
              <p className="text-xs text-slate-500">유사 중복 기관명이 탐지되지 않았습니다.</p>
            ) : (
              <ul className="space-y-1.5 text-xs">
                {quality.duplicates.map((dup, i) => (
                  <li key={i} className="text-rose-700 dark:text-rose-400">
                    {dup.reason}: {dup.names.join(', ')}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-[#111A2E]">
            <div className="p-5 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold">미확인·누락·상충 항목 및 검증 상태 관리</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500 dark:border-slate-800">
                    <th className="py-2.5 pl-5 pr-2 text-left font-medium">기관명</th>
                    <th className="py-2.5 px-2 text-left font-medium">점검 항목</th>
                    <th className="py-2.5 px-2 text-left font-medium">현재 상태</th>
                    <th className="py-2.5 pl-2 pr-5 text-right font-medium">상태 변경</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {quality.missing.map(({ institution, missingFields }) => (
                    <tr key={institution.id}>
                      <td className="py-2.5 pl-5 pr-2 font-medium whitespace-nowrap">{institution.name}</td>
                      <td className="py-2.5 px-2 text-slate-600 dark:text-slate-400">{missingFields.join(', ')}</td>
                      <td className="py-2.5 px-2 whitespace-nowrap"><VerificationText status={institution.verificationStatus} /></td>
                      <td className="py-2.5 pl-2 pr-5 text-right">
                        <select
                          value={institution.verificationStatus}
                          onChange={(e) => handleChangeInstStatus(institution.id, e.target.value as VerificationStatus)}
                          className="rounded border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                        >
                          <option value="VERIFIED">VERIFIED</option>
                          <option value="UNVERIFIED">UNVERIFIED</option>
                          <option value="MISSING">MISSING</option>
                          <option value="CONFLICT">CONFLICT</option>
                          <option value="DEMO">DEMO</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {tab === 'collector' && (
        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-[#111A2E]">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-semibold">자동 수집 파이프라인 & 상태 점검</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  {collectorStatus?.schedulerNote ?? '스케줄러 미연동 상태입니다.'}
                </p>
              </div>
              <button
                type="button"
                disabled={collectorRunning}
                onClick={() => void handleRunCollector()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F1D36] px-4 py-2 text-xs font-medium text-white disabled:opacity-50 dark:bg-blue-600 whitespace-nowrap"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${collectorRunning ? 'animate-spin' : ''}`} />
                <span>공식 출처 연결 점검 실행</span>
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500 dark:border-slate-800">
                    <th className="py-2 pr-3 text-left font-medium">일시</th>
                    <th className="py-2 px-3 text-left font-medium">출처</th>
                    <th className="py-2 px-3 text-left font-medium">결과</th>
                    <th className="py-2 pl-3 text-left font-medium">메시지</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(collectorStatus?.logs ?? []).map((log) => (
                    <tr key={log.id}>
                      <td className="py-2 pr-3 font-mono text-slate-500 whitespace-nowrap">
                        {log.ranAt.slice(0, 19).replace('T', ' ')}
                      </td>
                      <td className="py-2 px-3 font-medium whitespace-nowrap">{log.sourceName}</td>
                      <td className="py-2 px-3 font-mono font-semibold whitespace-nowrap">{log.status}</td>
                      <td className="py-2 pl-3 text-slate-600 dark:text-slate-400">{log.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-[#111A2E]">
            <div>
              <h2 className="text-base font-semibold flex items-center gap-2">
                <Database className="h-4 w-4 text-slate-500" />
                <span>데이터 백업 및 복원 ({dataMode})</span>
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                현재 활성 모드의 스냅샷을 서버 메모리 또는 로컬 JSON 파일로 백업·복원합니다.
              </p>
            </div>
            {backupNotice && (
              <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs text-blue-900 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
                {backupNotice}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleServerBackup()}
                className="rounded-lg bg-[#0F1D36] px-4 py-2 text-xs font-medium text-white dark:bg-blue-600"
              >
                서버 스냅샷 백업
              </button>
              <button
                type="button"
                onClick={() => void handleServerRestore()}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                서버 스냅샷 복원
              </button>
              <button
                type="button"
                onClick={() => downloadJsonFile(`public_inside_backup_${dataMode.toLowerCase()}_${dataset.lastUpdated}.json`, dataset)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <Download className="h-3.5 w-3.5" />
                <span>JSON 백업 다운로드</span>
              </button>
              <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                <Upload className="h-3.5 w-3.5" />
                <span>JSON 백업 복원</span>
                <input type="file" accept=".json,application/json" onChange={handleJsonImport} className="hidden" />
              </label>
            </div>
          </section>
        </div>
      )}

      {tab === 'sources' && (
        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-[#111A2E]">
            <div className="p-5 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-base font-semibold">공식 데이터 출처 목록 ({dataMode})</h2>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {dataset.dataSources.map((src) => {
                const safe = sanitizeExternalUrl(src.url);
                return (
                  <div key={src.id} className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white">{src.name}</span>
                        <VerificationText status={src.verificationStatus} />
                      </div>
                      <p className="mt-0.5 text-slate-500">{src.notes}</p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 font-mono text-slate-500">
                      <span>기준 {src.baseDate}</span>
                      {safe && (
                        <a
                          href={safe}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-blue-700 hover:underline dark:text-blue-400 font-sans"
                        >
                          <span>방문</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-[#111A2E]">
            <h2 className="text-base font-semibold">외부 API / DB / 보안 연동 현황</h2>
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {LIVE_INTEGRATION_REQUIREMENTS.map((req) => (
                <li key={req.name} className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-xs">
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-white">{req.name}</span>
                    <p className="text-slate-500 mt-0.5">{req.detail}</p>
                  </div>
                  <span
                    className={`font-semibold shrink-0 whitespace-nowrap ${
                      req.status === '적용 완료'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {req.status}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </div>
  );
}
