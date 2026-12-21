import React, { useMemo, useState } from 'react';
import { Trash2, Plus, CheckSquare, Square, Download, Upload, Bell } from 'lucide-react';
import type {
  PublicInsideDataset,
  InstitutionSummaryView,
  UserState,
  ApplicationStatus,
  ChecklistItem,
  CertGoal,
  NotificationSettings,
} from '../../types/schema';
import { calcDday, formatManwon } from '../../lib/analytics';
import { downloadJsonFile } from '../../lib/excel';
import { DEFAULT_NOTIFICATIONS } from '../../data/adapter';
import { fetchLiveSyncPosting, type LiveSyncResponse } from '../../lib/liveSync';
import { HiringCalendar } from '../HiringCalendar';
import { InstitutionMark, PostingStatusText } from '../ui/Primitives';
import type { NavRoute } from '../layout/AppShell';

interface MyPageViewProps {
  dataset: PublicInsideDataset;
  views: InstitutionSummaryView[];
  userState: UserState;
  onSelectInstitution: (id: string) => void;
  onNavigate: (route: NavRoute) => void;
  onToggleBookmarkInst: (id: string) => void;
  onToggleBookmarkPosting: (id: string) => void;
  onUpdateUserState: (updater: (prev: UserState) => UserState) => void;
  onApplyLiveSyncResult?: (
    institutionId: string,
    result: LiveSyncResponse
  ) => { addedCount: number; updatedCount: number; replacedPlaceholder: boolean };
  onClearAllUserData: () => void;
}

const APP_STATUSES: ApplicationStatus[] = [
  '관심',
  '지원예정',
  '서류접수',
  '필기전형',
  '면접전형',
  '최종합격',
  '불합격',
];

