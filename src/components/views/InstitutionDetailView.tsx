import React, { useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  ExternalLink,
  GitCompareArrows,
  Check,
  Copy,
  RefreshCw,
  Plus,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import type { PublicInsideDataset, InstitutionSummaryView, UserState } from '../../types/schema';
import { calcDday, findSimilarInstitutions, formatEmployees, formatManwon, formatTenure } from '../../lib/analytics';
import { evaluatePostingEligibility } from '../../lib/matching';
import { sanitizeExternalUrl } from '../../lib/csv';
import {
  fetchLiveSyncPosting,
  isPlaceholderPosting,
  type LiveSyncResponse,
} from '../../lib/liveSync';
import {
  InstitutionMark,
  MatchStatusText,
  PostingStatusText,
  VerificationText,
} from '../ui/Primitives';

interface InstitutionDetailViewProps {
  dataset: PublicInsideDataset;
  view: InstitutionSummaryView;
  allViews: InstitutionSummaryView[];
  userState: UserState;
  isBookmarked: boolean;
  isCompared: boolean;
  compareDisabled: boolean;
  onBack: () => void;
  onSelectInstitution: (id: string) => void;
  onToggleBookmark: () => void;
  onToggleCompare: () => void;
  onApplyLiveSyncResult?: (
    institutionId: string,
    result: LiveSyncResponse
  ) => { addedCount: number; updatedCount: number; replacedPlaceholder: boolean };
  onAddApplication?: (institutionId: string, postingId: string, title: string, deadline: string) => void;
}

export function InstitutionDetailView({
  dataset,
  view,
  allViews,
  userState,
  isBookmarked,
  isCompared,
  compareDisabled,
  onBack,
  onSelectInstitution,
  onToggleBookmark,
  onToggleCompare,
  onApplyLiveSyncResult,
  onAddApplication,
}: InstitutionDetailViewProps) {
  const { institution, hqLocation, latestSalary, salaryHistory, latestStats, benefits, dataSource, postings, latestRequirement, latestStages } = view;
  const latestPosting = postings.find((p) => p.hireType !== '경력' && p.employmentType === '정규직') ?? postings[0];
  const personalMatch = latestPosting
    ? evaluatePostingEligibility(dataset, latestPosting.id, userState.profile, userState.qualifications)
    : null;
  const similarInstitutions = findSimilarInstitutions(view, allViews, 4);

  const salaryChartData = salaryHistory.map((s) => ({
    year: `${s.year}`,
    평균연봉: s.avgSalary,
    신입초임: s.startingSalary,
    전산직초임: s.itTrackStartingSalary,
  }));

  const yearlyHiringData = [2022, 2023, 2024, 2025, 2026].map((year) => {
    const yearPostingIds = new Set(postings.filter((p) => p.year === year && p.hireType !== '경력').map((p) => p.id));
    const headcount = dataset.positions
      .filter((pos) => yearPostingIds.has(pos.postingId))
      .reduce((sum, pos) => sum + pos.headcount, 0);
    return { year: `${year}`, 채용인원: headcount };
  });

  const currentPostings = postings.filter((p) => p.status !== 'CLOSED');
  const pastPostings = postings.filter((p) => p.status === 'CLOSED');
  const safeWebsite = sanitizeExternalUrl(institution.websiteUrl);
  const safeRecruitUrl = sanitizeExternalUrl(institution.recruitUrl);
  const [copiedName, setCopiedName] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncOutcome, setSyncOutcome] = useState<{
    instId: string;
    result: LiveSyncResponse;
    addedCount: number;
    updatedCount: number;
    replacedPlaceholder: boolean;
  } | null>(null);
  const [expandedPostingId, setExpandedPostingId] = useState<string | null>(null);

  const handleCopyForJobAlio = () => {
    try {
      navigator.clipboard?.writeText(institution.name);
    } catch {
      // ignore clipboard errors
    }
    setCopiedName(true);
    setTimeout(() => setCopiedName(false), 2500);
  };

  const handleLiveSync = async () => {
    if (dataset.mode !== 'LIVE' || !onApplyLiveSyncResult || syncing) return;
    setSyncing(true);
    setSyncError(null);
    try {
      const result = await fetchLiveSyncPosting({
        institutionName: institution.name,
        region: hqLocation.region,
        websiteUrl: institution.websiteUrl,
        recruitUrl: institution.recruitUrl,
        jobFamilies: view.jobFamilies,
      });
      const summary = onApplyLiveSyncResult(institution.id, result);
      setSyncOutcome({ instId: institution.id, result, ...summary });
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : '실시간 공고 확인 중 오류가 발생했습니다.');
    } finally {
      setSyncing(false);
    }
  };

  const activeOutcome = syncOutcome?.instId === institution.id ? syncOutcome : null;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>기관 목록으로</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleCompare}
            disabled={!isCompared && compareDisabled}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap disabled:opacity-40 ${
              isCompared
                ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111A2E] dark:text-slate-200'
            }`}
          >
            {isCompared ? <Check className="h-3.5 w-3.5" /> : <GitCompareArrows className="h-3.5 w-3.5" />}
            <span>{isCompared ? '비교함 담김' : '비교함 추가'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleBookmark}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              isBookmarked
                ? 'border-[#0F1D36] bg-[#0F1D36] text-white dark:border-blue-600 dark:bg-blue-600'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111A2E] dark:text-slate-200'
            }`}
          >
            {isBookmarked ? <BookmarkCheck className="h-3.5 w-3.5" /> : <Bookmark className="h-3.5 w-3.5" />}
            <span>{isBookmarked ? '관심 기관' : '관심 등록'}</span>
          </button>
        </div>
      </div>

      {/* Header Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-[#111A2E]">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="flex items-start gap-4">
            <InstitutionMark
              shortCode={institution.shortCode}
              accentColor={institution.accentColor}
              size="lg"
            />
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>{institution.type}</span>
                <span>·</span>
                <span>{institution.sector}</span>
                <span>·</span>
                <span>설립 {institution.establishedYear}년</span>
                <span>·</span>
                <VerificationText status={institution.verificationStatus} />
              </div>
              <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
                {institution.name}
              </h1>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
                {institution.summary}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                <span>본사: {hqLocation.address}</span>
                {safeWebsite && (
                  <a
                    href={safeWebsite}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-blue-700 hover:underline dark:text-blue-400"
                  >
                    <span>공식 홈페이지(참조)</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                {safeRecruitUrl && (
                  <a
                    href={safeRecruitUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={`${institution.name} 공식 채용 페이지로 이동`}
                    className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline dark:text-blue-400"
                  >
                    <span>{institution.name} 공식 채용</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
                <a
                  href="https://job.alio.go.kr/recruit.do"
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleCopyForJobAlio}
                  title="기관명을 클립보드에 복사하고 JOB-ALIO 채용 검색 페이지를 엽니다"
                  className="inline-flex items-center gap-1 text-slate-600 hover:text-blue-700 hover:underline dark:text-slate-400 dark:hover:text-blue-400"
                >
                  {copiedName ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedName ? '기관명 복사됨 · JOB-ALIO 열림' : 'JOB-ALIO 검색(기관명 복사)'}</span>
                </a>
              </div>
            </div>
          </div>
        </div>

        {/* Distinct Salary KPIs: Institution Total vs IT Track */}
        <div className="mt-6 grid grid-cols-2 md:grid-cols-4 gap-4 border-t border-slate-100 pt-5 dark:border-slate-800">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">정규직 평균연봉 (기관 전체)</div>
            <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
              {formatManwon(latestSalary.avgSalary)}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              {latestSalary.year} 결산 기준
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">신입 초임 (기관 전체)</div>
            <div className="mt-1 font-mono text-xl font-bold tabular-nums text-blue-700 dark:text-blue-400">
              {formatManwon(latestSalary.startingSalary)}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              성과급 평균: {formatManwon(latestSalary.performanceBonusAvg)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">전산직 별도 초임 / 평균</div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              {formatManwon(latestSalary.itTrackStartingSalary)}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
              평균: {formatManwon(latestSalary.itTrackAvgSalary)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">직원 수 / 평균 근속연수</div>
            <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-900 dark:text-white">
              {formatEmployees(latestStats.totalEmployees)}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              평균 근속 {formatTenure(latestStats.avgTenureYears)}
            </div>
          </div>
        </div>

        <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
          급여 구분 안내: {latestSalary.itSalaryNote} · 성과급 안내: {latestSalary.bonusDisclosureNote}
        </p>
      </section>

      {/* Charts: 5-year salary & 5-year IT hiring headcount */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111A2E]">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            {salaryHistory.length > 1 ? '최근 5년간 연봉 변화' : '연봉 추이 (2025 결산 확인분)'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            단위: 만원 (기관 전체 기준 · 전산직 공개 시 함께 표시)
          </p>
          {salaryHistory.length <= 1 ? (
            <div className="mt-4 flex h-64 flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-6 text-center dark:border-slate-700 dark:bg-slate-900/40">
              <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                2025년 ALIO 결산 확정치만 적재됨
              </div>
              <p className="mt-1.5 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                2021–2024년 시계열 수치는 임의로 추정·생성하지 않았습니다. 관리자 페이지에서 연도별 공식 결산 데이터를 추가하면 추이 차트가 자동 활성화됩니다.
              </p>
              <div className="mt-4 flex gap-6 font-mono text-sm tabular-nums">
                <div>
                  <span className="block text-[11px] text-slate-400">평균연봉</span>
                  <span className="font-bold text-slate-900 dark:text-white">{formatManwon(latestSalary.avgSalary)}</span>
                </div>
                <div>
                  <span className="block text-[11px] text-slate-400">신입 초임</span>
                  <span className="font-bold text-blue-700 dark:text-blue-400">{formatManwon(latestSalary.startingSalary)}</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-4 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={salaryChartData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                  <XAxis dataKey="year" tick={{ fontSize: 12 }} stroke="#64748b" />
                  <YAxis tick={{ fontSize: 11 }} stroke="#64748b" width={54} />
                  <Tooltip
                    formatter={(value: unknown) => (value === null ? '미공개' : `${Number(value).toLocaleString()}만원`)}
                    contentStyle={{
                      borderRadius: 8,
                      borderColor: '#cbd5e1',
                      fontSize: 12,
                    }}
                  />
                  <Line type="monotone" dataKey="평균연봉" stroke="#0F1D36" strokeWidth={2.5} dot={{ r: 3 }} />
                  <Line type="monotone" dataKey="신입초임" stroke="#2563EB" strokeWidth={2.5} dot={{ r: 3 }} />
                  {latestSalary.itTrackStartingSalary !== null && (
                    <Line type="monotone" dataKey="전산직초임" stroke="#059669" strokeWidth={2} strokeDasharray="4 4" dot={{ r: 3 }} />
                  )}
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111A2E]">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            연도별 전산·IT 신입 채용 인원 (2022–2026)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {view.recentHiresTotal > 0
              ? `확인된 채용 연도: ${view.hiringFrequencyYears}년 · 누적 ${view.recentHiresTotal}명 (미공개 연도는 공백 처리)`
              : 'ALIO 통합공시는 기관 전체 인원만 제공하여 직렬별 인원 미확인'}
          </p>
          {view.recentHiresTotal === 0 ? (
            <div className="mt-4 flex h-64 flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-6 text-center dark:border-slate-700 dark:bg-slate-900/40">
              <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                확인된 연도별 전산·IT 채용 인원 없음
              </div>
              <p className="mt-1.5 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                미공개 인원을 임의로 0명이나 추정치로 채우지 않았습니다. 공식 공고문이나 관리자 PDF 업로드로 인원을 추가하면 차트가 자동 표시됩니다.
              </p>
              {safeRecruitUrl && (
                <a
                  href={safeRecruitUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:bg-[#111A2E] dark:text-blue-400"
                >
                  <span>{institution.name} 공식 채용에서 확인</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          ) : (
            <div className="mt-4 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={yearlyHiringData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                  <XAxis dataKey="year" tick={{ fontSize: 12 }} stroke="#64748b" />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} stroke="#64748b" width={40} />
                  <Tooltip
                    formatter={(value: unknown) => (Number(value) > 0 ? `${Number(value)}명` : '미확인')}
                    contentStyle={{ borderRadius: 8, borderColor: '#cbd5e1', fontSize: 12 }}
                  />
                  <Bar dataKey="채용인원" fill="#2563EB" radius={[4, 4, 0, 0]} maxBarSize={44} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      {/* Requirements & Stages */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-[#111A2E]">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            지원 자격 · 자격증 · 어학 · 시험 정보
          </h2>
          <dl className="divide-y divide-slate-100 text-sm dark:divide-slate-800">
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">지원 학력</dt>
              <dd className="text-right font-medium text-slate-900 dark:text-slate-100">
                {latestRequirement?.educationRequired ?? '미공개'}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">필수 자격증</dt>
              <dd className="text-right font-medium text-slate-900 dark:text-slate-100">
                {latestRequirement && latestRequirement.requiredCertificates.length > 0
                  ? `${latestRequirement.requiredCertificates.join(latestRequirement.requiredCertificateMode === 'ALL' ? ' + ' : ' 또는 ')}`
                  : '없음 (자격증 무관)'}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">우대 자격증</dt>
              <dd className="text-right text-slate-700 dark:text-slate-300">
                {latestRequirement && latestRequirement.preferredCertificates.length > 0
                  ? latestRequirement.preferredCertificates.join(', ')
                  : '미공개'}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">필수 어학 조건</dt>
              <dd className="text-right font-medium text-slate-900 dark:text-slate-100">
                {view.languageSummary}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">우대 어학</dt>
              <dd className="text-right text-slate-700 dark:text-slate-300">
                {latestRequirement?.preferredLanguage || '미공개'}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">NCS 직업기초능력</dt>
              <dd className="text-right text-slate-700 dark:text-slate-300">
                {latestRequirement?.ncsSubjects.join(', ') || '미공개'}
              </dd>
            </div>
            <div className="py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400 shrink-0">전공시험 범위</dt>
              <dd className="text-right text-slate-700 dark:text-slate-300">
                {latestRequirement?.majorSubjects.join(', ') || '미공개'}
              </dd>
            </div>
          </dl>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-5 dark:border-slate-800 dark:bg-[#111A2E]">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">채용 전형 절차</h2>
            <ol className="mt-3 space-y-2.5">
              {latestStages.map((st) => (
                <li
                  key={st.id}
                  className="flex items-start justify-between gap-3 border-b border-slate-100 pb-2.5 last:border-0 last:pb-0 dark:border-slate-800"
                >
                  <div>
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      <span className="font-mono text-xs text-slate-400 mr-2">0{st.order}</span>
                      {st.stageName}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 pl-6">{st.detail}</p>
                  </div>
                  {st.weightLabel && (
                    <span className="text-xs font-mono text-slate-600 dark:text-slate-400 shrink-0 whitespace-nowrap">
                      {st.weightLabel}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </div>

          <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">복리후생 주요 항목</h3>
            <ul className="mt-2.5 space-y-2">
              {benefits.map((b) => (
                <li key={b.id} className="text-xs flex items-start justify-between gap-3">
                  <div>
                    <span className="font-medium text-slate-800 dark:text-slate-200">{b.title}</span>
                    <span className="text-slate-400 mx-1.5">·</span>
                    <span className="text-slate-600 dark:text-slate-400">{b.description}</span>
                  </div>
                  {b.annualValueLabel && (
                    <span className="font-mono text-slate-500 shrink-0 whitespace-nowrap">
                      {b.annualValueLabel}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>

      {/* Postings History & Source Verification */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-[#111A2E]">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              채용공고 현황 및 이력 ({currentPostings.length}건 진행·예정 / {pastPostings.length}건 과거)
            </h2>
            {dataset.mode === 'LIVE' && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                실시간 공고 확인 버튼으로 JOB-ALIO 및 공식 채용 페이지의 최신 공고·일정·자격요건을 검색해 반영합니다.
              </p>
            )}
          </div>
          {dataset.mode === 'LIVE' && onApplyLiveSyncResult && (
            <button
              type="button"
              onClick={handleLiveSync}
              disabled={syncing}
              className="self-start sm:self-auto inline-flex items-center gap-1.5 rounded-lg bg-[#0F1D36] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1A2F54] disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? '공식 공고 검색 중...' : '실시간 공고 확인·반영'}</span>
            </button>
          )}
        </div>

        {syncError && (
          <div className="mx-5 mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
            {syncError}
          </div>
        )}

        {activeOutcome && (
          <div className="mx-5 mt-4 rounded-lg border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-slate-700 space-y-2 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-blue-900 dark:text-blue-200">
                {activeOutcome.result.foundPostings.length > 0
                  ? `실시간 검색 반영 완료: 신규 ${activeOutcome.addedCount}건 · 갱신 ${activeOutcome.updatedCount}건${activeOutcome.replacedPlaceholder ? ' (미연동 요약 대체됨)' : ''}`
                  : '검색 완료: 현재 확인된 공식 진행·예정 IT 신규 공고 없음'}
              </span>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                기준일 {activeOutcome.result.referenceDate} · AI 웹 검색 수집 (원문 확인 필요)
              </span>
            </div>
            {activeOutcome.result.foundPostings.length === 0 && activeOutcome.result.noActivePostingReason && (
              <p className="text-slate-600 dark:text-slate-300">{activeOutcome.result.noActivePostingReason}</p>
            )}
            {activeOutcome.result.sources.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 border-t border-blue-200/60 dark:border-blue-900/60">
                <span className="text-slate-500 dark:text-slate-400">검색 근거:</span>
                {activeOutcome.result.sources.slice(0, 5).map((src) => {
                  const safeSrc = sanitizeExternalUrl(src.url);
                  if (!safeSrc) return null;
                  return (
                    <a
                      key={safeSrc}
                      href={safeSrc}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 text-blue-700 hover:underline dark:text-blue-300 max-w-[220px] truncate"
                    >
                      <span className="truncate">{src.title}</span>
                      <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                    </a>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2.5 pl-5 pr-3 text-left font-medium">상태</th>
                <th className="py-2.5 px-3 text-left font-medium">공고명</th>
                <th className="py-2.5 px-3 text-left font-medium">구분</th>
                <th className="py-2.5 px-3 text-right font-medium">접수기간</th>
                <th className="py-2.5 pl-3 pr-5 text-right font-medium">원문·관리</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {postings.map((p) => {
                const dday = calcDday(p.closeDate);
                const safeApply = sanitizeExternalUrl(p.applyUrl);
                const isAi = p.origin === 'AI_EXTRACTED';
                const isPlaceholder = isPlaceholderPosting(p);
                const isExpanded = expandedPostingId === p.id;
                const posHeadcount = dataset.positions
                  .filter((pos) => pos.postingId === p.id)
                  .reduce((sum, pos) => sum + pos.headcount, 0);

                return (
                  <React.Fragment key={p.id}>
                    <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 pl-5 pr-3 whitespace-nowrap">
                        <PostingStatusText status={p.status} />
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100">{p.title}</div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                          {p.status !== 'CLOSED' && (
                            <span className="font-mono text-amber-700 dark:text-amber-400">{dday.label}</span>
                          )}
                          {posHeadcount > 0 && (
                            <span className="font-mono text-slate-500 dark:text-slate-400">
                              모집 {posHeadcount}명
                            </span>
                          )}
                          {isAi && (
                            <span className="text-blue-700 dark:text-blue-400">
                              AI 웹 검색 수집 · 원문 확인 필요
                            </span>
                          )}
                          {p.rawSummaryText && (
                            <button
                              type="button"
                              onClick={() => setExpandedPostingId(isExpanded ? null : p.id)}
                              className="text-slate-500 hover:text-blue-700 underline dark:text-slate-400 dark:hover:text-blue-300"
                            >
                              {isExpanded ? '요약 접기' : '근거·내용 보기'}
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {p.hireType} · {p.employmentType}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {p.openDate} ~ {p.closeDate}
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {onAddApplication && !isPlaceholder && p.status !== 'CLOSED' && (
                            <button
                              type="button"
                              onClick={() => onAddApplication(p.institutionId, p.id, p.title, p.closeDate)}
                              className="inline-flex items-center gap-0.5 rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                            >
                              <Plus className="h-3 w-3" />
                              <span>지원 추가</span>
                            </button>
                          )}
                          {safeApply ? (
                            <a
                              href={safeApply}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
                            >
                              <span>채용 페이지</span>
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          ) : (
                            <span className="text-xs text-slate-400">링크 없음</span>
                          )}
                        </div>
                      </td>
                    </tr>
                    {isExpanded && p.rawSummaryText && (
                      <tr className="bg-slate-50/70 dark:bg-slate-900/50">
                        <td colSpan={5} className="px-5 py-3 text-xs text-slate-600 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                          {p.rawSummaryText}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="px-5 py-3.5 bg-slate-50/70 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:bg-slate-900/40 dark:border-slate-800 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-2">
            <span>출처: {dataSource?.name ?? 'DEMO'}</span>
            <span>·</span>
            <span className="font-mono tabular-nums">기준일 {institution.baseDate}</span>
            <span>·</span>
            <span className="font-mono tabular-nums">수집일 {institution.collectedAt}</span>
            <span>·</span>
            <VerificationText status={institution.verificationStatus} />
          </div>
          <span>
            {dataset.mode === 'LIVE' ? 'ALIO 2025 결산 공식 실데이터 (미공개 항목 추측 없음)' : '가상 데모 데이터 (실제 기관 공고와 무관)'}
          </span>
        </div>
      </section>

      {/* Personal Match & Similar Institutions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {personalMatch && (
          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-[#111A2E]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">내 스펙 적합도 판정</h2>
              <MatchStatusText status={personalMatch.status} />
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">{personalMatch.explanation}</p>
            <ul className="divide-y divide-slate-100 text-xs dark:divide-slate-800">
              {personalMatch.mandatoryGaps.map((g, i) => (
                <li key={i} className="py-2 flex items-center justify-between gap-3">
                  <div>
                    <span className="font-medium text-slate-800 dark:text-slate-200">{g.label}</span>
                    <span className="ml-2 text-slate-500 dark:text-slate-400">기준: {g.required}</span>
                  </div>
                  <span
                    className={`font-medium shrink-0 ${
                      g.met === true
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : g.met === false
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-slate-500'
                    }`}
                  >
                    {g.actual}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-[#111A2E]">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">유사 기관 추천</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            지역·기관유형·직렬·연봉대 유사도 기준 자동 산출
          </p>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {similarInstitutions.map(({ view: sim, reasons }) => (
              <button
                key={sim.institution.id}
                type="button"
                onClick={() => onSelectInstitution(sim.institution.id)}
                className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 rounded px-2 -mx-2 transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {sim.institution.name}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {reasons.join(' · ') || `${sim.hqLocation.region} · ${sim.institution.type}`}
                  </div>
                </div>
                <div className="text-right font-mono text-xs tabular-nums shrink-0">
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {formatManwon(sim.latestSalary.avgSalary)}
                  </div>
                  <div className="text-slate-500 dark:text-slate-400">
                    초임 {formatManwon(sim.latestSalary.startingSalary)}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
