import React, { useMemo, useState } from 'react';
import { ExternalLink, Bookmark, BookmarkCheck, Plus, RefreshCw, Calendar, List } from 'lucide-react';
import type { PublicInsideDataset, InstitutionSummaryView, PostingStatus, UserState } from '../../types/schema';
import { calcDday, getDistinctJobFamilies, getDistinctRegions } from '../../lib/analytics';
import { sanitizeExternalUrl } from '../../lib/csv';
import { fetchLiveSyncPosting, type LiveSyncResponse } from '../../lib/liveSync';
import { HiringCalendar } from '../HiringCalendar';
import { EmptyState, PostingStatusText } from '../ui/Primitives';

interface RadarViewProps {
  dataset: PublicInsideDataset;
  views: InstitutionSummaryView[];
  userState: UserState;
  bookmarkedInstIds: Set<string>;
  bookmarkedPostingIds: Set<string>;
  onToggleBookmarkPosting: (postingId: string) => void;
  onSelectInstitution: (id: string) => void;
  onAddApplication: (institutionId: string, postingId: string, title: string, deadline: string) => void;
  onApplyLiveSyncResult?: (
    institutionId: string,
    result: LiveSyncResponse
  ) => { addedCount: number; updatedCount: number; replacedPlaceholder: boolean };
  onNavigateMyPage?: () => void;
}

type StatusTab = 'OPEN' | PostingStatus;

