import React, { useMemo, useState } from 'react';
import { Search, ArrowRight, Bookmark, BookmarkCheck, Calendar } from 'lucide-react';
import type {
  PublicInsideDataset,
  InstitutionSummaryView,
  MatchEvaluation,
  UserState,
} from '../../types/schema';
import {
  formatManwon,
  formatTenure,
  calcDday,
  getDistinctRegions,
} from '../../lib/analytics';
import {
  DemoDataNotice,
  InstitutionMark,
  KpiMetric,
  MatchStatusText,
  PostingStatusText,
  SectionHeader,
} from '../ui/Primitives';
import type { NavRoute } from '../layout/AppShell';

interface DashboardViewProps {
  dataset: PublicInsideDataset;
  views: InstitutionSummaryView[];
  userState: UserState;
  matchResults: MatchEvaluation[];
  globalSearch: string;
  dataMode: 'LIVE' | 'DEMO';
  onSwitchMode: (mode: 'LIVE' | 'DEMO') => void;
  onGlobalSearchChange: (q: string) => void;
  onGlobalSearchSubmit: () => void;
  onSelectInstitution: (id: string) => void;
  onToggleBookmarkInst: (id: string) => void;
  onNavigate: (route: NavRoute) => void;
}

export function DashboardView({
  dataset,
  views,
  userState,
  matchResults,
  globalSearch,
  dataMode,
  onSwitchMode,
  onGlobalSearchChange,
  onGlobalSearchSubmit,
  onSelectInstitution,
  onToggleBookmarkInst,
  onNavigate,
}: DashboardViewProps) {
  const regions = useMemo(() => getDistinctRegions(dataset), [dataset]);
  const [selectedRegion, setSelectedRegion] = useState<string>(regions[0] ?? '전체');

  const activePostings = useMemo(
    () =>
      dataset.postings
        .filter((p) => p.status === 'ACTIVE' || p.status === 'CLOSING_SOON')
        .sort((a, b) => a.closeDate.localeCompare(b.closeDate)),
    [dataset.postings]
  );

  const upcomingDeadlines = useMemo(
    () => activePostings.slice(0, 6),
    [activePostings]
  );

  const regionalTop10 = useMemo(() => {
    const filtered =
      selectedRegion === '전체'
        ? views
        : views.filter((v) => v.hqLocation.region === selectedRegion);
    return filtered
      .slice()
      .sort((a, b) => b.latestSalary.avgSalary - a.latestSalary.avgSalary)
      .slice(0, 10);
  }, [views, selectedRegion]);

  const startingTop10 = useMemo(
    () =>
      views
        .slice()
        .sort((a, b) => b.latestSalary.startingSalary - a.latestSalary.startingSalary)
        .slice(0, 10),
    [views]
  );

  const avgStarting = useMemo(() => {
    if (views.length === 0) return 0;
    return Math.round(
      views.reduce((sum, v) => sum + v.latestSalary.startingSalary, 0) / views.length
    );
  }, [views]);

  const avgTotal = useMemo(() => {
    if (views.length === 0) return 0;
    return Math.round(
      views.reduce((sum, v) => sum + v.latestSalary.avgSalary, 0) / views.length
    );
  }, [views]);

  const eligibleMatches = useMemo(
    () =>
      matchResults
        .filter((m) => m.status === '지원 조건 충족' && m.posting.employmentType === '정규직')
        .slice(0, 4),
    [matchResults]
  );

  const bookmarkedInstIds = useMemo(
    () =>
      new Set(
        userState.bookmarks
          .filter((b) => b.targetType === 'institution')
          .map((b) => b.targetId)
      ),
    [userState.bookmarks]
  );

  const bookmarkedViews = useMemo(
    () => views.filter((v) => bookmarkedInstIds.has(v.institution.id)),
    [views, bookmarkedInstIds]
  );

  const instMap = useMemo(
    () => new Map(views.map((v) => [v.institution.id, v])),
    [views]
  );

  return (
    <div className="space-y-8">
      {/* Workspace Notice */}
      <DemoDataNotice
        mode={dataMode}
        lastUpdated={dataset.lastUpdated}
        onSwitchMode={onSwitchMode}
        onOpenAdmin={() => onNavigate('admin')}
      />

      {/* Hero Search Anchor */}
      <section className="rounded-xl border border-slate-200 bg-[#0F1D36] px-6 py-8 text-white sm:px-8 dark:border-slate-800 dark:bg-[#111A2E]">
        <div className="max-w-3xl">
          <p className="text-xs font-medium text-blue-300">
            공공기관 전산·IT 취업 데이터 플랫폼 · {regions.join(' · ')}
          </p>
          <h1 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-balance">
            데이터로 찾는 나의 공공기관
          </h1>
          <p className="mt-2 text-sm text-slate-300 leading-relaxed">
            2025 결산 기준 연봉 랭킹, 2022–2026년 채용 패턴, 자격증 효율 분석과
            데이터베이스 기반 AI 분석으로 나에게 맞는 공공기관을 찾아보세요.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onGlobalSearchSubmit();
            }}
            className="mt-6 flex flex-col sm:flex-row gap-2.5"
          >
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => onGlobalSearchChange(e.target.value)}
                placeholder="기관명, 지역(대전·세종·경기·원주), 직렬(전산·정보보안), 자격증 검색"
                className="w-full rounded-lg bg-white pl-10 pr-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-400"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-500 whitespace-nowrap shrink-0"
            >
              기관 검색
            </button>
          </form>
        </div>
      </section>

      {/* KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiMetric
          label={`분석 대상 기관 (${dataMode})`}
          value={`${views.length}개`}
          subtext={`검증 ${dataset.institutions.filter((i) => i.verificationStatus === 'VERIFIED').length} · 미검증 ${dataset.institutions.filter((i) => i.verificationStatus === 'UNVERIFIED').length} · 데모 ${dataset.institutions.filter((i) => i.verificationStatus === 'DEMO').length}`}
        />
        <KpiMetric
          label={dataMode === 'LIVE' ? '등록 채용 프로파일' : '진행·마감임박 공고'}
          value={`${activePostings.length}건`}
          subtext={`전체 이력 ${dataset.postings.length}건 (2022–2026)`}
          accent="emerald"
        />
        <KpiMetric
          label="평균 신입 초임"
          value={formatManwon(avgStarting)}
          subtext={`정규직 평균연봉 ${formatManwon(avgTotal)}`}
          accent="blue"
        />
        <KpiMetric
          label="지원 조건 충족 공고"
          value={`${eligibleMatches.length > 0 ? matchResults.filter((m) => m.status === '지원 조건 충족').length : 0}건`}
          subtext="내 스펙 기준 (합격 확률 아님)"
        />
      </section>

      {/* Regional Salary Top 10 + Deadlines */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        <section className="xl:col-span-2 rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111A2E] overflow-hidden">
          <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                지역별 평균연봉 TOP 10
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                조건 충족 기관이 10개 미만이면 억지로 채우지 않고 실제 등록 기관만 표시합니다.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 overflow-x-auto">
              {regions.map((reg) => (
                <button
                  key={reg}
                  type="button"
                  onClick={() => setSelectedRegion(reg)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    selectedRegion === reg
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {reg}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setSelectedRegion('전체')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  selectedRegion === '전체'
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                }`}
              >
                전체
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-xs text-slate-500 dark:border-slate-800/80 dark:text-slate-400">
                  <th className="py-2.5 pl-5 pr-2 text-left font-medium w-12">순위</th>
                  <th className="py-2.5 px-3 text-left font-medium">기관명 / 유형</th>
                  <th className="py-2.5 px-3 text-right font-medium">평균연봉</th>
                  <th className="py-2.5 px-3 text-right font-medium">신입 초임</th>
                  <th className="py-2.5 px-3 text-right font-medium hidden sm:table-cell">근속</th>
                  <th className="py-2.5 pl-2 pr-5 text-right font-medium w-12">관심</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {regionalTop10.map((item, idx) => {
                  const isBookmarked = bookmarkedInstIds.has(item.institution.id);
                  return (
                    <tr
                      key={item.institution.id}
                      className="hover:bg-slate-50 transition-colors dark:hover:bg-slate-800/40"
                    >
                      <td className="py-3 pl-5 pr-2 font-mono text-xs font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                        {String(idx + 1).padStart(2, '0')}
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
                              {item.hqLocation.region} · {item.institution.type} · {item.jobFamilies.slice(0, 2).join(', ')}
                            </div>
                          </div>
                        </button>
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {formatManwon(item.latestSalary.avgSalary)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-blue-700 dark:text-blue-400 whitespace-nowrap">
                        {formatManwon(item.latestSalary.startingSalary)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-600 hidden sm:table-cell dark:text-slate-300 whitespace-nowrap">
                        {formatTenure(item.latestStats.avgTenureYears)}
                      </td>
                      <td className="py-3 pl-2 pr-5 text-right">
                        <button
                          type="button"
                          onClick={() => onToggleBookmarkInst(item.institution.id)}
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
          <div className="px-5 py-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 dark:border-slate-800/80 dark:text-slate-400">
            <span>
              {selectedRegion} 권역 표시 {regionalTop10.length}개 기관 · {dataMode === 'LIVE' ? '2025 ALIO 결산 실데이터' : '2025 결산 구조 DEMO'}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('institutions')}
              className="inline-flex items-center gap-1 font-medium text-blue-700 hover:underline dark:text-blue-400"
            >
              <span>전체 랭킹 보기</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </section>

        {/* Upcoming Deadlines */}
        <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111A2E] overflow-hidden">
          <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Calendar className="h-4 w-4 text-slate-500" />
              <span>채용 마감 일정</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('radar')}
              className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-400 whitespace-nowrap"
            >
              채용 레이더
            </button>
          </div>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {upcomingDeadlines.map((post) => {
              const instView = instMap.get(post.institutionId);
              const dday = calcDday(post.closeDate);
              return (
                <li key={post.id} className="px-5 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                  <button
                    type="button"
                    onClick={() => onSelectInstitution(post.institutionId)}
                    className="w-full text-left"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                        {instView?.institution.name ?? '기관'} · {instView?.hqLocation.region}
                      </span>
                      <span
                        className={`font-mono text-xs font-semibold tabular-nums shrink-0 ${
                          dday.diffDays <= 8
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {dday.label}
                      </span>
                    </div>
                    <div className="mt-1 text-sm font-medium text-slate-900 line-clamp-1 dark:text-slate-100">
                      {post.title}
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <PostingStatusText status={post.status} />
                      <span>·</span>
                      <span className="font-mono tabular-nums">~ {post.closeDate}</span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {/* Starting Salary TOP 10 + Personalized Recommended Institutions */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111A2E] overflow-hidden">
          <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                신입 초임 TOP 10
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                기관 전체 신입 초임 기준 (전산직 별도 급여는 상세 페이지 확인)
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('institutions')}
              className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-400 whitespace-nowrap"
            >
              상세 비교
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {startingTop10.map((item, idx) => (
              <button
                key={item.institution.id}
                type="button"
                onClick={() => onSelectInstitution(item.institution.id)}
                className="w-full px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 text-left transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-5 font-mono text-xs font-semibold tabular-nums text-slate-400">
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate dark:text-slate-100">
                      {item.institution.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {item.hqLocation.region} · {item.institution.type}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono text-sm font-semibold tabular-nums text-blue-700 dark:text-blue-400">
                    {formatManwon(item.latestSalary.startingSalary)}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    전산직: {formatManwon(item.latestSalary.itTrackStartingSalary)}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* Personal Match + Bookmarks */}
        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111A2E] p-5">
            <SectionHeader
              title="내 스펙 기반 맞춤 추천 기관"
              description={`${userState.profile.education} · 자격증 ${userState.qualifications.certificateNames.length}개 · 희망 지역(${userState.profile.preferredRegions.join(', ') || '전체'}) 기준`}
              action={
                <button
                  type="button"
                  onClick={() => onNavigate('matching')}
                  className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-400 whitespace-nowrap"
                >
                  스펙 수정
                </button>
              }
            />
            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800/70">
              {eligibleMatches.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                  현재 조건을 충족하는 진행 중 공고가 없습니다. 개인 스펙 매칭에서 부족한 조건을 확인해 보세요.
                </p>
              ) : (
                eligibleMatches.map((m) => (
                  <button
                    key={m.posting.id}
                    type="button"
                    onClick={() => onSelectInstitution(m.institution.id)}
                    className="w-full py-3 flex items-start justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-slate-800/30 rounded-lg px-2 -mx-2 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900 truncate dark:text-slate-100">
                          {m.institution.name}
                        </span>
                        <span className="text-xs text-slate-500 dark:text-slate-400">{m.region}</span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600 line-clamp-1 dark:text-slate-400">
                        {m.explanation}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <MatchStatusText status={m.status} />
                      <div className="text-[11px] text-slate-500 font-mono tabular-nums mt-0.5">
                        우대 {m.preferredMatches.length}건 일치
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#111A2E] p-5">
            <SectionHeader
              title="관심 기관"
              description={`저장된 관심 기관 ${bookmarkedViews.length}개`}
              action={
                <button
                  type="button"
                  onClick={() => onNavigate('mypage')}
                  className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-400 whitespace-nowrap"
                >
                  마이페이지
                </button>
              }
            />
            <div className="mt-4 space-y-2">
              {bookmarkedViews.length === 0 ? (
                <p className="py-4 text-center text-sm text-slate-500 dark:text-slate-400">
                  아직 저장된 관심 기관이 없습니다.
                </p>
              ) : (
                bookmarkedViews.slice(0, 4).map((v) => (
                  <button
                    key={v.institution.id}
                    type="button"
                    onClick={() => onSelectInstitution(v.institution.id)}
                    className="w-full flex items-center justify-between gap-3 rounded-lg border border-slate-100 px-3.5 py-2.5 text-left hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <InstitutionMark
                        shortCode={v.institution.shortCode}
                        accentColor={v.institution.accentColor}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 truncate dark:text-slate-100">
                          {v.institution.name}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {v.hqLocation.region} · {v.institution.type}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0 font-mono text-xs tabular-nums">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {formatManwon(v.latestSalary.avgSalary)}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400">
                        초임 {formatManwon(v.latestSalary.startingSalary)}
                      </div>
                    </div>
                  </button>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