export function MyPageView({
  dataset,
  views,
  userState,
  onSelectInstitution,
  onNavigate,
  onToggleBookmarkInst,
  onToggleBookmarkPosting,
  onUpdateUserState,
  onApplyLiveSyncResult,
  onClearAllUserData,
}: MyPageViewProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [importNotice, setImportNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [syncingBookmarks, setSyncingBookmarks] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  const [newCheckTitle, setNewCheckTitle] = useState('');
  const [newCheckCat, setNewCheckCat] = useState<ChecklistItem['category']>('NCS·전공');

  const [newGoalCert, setNewGoalCert] = useState('SQLD');
  const [newGoalDate, setNewGoalDate] = useState('2027-04-30');
  const [newGoalMemo, setNewGoalMemo] = useState('');

  const [newAppInstId, setNewAppInstId] = useState(views[0]?.institution.id ?? '');
  const [newAppTitle, setNewAppTitle] = useState('');
  const [newAppDeadline, setNewAppDeadline] = useState('2027-01-10');

  const viewMap = useMemo(() => new Map(views.map((v) => [v.institution.id, v])), [views]);
  const postingMap = useMemo(() => new Map(dataset.postings.map((p) => [p.id, p])), [dataset.postings]);

  const bookmarkedInsts = userState.bookmarks
    .filter((b) => b.targetType === 'institution')
    .map((b) => viewMap.get(b.targetId))
    .filter((v): v is InstitutionSummaryView => Boolean(v));

  const bookmarkedPostings = userState.bookmarks
    .filter((b) => b.targetType === 'posting')
    .map((b) => postingMap.get(b.targetId))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));

  const handleSyncBookmarked = async () => {
    if (dataset.mode !== 'LIVE' || !onApplyLiveSyncResult || syncingBookmarks) return;
    const targets = (bookmarkedInsts.length > 0 ? bookmarkedInsts : views).slice(0, 5);
    if (targets.length === 0) return;
    setSyncingBookmarks(true);
    setSyncMessage(null);
    let added = 0;
    let updated = 0;
    for (const v of targets) {
      try {
        const res = await fetchLiveSyncPosting({
          institutionName: v.institution.name,
          region: v.hqLocation.region,
          websiteUrl: v.institution.websiteUrl,
          recruitUrl: v.institution.recruitUrl,
          jobFamilies: v.jobFamilies,
        });
        const applied = onApplyLiveSyncResult(v.institution.id, res);
        added += applied.addedCount;
        updated += applied.updatedCount;
      } catch {
        // continue remaining institutions
      }
    }
    setSyncingBookmarks(false);
    setSyncMessage(`${targets.length}곳 확인 완료 — 신규 ${added}건 · 갱신 ${updated}건 반영 (AI 웹 검색 · 원문 확인 필요)`);
  };

  const addChecklist = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCheckTitle.trim()) return;
    onUpdateUserState((prev) => ({
      ...prev,
      checklist: [
        {
          id: `chk-${Date.now()}`,
          title: newCheckTitle.trim(),
          category: newCheckCat,
          done: false,
        },
        ...prev.checklist,
      ],
    }));
    setNewCheckTitle('');
  };

  const addCertGoal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGoalCert.trim()) return;
    onUpdateUserState((prev) => ({
      ...prev,
      certGoals: [
        ...prev.certGoals,
        {
          id: `cg-${Date.now()}`,
          certificateName: newGoalCert.trim(),
          targetDate: newGoalDate,
          status: '계획중',
          memo: newGoalMemo.trim(),
        },
      ],
    }));
    setNewGoalMemo('');
  };

  const addApplication = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAppInstId || !newAppTitle.trim()) return;
    onUpdateUserState((prev) => ({
      ...prev,
      applications: [
        {
          id: `app-${Date.now()}`,
          userId: prev.profile.id,
          institutionId: newAppInstId,
          title: newAppTitle.trim(),
          status: '지원예정',
          appliedDate: new Date().toISOString().slice(0, 10),
          deadlineDate: newAppDeadline,
          memo: '',
        },
        ...prev.applications,
      ],
    }));
    setNewAppTitle('');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          마이페이지
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          모든 개인 정보, 관심 목록, 지원 현황, 체크리스트는 현재 브라우저 로컬 저장소에 보관됩니다.
        </p>
      </div>

      {/* Top Row: Spec Summary + Bookmarks */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-[#111A2E]">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">내 스펙 요약</h2>
            <button
              type="button"
              onClick={() => onNavigate('matching')}
              className="text-xs font-medium text-blue-700 hover:underline dark:text-blue-400"
            >
              수정하기
            </button>
          </div>
          <dl className="space-y-2 text-xs">
            <div className="flex justify-between">
              <dt className="text-slate-500">학력 / 전공</dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100">
                {userState.profile.education} · {userState.profile.major}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">보유 자격증</dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100 text-right max-w-[180px]">
                {userState.qualifications.certificateNames.join(', ') || '없음'}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">어학 성적</dt>
              <dd className="font-mono font-medium text-slate-900 dark:text-slate-100">
                {userState.qualifications.languages.map((l) => `${l.examType} ${l.scoreLabel}`).join(', ') || '없음'}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">희망 지역</dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100">
                {userState.profile.preferredRegions.join(', ') || '전체'}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">희망 초임</dt>
              <dd className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                {formatManwon(userState.profile.desiredMinSalary)} 이상
              </dd>
            </div>
          </dl>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-[#111A2E]">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            관심 기관 ({bookmarkedInsts.length})
          </h2>
          {bookmarkedInsts.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">저장된 관심 기관이 없습니다.</p>
          ) : (
            <ul className="space-y-2 max-h-52 overflow-y-auto pr-1">
              {bookmarkedInsts.map((v) => (
                <li key={v.institution.id} className="flex items-center justify-between gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => onSelectInstitution(v.institution.id)}
                    className="flex items-center gap-2 min-w-0 text-left hover:text-blue-700"
                  >
                    <InstitutionMark shortCode={v.institution.shortCode} accentColor={v.institution.accentColor} size="sm" />
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 truncate dark:text-slate-100">{v.institution.name}</div>
                      <div className="text-slate-500 font-mono tabular-nums">{v.hqLocation.region} · {formatManwon(v.latestSalary.avgSalary)}</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleBookmarkInst(v.institution.id)}
                    aria-label="관심 기관 삭제"
                    className="p-1 text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-[#111A2E]">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            관심 채용공고 ({bookmarkedPostings.length})
          </h2>
          {bookmarkedPostings.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">채용 레이더에서 공고를 저장해 보세요.</p>
          ) : (
            <ul className="space-y-2.5 max-h-52 overflow-y-auto pr-1">
              {bookmarkedPostings.map((p) => {
                const dday = calcDday(p.closeDate);
                return (
                  <li key={p.id} className="flex items-start justify-between gap-2 text-xs border-b border-slate-100 pb-2 last:border-0 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => onSelectInstitution(p.institutionId)}
                      className="text-left min-w-0"
                    >
                      <div className="font-medium text-slate-900 line-clamp-1 hover:text-blue-700 dark:text-slate-100">
                        {p.title}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5 text-slate-500">
                        <PostingStatusText status={p.status} />
                        <span className="font-mono">{dday.label}</span>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleBookmarkPosting(p.id)}
                      aria-label="관심 공고 삭제"
                      className="p-1 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Application Tracker */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-[#111A2E]">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 space-y-3">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            지원 현황 관리 ({userState.applications.length}건)
          </h2>
          <form onSubmit={addApplication} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
            <select
              value={newAppInstId}
              onChange={(e) => setNewAppInstId(e.target.value)}
              className="sm:col-span-3 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            >
              {views.map((v) => (
                <option key={v.institution.id} value={v.institution.id}>{v.institution.name}</option>
              ))}
            </select>
            <input
              type="text"
              value={newAppTitle}
              onChange={(e) => setNewAppTitle(e.target.value)}
              placeholder="전형명 / 직무 입력 (예: 2027 상반기 전산 신입)"
              className="sm:col-span-5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
            <input
              type="date"
              value={newAppDeadline}
              onChange={(e) => setNewAppDeadline(e.target.value)}
              className="sm:col-span-2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-xs font-mono dark:border-slate-700 dark:bg-slate-900"
            />
            <button
              type="submit"
              className="sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-lg bg-[#0F1D36] px-3 py-2 text-xs font-medium text-white dark:bg-blue-600"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>추가</span>
            </button>
          </form>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-100 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2.5 pl-5 pr-2 text-left font-medium">기관</th>
                <th className="py-2.5 px-2 text-left font-medium">공고 / 전형</th>
                <th className="py-2.5 px-2 text-left font-medium">진행 상태</th>
                <th className="py-2.5 px-2 text-right font-medium">마감일</th>
                <th className="py-2.5 px-2 text-left font-medium">메모</th>
                <th className="py-2.5 pl-2 pr-5 text-right font-medium w-10">삭제</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {userState.applications.map((app) => (
                <tr key={app.id}>
                  <td className="py-2.5 pl-5 pr-2 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {viewMap.get(app.institutionId)?.institution.name ?? '기관'}
                  </td>
                  <td className="py-2.5 px-2 text-slate-700 dark:text-slate-300">{app.title}</td>
                  <td className="py-2.5 px-2">
                    <select
                      value={app.status}
                      onChange={(e) =>
                        onUpdateUserState((prev) => ({
                          ...prev,
                          applications: prev.applications.map((a) =>
                            a.id === app.id ? { ...a, status: e.target.value as ApplicationStatus } : a
                          ),
                        }))
                      }
                      className="rounded border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                    >
                      {APP_STATUSES.map((st) => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                    {app.deadlineDate || '-'}
                  </td>
                  <td className="py-2.5 px-2">
                    <input
                      type="text"
                      value={app.memo}
                      placeholder="메모..."
                      onChange={(e) =>
                        onUpdateUserState((prev) => ({
                          ...prev,
                          applications: prev.applications.map((a) =>
                            a.id === app.id ? { ...a, memo: e.target.value } : a
                          ),
                        }))
                      }
                      className="w-full min-w-[140px] rounded border border-transparent hover:border-slate-200 focus:border-blue-500 bg-transparent px-1.5 py-1 text-xs focus:outline-none dark:hover:border-slate-700"
                    />
                  </td>
                  <td className="py-2.5 pl-2 pr-5 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateUserState((prev) => ({
                          ...prev,
                          applications: prev.applications.filter((a) => a.id !== app.id),
                        }))
                      }
                      aria-label="지원 현황 삭제"
                      className="text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Checklist & Cert Goals */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-[#111A2E]">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">취업 준비 체크리스트</h2>
          <form onSubmit={addChecklist} className="flex gap-2">
            <select
              value={newCheckCat}
              onChange={(e) => setNewCheckCat(e.target.value as ChecklistItem['category'])}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
            >
              <option value="자격증">자격증</option>
              <option value="어학">어학</option>
              <option value="NCS·전공">NCS·전공</option>
              <option value="서류·자소서">서류·자소서</option>
              <option value="면접">면접</option>
            </select>
            <input
              type="text"
              value={newCheckTitle}
              onChange={(e) => setNewCheckTitle(e.target.value)}
              placeholder="할 일 입력..."
              className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
            <button
              type="submit"
              className="rounded-lg bg-[#0F1D36] px-3 py-1.5 text-xs font-medium text-white dark:bg-blue-600"
            >
              추가
            </button>
          </form>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {userState.checklist.map((item) => (
              <li key={item.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateUserState((prev) => ({
                      ...prev,
                      checklist: prev.checklist.map((c) => (c.id === item.id ? { ...c, done: !c.done } : c)),
                    }))
                  }
                  className="flex items-center gap-2 text-left min-w-0"
                >
                  {item.done ? (
                    <CheckSquare className="h-4 w-4 text-emerald-600 shrink-0" />
                  ) : (
                    <Square className="h-4 w-4 text-slate-400 shrink-0" />
                  )}
                  <span className={item.done ? 'line-through text-slate-400' : 'text-slate-800 dark:text-slate-200'}>
                    [{item.category}] {item.title}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateUserState((prev) => ({
                      ...prev,
                      checklist: prev.checklist.filter((c) => c.id !== item.id),
                    }))
                  }
                  aria-label="항목 삭제"
                  className="text-slate-400 hover:text-rose-600 shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-[#111A2E]">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">자격증 취득 목표</h2>
          <form onSubmit={addCertGoal} className="grid grid-cols-12 gap-2">
            <input
              type="text"
              value={newGoalCert}
              onChange={(e) => setNewGoalCert(e.target.value)}
              placeholder="자격증명"
              className="col-span-4 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
            />
            <input
              type="date"
              value={newGoalDate}
              onChange={(e) => setNewGoalDate(e.target.value)}
              className="col-span-4 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs font-mono dark:border-slate-700 dark:bg-slate-900"
            />
            <button
              type="submit"
              className="col-span-4 rounded-lg bg-[#0F1D36] px-3 py-1.5 text-xs font-medium text-white dark:bg-blue-600"
            >
              목표 추가
            </button>
          </form>
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {userState.certGoals.map((g) => (
              <li key={g.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    {g.certificateName}
                    <span className="ml-2 font-mono font-normal text-slate-500">목표 {g.targetDate}</span>
                  </div>
                  {g.memo && <p className="text-slate-500 mt-0.5">{g.memo}</p>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <select
                    value={g.status}
                    onChange={(e) =>
                      onUpdateUserState((prev) => ({
                        ...prev,
                        certGoals: prev.certGoals.map((item) =>
                          item.id === g.id ? { ...item, status: e.target.value as CertGoal['status'] } : item
                        ),
                      }))
                    }
                    className="rounded border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                  >
                    <option value="계획중">계획중</option>
                    <option value="준비중">준비중</option>
                    <option value="응시완료">응시완료</option>
                    <option value="취득완료">취득완료</option>
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateUserState((prev) => ({
                        ...prev,
                        certGoals: prev.certGoals.filter((item) => item.id !== g.id),
                      }))
                    }
                    aria-label="목표 삭제"
                    className="text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* Calendar & Search History */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-[#111A2E]">
          {syncMessage && (
            <div className="rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-200">
              {syncMessage}
            </div>
          )}
          <HiringCalendar
            dataset={dataset}
            userState={userState}
            onSelectInstitution={onSelectInstitution}
            defaultScope="ALL"
            onRequestSync={onApplyLiveSyncResult ? handleSyncBookmarked : undefined}
            syncing={syncingBookmarks}
            syncLabel={bookmarkedInsts.length > 0 ? '관심 기관 실시간 확인' : '주요 기관 5곳 실시간 확인'}
          />
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-[#111A2E]">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">최근 검색 기록</h2>
            {userState.searchHistory.length > 0 && (
              <button
                type="button"
                onClick={() => onUpdateUserState((prev) => ({ ...prev, searchHistory: [] }))}
                className="text-xs text-slate-500 hover:text-rose-600"
              >
                전체 삭제
              </button>
            )}
          </div>
          {userState.searchHistory.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">최근 검색 기록이 없습니다.</p>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {userState.searchHistory.slice(0, 10).map((sh) => (
                <li key={sh.id} className="py-2 text-xs flex items-center justify-between gap-2">
                  <span className="truncate text-slate-800 dark:text-slate-200">
                    <span className="text-slate-400 mr-1.5">[{sh.source === 'ai' ? 'AI' : '검색'}]</span>
                    {sh.query}
                  </span>
                  <span className="font-mono text-[10px] text-slate-400 shrink-0">{sh.createdAt}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Notification Preferences & Privacy Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-[#111A2E]">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Bell className="h-4 w-4 text-slate-500" />
                <span>알림 조건 설정</span>
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                로컬 저장 전용 (외부 이메일·푸시 발송 서비스 미연동)
              </p>
            </div>
          </div>
          <div className="space-y-2.5 text-xs">
            {(
              [
                ['enabled', '알림 조건 활성화 (화면 표시 기준)'],
                ['deadlineD7', '관심 공고 마감 D-7 표시'],
                ['deadlineD3', '관심 공고 마감 D-3 긴급 표시'],
                ['bookmarkedNewPosting', '관심 기관 신규 공고 체크'],
                ['eligibleMatchAlert', '내 스펙 충족 공고 우선 표시'],
                ['preferredRegionsOnly', '희망 지역 공고만 알림 대상'],
              ] as Array<[keyof NotificationSettings, string]>
            ).map(([key, label]) => {
              const settings = userState.notifications ?? DEFAULT_NOTIFICATIONS;
              return (
                <label key={key} className="flex items-center justify-between gap-3 py-1 cursor-pointer">
                  <span className="text-slate-700 dark:text-slate-300">{label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(settings[key])}
                    onChange={(e) =>
                      onUpdateUserState((prev) => ({
                        ...prev,
                        notifications: {
                          ...(prev.notifications ?? DEFAULT_NOTIFICATIONS),
                          [key]: e.target.checked,
                        },
                      }))
                    }
                    className="h-4 w-4 rounded accent-blue-600"
                  />
                </label>
              );
            })}
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-[#111A2E]">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">개인 데이터 백업 및 삭제</h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              모든 개인 스펙·관심 목록·지원 현황은 서버에 전송되지 않고 이 브라우저에만 저장됩니다.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => downloadJsonFile(`public_inside_mypage_${new Date().toISOString().slice(0, 10)}.json`, userState)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5" />
              <span>내 데이터 JSON 내보내기</span>
            </button>

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
              <Upload className="h-3.5 w-3.5" />
              <span>내 데이터 JSON 가져오기</span>
              <input
                type="file"
                accept="application/json,.json"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    try {
                      const parsed = JSON.parse(String(reader.result ?? '')) as Partial<UserState>;
                      if (
                        !parsed ||
                        typeof parsed !== 'object' ||
                        !parsed.profile ||
                        typeof parsed.profile !== 'object' ||
                        !parsed.qualifications ||
                        typeof parsed.qualifications !== 'object' ||
                        !Array.isArray(parsed.bookmarks) ||
                        !Array.isArray(parsed.applications) ||
                        !Array.isArray(parsed.checklist) ||
                        !Array.isArray(parsed.certGoals) ||
                        !Array.isArray(parsed.searchHistory) ||
                        !Array.isArray(parsed.compareIds)
                      ) {
                        setImportNotice({
                          type: 'error',
                          text: '오류: 마이페이지에서 내보낸 올바른 JSON 백업 파일이 아닙니다.',
                        });
                        return;
                      }
                      const normalized: UserState = {
                        profile: parsed.profile,
                        qualifications: parsed.qualifications,
                        bookmarks: parsed.bookmarks,
                        applications: parsed.applications,
                        checklist: parsed.checklist,
                        certGoals: parsed.certGoals,
                        searchHistory: parsed.searchHistory,
                        compareIds: parsed.compareIds.slice(0, 4),
                        notifications: parsed.notifications ?? { ...DEFAULT_NOTIFICATIONS },
                      };
                      onUpdateUserState(() => normalized);
                      setConfirmClear(false);
                      setImportNotice({
                        type: 'success',
                        text: `복원 완료: 관심 ${normalized.bookmarks.length}건 · 지원 ${normalized.applications.length}건 · 체크리스트 ${normalized.checklist.length}건`,
                      });
                    } catch {
                      setImportNotice({
                        type: 'error',
                        text: 'JSON 파일 형식을 해석하지 못했습니다.',
                      });
                    }
                  };
                  reader.readAsText(file, 'utf-8');
                  e.target.value = '';
                }}
              />
            </label>

            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>전체 개인정보 삭제</span>
              </button>
            ) : (
              <div className="flex items-center gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs dark:border-rose-800 dark:bg-rose-950/60">
                <span className="text-rose-800 dark:text-rose-200">정말 모든 개인 데이터를 삭제할까요?</span>
                <button
                  type="button"
                  onClick={() => {
                    onClearAllUserData();
                    setConfirmClear(false);
                  }}
                  className="rounded bg-rose-700 px-2.5 py-1 font-medium text-white hover:bg-rose-600"
                >
                  삭제 실행
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                >
                  취소
                </button>
              </div>
            )}
          </div>
          {importNotice && (
            <p
              className={`text-xs ${
                importNotice.type === 'success'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              {importNotice.text}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
