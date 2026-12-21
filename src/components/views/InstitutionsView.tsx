import React, { useMemo, useState } from 'react';
import {
  Search,
  Download,
  LayoutList,
  LayoutGrid,
  Bookmark,
  BookmarkCheck,
  SlidersHorizontal,
  X,
  RotateCcw,
} from 'lucide-react';
import type { PublicInsideDataset, InstitutionSummaryView } from '../../types/schema';
import {
  formatManwon,
  formatTenure,
  getDistinctRegions,
  getDistinctJobFamilies,
  getDistinctInstitutionTypes,
} from '../../lib/analytics';
import { downloadCsv } from '../../lib/csv';
import { downloadExcelXls } from '../../lib/excel';
import {
  EmptyState,
  InstitutionMark,
  VerificationText,
} from '../ui/Primitives';

interface InstitutionsViewProps {
  dataset: PublicInsideDataset;
  views: InstitutionSummaryView[];
  initialSearch: string;
  bookmarkedInstIds: Set<string>;
  compareIds: string[];
  onSelectInstitution: (id: string) => void;
  onToggleBookmark: (id: string) => void;
  onToggleCompare: (id: string) => void;
  onRecordSearch: (q: string) => void;
}

type SortKey = 'avgSalary' | 'startingSalary' | 'tenure' | 'hiringFreq';