export function RadarView({
  dataset,
  views,
  userState,
  bookmarkedInstIds,
  bookmarkedPostingIds,
  onToggleBookmarkPosting,
  onSelectInstitution,
  onAddApplication,
  onApplyLiveSyncResult,
  onNavigateMyPage,
}: RadarViewProps) {
  const regions = useMemo(() => getDistinctRegions(dataset), [dataset]);
  const jobFamilies = useMemo(() => getDistinctJobFamilies(dataset), [dataset]);
  const viewMap = useMemo(() => new Map(views.map((v) => [v.institution.id, v])), [views]);
  const positionsByPosting = useMemo(() => {
    const m = new Map<string, typeof dataset.positions>();
    dataset.positions.forEach((pos) => {
      const list = m.get(pos.postingId) ?? [];
      list.push(pos);
      m.set(pos.postingId, list);
    });
    return m;
  }, [dataset.positions]);

  const [statusTab, setStatusTab] = useState<StatusTab>('OPEN');
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [regionFilter, setRegionFilter] = useState('전체');
  const [jobFamilyFilter, setJobFamilyFilter] = useState('전체');
  const [hireTypeFilter, setHireTypeFilter] = useState('전체');
  const [employmentFilter, setEmploymentFilter] = useState('전체');
  const [bookmarkedOnly, setBookmarkedOnly] = useState(false);

  const [batchSyncing, setBatchSyncing] = useState(false);
  const [batchProgress, setBatchProgress] = useState('');
  const [batchSummary, setBatchSummary] = useState<{
    checked: number;
    added: number;
    updated: number;
    errors: string[];
    instNames: string[];
  } | null>(null);

  const handleBatchSync = async () => {
    if (dataset.mode !== 'LIVE' || !onApplyLiveSyncResult || batchSyncing) return;

    // Pick up to 5 institutions: prioritize bookmarked first, then region filter, then un-synced institutions
    const candidates = views
      .filter((v) => regionFilter === '전체' || v.hqLocation.region === regionFilter)
      .sort((a, b) => {
        const aBm = bookmarkedInstIds.has(a.institution.id) ? 1 : 0;
        const bBm = bookmarkedInstIds.has(b.institution.id) ? 1 : 0;
        if (aBm !== bBm) return bBm - aBm;
        const aSynced = a.postings.some((p) => p.origin === 'AI_EXTRACTED') ? 1 : 0;
        const bSynced = b.postings.some((p) => p.origin === 'AI_EXTRACTED') ? 1 : 0;
        return aSynced - bSynced;
      })
      .slice(0, 5);

    if (candidates.length === 0) return;

    setBatchSyncing(true);
    setBatchSummary(null);
    let added = 0;
    let updated = 0;
    const errors: string[] = [];
    const instNames: string[] = [];

    for (let i = 0; i < candidates.length; i++) {
      const target = candidates[i];
      instNames.push(target.institution.name);
      setBatchProgress(`${i + 1}/${candidates.length} · ${target.institution.name}`);
      try {
        const result = await fetchLiveSyncPosting({
          institutionName: target.institution.name,
          region: target.hqLocation.region,
          websiteUrl: target.institution.websiteUrl,
          recruitUrl: target.institution.recruitUrl,
          jobFamilies: target.jobFamilies,
        });
        const applied = onApplyLiveSyncResult(target.institution.id, result);
        added += applied.addedCount;
        updated += applied.updatedCount;
      } catch (err) {
        errors.push(`${target.institution.name}: ${err instanceof Error ? err.message : '실패'}`);
      }
    }

    setBatchSyncing(false);
    setBatchProgress('');
    setBatchSummary({
      checked: candidates.length,
      added,
      updated,
      errors,
      instNames,
    });
  };

  const counts = useMemo(
    () => ({
      OPEN: dataset.postings.filter((p) => p.status === 'ACTIVE' || p.status === 'CLOSING_SOON').length,
      ACTIVE: dataset.postings.filter((p) => p.status === 'ACTIVE').length,
      CLOSING_SOON: dataset.postings.filter((p) => p.status === 'CLOSING_SOON').length,
      UPCOMING: dataset.postings.filter((p) => p.status === 'UPCOMING').length,
      CLOSED: dataset.postings.filter((p) => p.status === 'CLOSED').length,
    }),
    [dataset.postings]
  );

  const filtered = useMemo(() => {
    return dataset.postings
      .filter((p) => {
        if (statusTab === 'OPEN') {
          if (p.status !== 'ACTIVE' && p.status !== 'CLOSING_SOON') return false;
        } else if (p.status !== statusTab) {
          return false;
        }
        const v = viewMap.get(p.institutionId);
        if (regionFilter !== '전체' && v?.hqLocation.region !== regionFilter) return false;
        if (jobFamilyFilter !== '전체') {
          const pPos = positionsByPosting.get(p.id) ?? [];
          if (!pPos.some((pos) => pos.jobFamily === jobFamilyFilter)) return false;
        }
        if (hireTypeFilter !== '전체' && p.hireType !== hireTypeFilter) return false;
        if (employmentFilter !== '전체' && p.employmentType !== employmentFilter) return false;
        if (bookmarkedOnly && !bookmarkedInstIds.has(p.institutionId)) return false;
        return true;
      })
      .sort((a, b) => {
        const aUndated = !a.closeDate || a.closeDate === '미정';
        const bUndated = !b.closeDate || b.closeDate === '미정';
        if (aUndated && !bUndated) return 1;
        if (!aUndated && bUndated) return -1;
        return statusTab === 'CLOSED'
          ? b.closeDate.localeCompare(a.closeDate)
          : a.closeDate.localeCompare(b.closeDate);
      });
  }, [
    dataset.postings,
    statusTab,
    viewMap,
    positionsByPosting,
    regionFilter,
    jobFamilyFilter,
    hireTypeFilter,
    employmentFilter,
    bookmarkedOnly,
    bookmarkedInstIds,
  ]);

  const tabs: Array<{ id: StatusTab; label: string; count: number }> = [
    { id: 'OPEN', label: '현재 지원 가능', count: counts.OPEN },
    { id: 'CLOSING_SOON', label: '마감 임박', count: counts.CLOSING_SOON },
    { id: 'UPCOMING', label: '예정 일정', count: counts.UPCOMING },
    { id: 'CLOSED', label: '과거 공고', count: counts.CLOSED },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            채용 레이더
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {dataset.mode === 'LIVE'
              ? 'LIVE 모드에서는 확인되지 않은 마감일을 임의로 생성하지 않고 "일정미정"으로 표시합니다. 최신 공고 원문 링크를 확인하세요.'
              : '현재 지원 가능한 공고와 과거 마감 공고를 명확하게 구분하여 제공합니다. (가상 DEMO 일정 포함)'}
          </p>
        </div>
        {onNavigateMyPage && (
          <button
            type="button"
            onClick={onNavigateMyPage}
            className="self-start sm:self-auto text-xs font-medium text-blue-700 hover:underline dark:text-blue-400 whitespace-nowrap"
          >
            알림·일정 설정 (마이페이지) →
          </button>
        )}
      </div>

      {/* Toolbar: Status Tabs + List/Calendar Toggle + Batch Live Sync */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80 overflow-x-auto w-fit max-w-full">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setStatusTab(tab.id);
                setViewMode('list');
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                viewMode === 'list' && statusTab === tab.id
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <span>{tab.label}</span>
              <span className="font-mono tabular-nums text-[11px] opacity-70">{tab.count}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                viewMode === 'list'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              <span>목록</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                viewMode === 'calendar'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <Calendar className="h-3.5 w-3.5" />
              <span>캘린더</span>
            </button>
          </div>

          {dataset.mode === 'LIVE' && onApplyLiveSyncResult && (
            <button
              type="button"
              onClick={handleBatchSync}
              disabled={batchSyncing}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F1D36] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1A2F54] disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${batchSyncing ? 'animate-spin' : ''}`} />
              <span>{batchSyncing ? batchProgress || '검색 중...' : '실시간 공고 동기화 (최대 5곳)'}</span>
            </button>
          )}
        </div>
      </div>

      {batchSummary && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-slate-700 space-y-1 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-slate-200">
          <div className="font-semibold text-blue-900 dark:text-blue-200">
            {batchSummary.checked}개 기관 실시간 검색 완료 — 신규 {batchSummary.added}건 · 갱신 {batchSummary.updated}건 반영 (AI 웹 검색 · 원문 확인 필요)
          </div>
          <div className="text-slate-600 dark:text-slate-300">
            확인 대상: {batchSummary.instNames.join(', ')}
          </div>
          {batchSummary.errors.length > 0 && (
            <div className="text-rose-700 dark:text-rose-300">
              오류 ({batchSummary.errors.length}건): {batchSummary.errors.join(' / ')}
            </div>
          )}
        </div>
      )}

      {viewMode === 'calendar' ? (
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111A2E]">
          <HiringCalendar
            dataset={dataset}
            userState={userState}
            onSelectInstitution={onSelectInstitution}
            defaultScope="ALL"
            onRequestSync={onApplyLiveSyncResult ? handleBatchSync : undefined}
            syncing={batchSyncing}
            syncLabel="관심·미연동 5곳 동기화"
          />
        </section>
      ) : (
        <>
          {statusTab === 'CLOSED' && (
            <div className="rounded-lg border border-slate-200 bg-slate-100/80 px-4 py-2.5 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-300">
              현재 탭은 과거 마감된 채용공고 이력입니다. 지원 가능한 공고는 &ldquo;현재 지원 가능&rdquo; 탭에서 확인해 주세요.
            </div>
          )}

      {/* Filter Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 items-center dark:border-slate-800 dark:bg-[#111A2E]">
        <select
          value={regionFilter}
          onChange={(e) => setRegionFilter(e.target.value)}
          aria-label="지역 필터"
          className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        >
          <option value="전체">전체 지역</option>
          {regions.map((r) => (
            <option key={r} value={r}>{r}</option>
          ))}
        </select>

        <select
          value={jobFamilyFilter}
          onChange={(e) => setJobFamilyFilter(e.target.value)}
          aria-label="직렬 필터"
          className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        >
          <option value="전체">전체 직렬</option>
          {jobFamilies.map((jf) => (
            <option key={jf} value={jf}>{jf}</option>
          ))}
        </select>

        <select
          value={hireTypeFilter}
          onChange={(e) => setHireTypeFilter(e.target.value)}
          aria-label="신입/경력 필터"
          className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        >
          <option value="전체">신입·경력 전체</option>
          <option value="신입">신입</option>
          <option value="경력">경력</option>
          <option value="신입·경력">신입·경력</option>
        </select>

        <select
          value={employmentFilter}
          onChange={(e) => setEmploymentFilter(e.target.value)}
          aria-label="고용형태 필터"
          className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        >
          <option value="전체">정규직·계약직 전체</option>
          <option value="정규직">정규직</option>
          <option value="계약직">계약직</option>
        </select>

        <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer dark:text-slate-300 col-span-2 sm:col-span-1">
          <input
            type="checkbox"
            checked={bookmarkedOnly}
            onChange={(e) => setBookmarkedOnly(e.target.checked)}
            className="h-4 w-4 rounded accent-blue-600"
          />
          <span className="whitespace-nowrap">관심 기관만 보기</span>
        </label>
      </div>

      {/* Results */}
      {filtered.length === 0 ? (
        <EmptyState
          title="조건에 해당하는 공고가 없습니다"
          description="다른 탭을 선택하거나 지역·직렬·관심 기관 필터를 해제해 보세요."
          actionLabel="필터 초기화"
          onAction={() => {
            setRegionFilter('전체');
            setJobFamilyFilter('전체');
            setHireTypeFilter('전체');
            setEmploymentFilter('전체');
            setBookmarkedOnly(false);
          }}
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((post) => {
            const instView = viewMap.get(post.institutionId);
            const posList = positionsByPosting.get(post.id) ?? [];
            const totalHeadcount = posList.reduce((sum, pos) => sum + pos.headcount, 0);
            const dday = calcDday(post.closeDate);
            const isBookmarked = bookmarkedPostingIds.has(post.id);
            const safeApply = sanitizeExternalUrl(post.applyUrl);
            const isClosed = post.status === 'CLOSED';

            return (
              <article
                key={post.id}
                className={`rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111A2E] ${
                  isClosed ? 'opacity-80' : ''
                }`}
              >
                <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <PostingStatusText status={post.status} />
                      <span>·</span>
                      <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-300">
                        {dday.label}
                      </span>
                      <span>·</span>
                      <span>{instView?.hqLocation.region}</span>
                      <span>·</span>
                      <span>{post.hireType}</span>
                      <span>·</span>
                      <span>{post.employmentType}</span>
                      {post.origin === 'AI_EXTRACTED' && (
                        <>
                          <span>·</span>
                          <span className="text-blue-700 dark:text-blue-400 font-medium">
                            AI 웹 검색 · 원문 확인 필요
                          </span>
                        </>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectInstitution(post.institutionId)}
                      className="text-left group"
                    >
                      <div className="text-xs font-medium text-slate-500 group-hover:text-blue-700 dark:text-slate-400 dark:group-hover:text-blue-400">
                        {instView?.institution.name}
                      </div>
                      <h3 className="mt-0.5 text-base font-semibold text-slate-900 group-hover:text-blue-700 dark:text-white dark:group-hover:text-blue-400">
                        {post.title}
                      </h3>
                    </button>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                      <span>모집 직렬: {posList.map((p) => (p.headcount > 0 ? `${p.jobFamily}(${p.headcount}명)` : p.jobFamily)).join(', ')}</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">총 {totalHeadcount > 0 ? `${totalHeadcount}명` : '미확인'}</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">
                        {post.openDate} ~ {post.closeDate}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <button
                      type="button"
                      onClick={() => onToggleBookmarkPosting(post.id)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                        isBookmarked
                          ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      {isBookmarked ? <BookmarkCheck className="h-3.5 w-3.5" /> : <Bookmark className="h-3.5 w-3.5" />}
                      <span>{isBookmarked ? '관심 공고' : '관심'}</span>
                    </button>

                    {!isClosed && (
                      <button
                        type="button"
                        onClick={() => onAddApplication(post.institutionId, post.id, post.title, post.closeDate)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>지원현황 추가</span>
                      </button>
                    )}

                    {safeApply && !isClosed && (
                      <a
                        href={safeApply}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-[#0F1D36] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1A2F54] dark:bg-blue-600 dark:hover:bg-blue-500 whitespace-nowrap"
                      >
                        <span>기관 채용 바로가기</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
        </>
      )}
    </div>
  );
}