export function InstitutionsView({
  dataset,
  views,
  initialSearch,
  bookmarkedInstIds,
  compareIds,
  onSelectInstitution,
  onToggleBookmark,
  onToggleCompare,
  onRecordSearch,
}: InstitutionsViewProps) {
  const regions = useMemo(() => getDistinctRegions(dataset), [dataset]);
  const jobFamilies = useMemo(() => getDistinctJobFamilies(dataset), [dataset]);
  const instTypes = useMemo(() => getDistinctInstitutionTypes(dataset), [dataset]);
  const allReqCerts = useMemo(() => {
    const s = new Set<string>();
    views.forEach((v) => v.requiredCertificatesUnion.forEach((c) => s.add(c)));
    return Array.from(s);
  }, [views]);

  const [query, setQuery] = useState(initialSearch);
  const [regionFilter, setRegionFilter] = useState<string>('전체');
  const [typeFilter, setTypeFilter] = useState<string>('전체');
  const [jobFamilyFilter, setJobFamilyFilter] = useState<string>('전체');
  const [eduFilter, setEduFilter] = useState<string>('전체');
  const [employmentFilter, setEmploymentFilter] = useState<string>('전체');
  const [minStartSalary, setMinStartSalary] = useState<number>(0);
  const [minAvgSalary, setMinAvgSalary] = useState<number>(0);
  const [minTenure, setMinTenure] = useState<number>(0);
  const [certFilter, setCertFilter] = useState<string>('전체');
  const [langFilter, setLangFilter] = useState<'전체' | '무관' | '필요'>('전체');
  const [entryHistoryOnly, setEntryHistoryOnly] = useState(false);

  const [sortBy, setSortBy] = useState<SortKey>('avgSalary');
  const [viewMode, setViewMode] = useState<'table' | 'card'>('table');
  const [pageSize, setPageSize] = useState<number>(10);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  const resetFilters = () => {
    setQuery('');
    setRegionFilter('전체');
    setTypeFilter('전체');
    setJobFamilyFilter('전체');
    setEduFilter('전체');
    setEmploymentFilter('전체');
    setMinStartSalary(0);
    setMinAvgSalary(0);
    setMinTenure(0);
    setCertFilter('전체');
    setLangFilter('전체');
    setEntryHistoryOnly(false);
    setCurrentPage(1);
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return views
      .filter((v) => {
        if (q) {
          const hay = [
            v.institution.name,
            v.institution.sector,
            v.hqLocation.region,
            v.institution.type,
            ...v.jobFamilies,
            ...v.requiredCertificatesUnion,
            ...v.preferredCertificatesUnion,
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (regionFilter !== '전체' && v.hqLocation.region !== regionFilter) return false;
        if (typeFilter !== '전체' && v.institution.type !== typeFilter) return false;
        if (jobFamilyFilter !== '전체' && !v.jobFamilies.includes(jobFamilyFilter)) return false;
        if (eduFilter !== '전체') {
          const edu = v.latestRequirement?.educationRequired;
          if (!edu) return false;
          if (eduFilter === '학력무관' && edu !== '학력무관') return false;
          if (eduFilter === '학사' && edu !== '학사' && edu !== '학력무관') return false;
        }
        if (employmentFilter !== '전체') {
          const hasEmp = v.postings.some((p) => p.employmentType === employmentFilter);
          if (!hasEmp) return false;
        }
        if (v.latestSalary.startingSalary < minStartSalary) return false;
        if (v.latestSalary.avgSalary < minAvgSalary) return false;
        if (minTenure > 0 && (v.latestStats.avgTenureYears === null || v.latestStats.avgTenureYears < minTenure)) return false;
        if (certFilter === '무관') {
          if (v.requiredCertificatesUnion.length > 0) return false;
        } else if (certFilter !== '전체') {
          if (!v.requiredCertificatesUnion.includes(certFilter)) return false;
        }
        if (langFilter === '무관' && v.requiresLanguage) return false;
        if (langFilter === '필요' && !v.requiresLanguage) return false;
        if (entryHistoryOnly && !v.hasEntryLevelHistory) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'avgSalary') return b.latestSalary.avgSalary - a.latestSalary.avgSalary;
        if (sortBy === 'startingSalary') return b.latestSalary.startingSalary - a.latestSalary.startingSalary;
        if (sortBy === 'tenure') {
          const at = a.latestStats.avgTenureYears;
          const bt = b.latestStats.avgTenureYears;
          if (at === null && bt === null) return b.latestSalary.avgSalary - a.latestSalary.avgSalary;
          if (at === null) return 1;
          if (bt === null) return -1;
          return bt - at;
        }
        return b.hiringFrequencyYears - a.hiringFrequencyYears || b.recentHiresTotal - a.recentHiresTotal;
      });
  }, [
    views,
    query,
    regionFilter,
    typeFilter,
    jobFamilyFilter,
    eduFilter,
    employmentFilter,
    minStartSalary,
    minAvgSalary,
    minTenure,
    certFilter,
    langFilter,
    entryHistoryOnly,
    sortBy,
  ]);

  const totalPages = pageSize === 0 ? 1 : Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const paginated = useMemo(() => {
    if (pageSize === 0) return filtered;
    const start = (safePage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, pageSize, safePage]);

  const buildExportRows = () => {
    const headers = [
      '순위',
      '기관명',
      '지역',
      '기관유형',
      '대상직렬',
      '정규직 평균연봉(만원)',
      '신입 초임(만원)',
      '전산직 별도 초임(만원)',
      '평균 근속연수(년)',
      '직원수',
      '2022-2026 채용연도수',
      '필수자격증',
      '어학조건',
      '검증상태',
    ];
    const rows = filtered.map((v, i) => [
      i + 1,
      v.institution.name,
      v.hqLocation.region,
      v.institution.type,
      v.jobFamilies.join(' / '),
      v.latestSalary.avgSalary,
      v.latestSalary.startingSalary,
      v.latestSalary.itTrackStartingSalary ?? '미공개',
      v.latestStats.avgTenureYears ?? '미확인',
      v.latestStats.totalEmployees ?? '미확인',
      v.hiringFrequencyYears,
      v.requiredCertificatesUnion.length > 0 ? v.requiredCertificatesUnion.join(', ') : '없음/미확인',
      v.languageSummary,
      v.institution.verificationStatus,
    ]);
    return { headers, rows };
  };

  const handleExportCsv = () => {
    const { headers, rows } = buildExportRows();
    downloadCsv(`public_inside_${dataset.mode.toLowerCase()}_${dataset.lastUpdated}.csv`, headers, rows);
  };

  const handleExportExcel = () => {
    const { headers, rows } = buildExportRows();
    downloadExcelXls(
      `public_inside_${dataset.mode.toLowerCase()}_${dataset.lastUpdated}.xls`,
      dataset.mode === 'LIVE' ? '공기업인사이드_실데이터' : '공기업인사이드_데모',
      headers,
      rows
    );
  };

  const renderFilters = () => (
    <div className="space-y-4 text-xs">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">상세 필터</span>
        <button
          type="button"
          onClick={resetFilters}
          className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
        >
          <RotateCcw className="h-3 w-3" />
          <span>초기화</span>
        </button>
      </div>

      <label className="block space-y-1.5">
        <span className="font-medium text-slate-700 dark:text-slate-300">지역 (본사 기준)</span>
        <select
          value={regionFilter}
          onChange={(e) => setRegionFilter(e.target.value)}
          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        >
          <option value="전체">전체 지역</option>
          {regions.map((r) => (
            <option key={r} value={r}>{r}</option>
          ))}
        </select>
      </label>

      <label className="block space-y-1.5">
        <span className="font-medium text-slate-700 dark:text-slate-300">기관 유형</span>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        >
          <option value="전체">전체 유형</option>
          {instTypes.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      </label>

      <label className="block space-y-1.5">
        <span className="font-medium text-slate-700 dark:text-slate-300">직렬</span>
        <select
          value={jobFamilyFilter}
          onChange={(e) => setJobFamilyFilter(e.target.value)}
          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        >
          <option value="전체">전체 직렬</option>
          {jobFamilies.map((jf) => (
            <option key={jf} value={jf}>{jf}</option>
          ))}
        </select>
      </label>

      <label className="block space-y-1.5">
        <span className="font-medium text-slate-700 dark:text-slate-300">지원 학력</span>
        <select
          value={eduFilter}
          onChange={(e) => setEduFilter(e.target.value)}
          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        >
          <option value="전체">전체 (학사·무관)</option>
          <option value="학력무관">학력무관만</option>
          <option value="학사">학사 이상 포함</option>
        </select>
      </label>

      <label className="block space-y-1.5">
        <span className="font-medium text-slate-700 dark:text-slate-300">고용 형태</span>
        <select
          value={employmentFilter}
          onChange={(e) => setEmploymentFilter(e.target.value)}
          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        >
          <option value="전체">전체</option>
          <option value="정규직">정규직</option>
          <option value="계약직">계약직</option>
        </select>
      </label>

      <label className="block space-y-1.5">
        <span className="flex justify-between font-medium text-slate-700 dark:text-slate-300">
          <span>신입 초임 최소</span>
          <span className="font-mono tabular-nums text-blue-700 dark:text-blue-400">
            {minStartSalary === 0 ? '제한없음' : `${minStartSalary.toLocaleString()}만원`}
          </span>
        </span>
        <input
          type="range"
          min={0}
          max={5200}
          step={200}
          value={minStartSalary}
          onChange={(e) => setMinStartSalary(Number(e.target.value))}
          className="w-full accent-blue-600"
        />
      </label>

      <label className="block space-y-1.5">
        <span className="flex justify-between font-medium text-slate-700 dark:text-slate-300">
          <span>평균연봉 최소</span>
          <span className="font-mono tabular-nums text-blue-700 dark:text-blue-400">
            {minAvgSalary === 0 ? '제한없음' : `${minAvgSalary.toLocaleString()}만원`}
          </span>
        </span>
        <input
          type="range"
          min={0}
          max={9500}
          step={500}
          value={minAvgSalary}
          onChange={(e) => setMinAvgSalary(Number(e.target.value))}
          className="w-full accent-blue-600"
        />
      </label>

      <label className="block space-y-1.5">
        <span className="flex justify-between font-medium text-slate-700 dark:text-slate-300">
          <span>평균 근속연수</span>
          <span className="font-mono tabular-nums text-blue-700 dark:text-blue-400">
            {minTenure === 0 ? '제한없음' : `${minTenure}년 이상`}
          </span>
        </span>
        <input
          type="range"
          min={0}
          max={15}
          step={1}
          value={minTenure}
          onChange={(e) => setMinTenure(Number(e.target.value))}
          className="w-full accent-blue-600"
        />
      </label>

      <label className="block space-y-1.5">
        <span className="font-medium text-slate-700 dark:text-slate-300">필수 자격증</span>
        <select
          value={certFilter}
          onChange={(e) => setCertFilter(e.target.value)}
          className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        >
          <option value="전체">전체</option>
          <option value="무관">필수 자격증 없음</option>
          {allReqCerts.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
      </label>

      <div className="space-y-1.5">
        <span className="block font-medium text-slate-700 dark:text-slate-300">어학 조건</span>
        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
          {(['전체', '무관', '필요'] as const).map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setLangFilter(opt)}
              className={`py-1.5 rounded-md font-medium transition-colors ${
                langFilter === opt
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
              }`}
            >
              {opt}
            </button>
          ))}
        </div>
      </div>

      <label className="flex items-center gap-2 pt-1 cursor-pointer text-slate-700 dark:text-slate-300">
        <input
          type="checkbox"
          checked={entryHistoryOnly}
          onChange={(e) => setEntryHistoryOnly(e.target.checked)}
          className="h-4 w-4 rounded border-slate-300 accent-blue-600"
        />
        <span>신입 전산 채용 이력 있는 기관만</span>
      </label>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            기관 검색 및 연봉 랭킹
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {dataset.mode === 'LIVE' ? '2025 ALIO 결산 실데이터 기준' : '2025 결산 구조 가상(DEMO) 데이터 기준'} · 총{' '}
            <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
              {filtered.length}
            </span>
            개 기관 검색됨
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileFilterOpen(true)}
            className="lg:hidden inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-[#111A2E] dark:text-slate-200"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span>필터</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-[#111A2E] dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:bg-[#111A2E] dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Excel (.xls)</span>
          </button>
        </div>
      </div>

      {/* Main Grid: Filter Sidebar + Results */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Desktop Filter Sidebar */}
        <aside className="hidden lg:block lg:col-span-3 rounded-xl border border-slate-200 bg-white p-5 sticky top-20 dark:border-slate-800 dark:bg-[#111A2E]">
          {renderFilters()}
        </aside>

        {/* Mobile Filter Drawer */}
        {mobileFilterOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex justify-end">
            <div
              className="fixed inset-0 bg-slate-900/50"
              onClick={() => setMobileFilterOpen(false)}
            />
            <div className="relative z-10 w-80 max-w-[90vw] bg-white dark:bg-[#111A2E] h-full overflow-y-auto p-5">
              <div className="flex justify-end mb-2">
                <button
                  type="button"
                  onClick={() => setMobileFilterOpen(false)}
                  aria-label="필터 닫기"
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              {renderFilters()}
            </div>
          </div>
        )}

        {/* Results Pane */}
        <div className="lg:col-span-9 space-y-4 min-w-0">
          {/* Toolbar */}
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-[#111A2E]">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (query.trim()) onRecordSearch(query.trim());
              }}
              className="relative flex-1"
            >
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="기관명, 분야, 자격증 검색..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </form>

            <div className="flex items-center justify-between sm:justify-end gap-2">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                aria-label="정렬 기준"
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                <option value="avgSalary">평균연봉 높은순</option>
                <option value="startingSalary">신입 초임 높은순</option>
                <option value="tenure">근속연수 긴순</option>
                <option value="hiringFreq">채용 빈도 높은순</option>
              </select>

              <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setViewMode('table')}
                  aria-label="표 보기"
                  className={`p-1.5 rounded-md ${
                    viewMode === 'table'
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
                  }`}
                >
                  <LayoutList className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('card')}
                  aria-label="카드 보기"
                  className={`p-1.5 rounded-md ${
                    viewMode === 'card'
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
                  }`}
                >
                  <LayoutGrid className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              title="조건에 일치하는 기관이 없습니다"
              description="필터 조건을 완화하거나 검색어를 변경해 보세요. 조건에 맞는 기관이 없으면 임의로 채우지 않습니다."
              actionLabel="필터 초기화"
              onAction={resetFilters}
            />
          ) : viewMode === 'table' ? (
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-[#111A2E]">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900/40">
                      <th className="py-3 pl-4 pr-2 text-left font-medium w-10">비교</th>
                      <th className="py-3 px-2 text-left font-medium w-10">#</th>
                      <th className="py-3 px-3 text-left font-medium">기관 / 소재지 / 직렬</th>
                      <th className="py-3 px-3 text-right font-medium">평균연봉</th>
                      <th className="py-3 px-3 text-right font-medium">신입 초임</th>
                      <th className="py-3 px-3 text-right font-medium">근속연수</th>
                      <th className="py-3 px-3 text-right font-medium">채용빈도</th>
                      <th className="py-3 px-3 text-left font-medium hidden xl:table-cell">필수 자격 / 어학</th>
                      <th className="py-3 pl-2 pr-4 text-right font-medium w-12">관심</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {paginated.map((item, idx) => {
                      const rank = pageSize === 0 ? idx + 1 : (safePage - 1) * pageSize + idx + 1;
                      const isBookmarked = bookmarkedInstIds.has(item.institution.id);
                      const isCompared = compareIds.includes(item.institution.id);
                      return (
                        <tr
                          key={item.institution.id}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-3 pl-4 pr-2">
                            <input
                              type="checkbox"
                              checked={isCompared}
                              onChange={() => onToggleCompare(item.institution.id)}
                              disabled={!isCompared && compareIds.length >= 4}
                              aria-label={`${item.institution.name} 비교 선택`}
                              className="h-4 w-4 rounded border-slate-300 accent-blue-600 cursor-pointer disabled:opacity-40"
                            />
                          </td>
                          <td className="py-3 px-2 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                            {rank}
                          </td>
                          <td className="py-3 px-3">
                            <button
                              type="button"
                              onClick={() => onSelectInstitution(item.institution.id)}
                              className="flex items-center gap-3 text-left group min-w-0"
                            >
                              <InstitutionMark
                                shortCode={item.institution.shortCode}
                                accentColor={item.institution.accentColor}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <div className="font-medium text-slate-900 group-hover:text-blue-700 truncate dark:text-slate-100 dark:group-hover:text-blue-400">
                                  {item.institution.name}
                                </div>
                                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                  {item.hqLocation.region} · {item.institution.type} · {item.jobFamilies.join(', ')}
                                </div>
                              </div>
                            </button>
                          </td>
                          <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap text-slate-900 dark:text-slate-100">
                            {formatManwon(item.latestSalary.avgSalary)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                            <div className="text-blue-700 dark:text-blue-400 font-medium">
                              {formatManwon(item.latestSalary.startingSalary)}
                            </div>
                            {item.latestSalary.itTrackStartingSalary !== null && (
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                전산 {formatManwon(item.latestSalary.itTrackStartingSalary)}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap text-slate-700 dark:text-slate-300">
                            {formatTenure(item.latestStats.avgTenureYears)}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap text-slate-700 dark:text-slate-300">
                            {item.hiringFrequencyYears}/5년
                          </td>
                          <td className="py-3 px-3 hidden xl:table-cell text-xs text-slate-600 dark:text-slate-400">
                            <div className="truncate max-w-[200px]">
                              {item.requiredCertificatesUnion.length > 0
                                ? item.requiredCertificatesUnion.join(', ')
                                : '필수 자격 무관'}
                            </div>
                            <div className="text-slate-500 dark:text-slate-500 truncate max-w-[200px]">
                              {item.languageSummary}
                            </div>
                          </td>
                          <td className="py-3 pl-2 pr-4 text-right">
                            <button
                              type="button"
                              onClick={() => onToggleBookmark(item.institution.id)}
                              aria-label={isBookmarked ? '관심 해제' : '관심 등록'}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-blue-700 hover:bg-slate-100 dark:hover:text-blue-400 dark:hover:bg-slate-800"
                            >
                              {isBookmarked ? (
                                <BookmarkCheck className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                              ) : (
                                <Bookmark className="h-4 w-4" />
                              )}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {paginated.map((item, idx) => {
                const rank = pageSize === 0 ? idx + 1 : (safePage - 1) * pageSize + idx + 1;
                const isBookmarked = bookmarkedInstIds.has(item.institution.id);
                const isCompared = compareIds.includes(item.institution.id);
                return (
                  <article
                    key={item.institution.id}
                    className="rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4 dark:border-slate-800 dark:bg-[#111A2E]"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => onSelectInstitution(item.institution.id)}
                          className="flex items-center gap-3 text-left min-w-0 group"
                        >
                          <InstitutionMark
                            shortCode={item.institution.shortCode}
                            accentColor={item.institution.accentColor}
                          />
                          <div className="min-w-0">
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {rank}위 · {item.hqLocation.region} · {item.institution.type}
                            </div>
                            <h3 className="text-base font-semibold text-slate-900 group-hover:text-blue-700 truncate dark:text-white dark:group-hover:text-blue-400">
                              {item.institution.name}
                            </h3>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleBookmark(item.institution.id)}
                          aria-label={isBookmarked ? '관심 해제' : '관심 등록'}
                          className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                        >
                          {isBookmarked ? (
                            <BookmarkCheck className="h-4 w-4 text-blue-700 dark:text-blue-400" />
                          ) : (
                            <Bookmark className="h-4 w-4" />
                          )}
                        </button>
                      </div>

                      <div className="mt-4 grid grid-cols-3 gap-3 border-y border-slate-100 py-3 dark:border-slate-800">
                        <div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">평균연봉</div>
                          <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white">
                            {formatManwon(item.latestSalary.avgSalary)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">신입 초임</div>
                          <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-blue-700 dark:text-blue-400">
                            {formatManwon(item.latestSalary.startingSalary)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">근속 / 채용</div>
                          <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-white">
                            {formatTenure(item.latestStats.avgTenureYears)} · {item.hiringFrequencyYears}/5년
                          </div>
                        </div>
                      </div>

                      <div className="mt-3 space-y-1 text-xs text-slate-600 dark:text-slate-400">
                        <div>
                          <span className="font-medium text-slate-700 dark:text-slate-300">필수 자격: </span>
                          {item.requiredCertificatesUnion.length > 0
                            ? item.requiredCertificatesUnion.join(', ')
                            : '없음'}
                        </div>
                        <div>
                          <span className="font-medium text-slate-700 dark:text-slate-300">어학 기준: </span>
                          {item.languageSummary}
                        </div>
                        <div className="pt-1 flex items-center gap-2">
                          <VerificationText status={item.institution.verificationStatus} />
                          <span>·</span>
                          <span className="font-mono tabular-nums">{item.institution.baseDate}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 cursor-pointer dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={isCompared}
                          onChange={() => onToggleCompare(item.institution.id)}
                          disabled={!isCompared && compareIds.length >= 4}
                          className="h-4 w-4 rounded accent-blue-600"
                        />
                        <span>비교함 담기</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => onSelectInstitution(item.institution.id)}
                        className="text-xs font-semibold text-blue-700 hover:underline dark:text-blue-400"
                      >
                        상세 정보 보기
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Pagination Bar */}
          {filtered.length > 0 && (
            <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-[#111A2E]">
              <div className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
                <span>페이지당</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  <option value={10}>10개</option>
                  <option value={20}>20개</option>
                  <option value={0}>전체</option>
                </select>
                <span className="font-mono tabular-nums">
                  {safePage} / {totalPages} 페이지 (총 {filtered.length}건)
                </span>
              </div>
              {pageSize !== 0 && totalPages > 1 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="rounded border border-slate-200 px-2.5 py-1 font-medium text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300"
                  >
                    이전
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="rounded border border-slate-200 px-2.5 py-1 font-medium text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300"
                  >
                    다음
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
