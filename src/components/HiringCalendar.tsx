import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, RefreshCw, Calendar as CalendarIcon } from 'lucide-react';
import type { PublicInsideDataset, UserState } from '../types/schema';
import { buildCalendarEvents, isPlaceholderPosting, type CalendarEventItem } from '../lib/liveSync';
import { sanitizeExternalUrl } from '../lib/csv';

interface HiringCalendarProps {
  dataset: PublicInsideDataset;
  userState: UserState;
  onSelectInstitution: (id: string) => void;
  defaultScope?: 'ALL' | 'BOOKMARKED';
  onRequestSync?: () => void;
  syncing?: boolean;
  syncLabel?: string;
}

const EVENT_STYLES: Record<CalendarEventItem['type'], { bg: string; dot: string; label: string }> = {
  posting_open: {
    bg: 'bg-blue-50 text-blue-800 hover:bg-blue-100 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-900/60',
    dot: 'bg-blue-600 dark:bg-blue-400',
    label: '접수 시작',
  },
  posting_close: {
    bg: 'bg-rose-50 text-rose-800 hover:bg-rose-100 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-900/60',
    dot: 'bg-rose-600 dark:bg-rose-400',
    label: '공고 마감',
  },
  my_deadline: {
    bg: 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-900/60',
    dot: 'bg-emerald-600 dark:bg-emerald-400',
    label: '내 지원 마감',
  },
  cert_goal: {
    bg: 'bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950/50 dark:text-amber-300 dark:hover:bg-amber-900/60',
    dot: 'bg-amber-600 dark:bg-amber-400',
    label: '자격증 목표',
  },
};

export function HiringCalendar({
  dataset,
  userState,
  onSelectInstitution,
  defaultScope = 'ALL',
  onRequestSync,
  syncing = false,
  syncLabel = '관심 기관 실시간 확인',
}: HiringCalendarProps) {
  const todayStr = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const [calYear, setCalYear] = useState(() => Number(todayStr.slice(0, 4)) || 2026);
  const [calMonth, setCalMonth] = useState(() => (Number(todayStr.slice(5, 7)) || 12) - 1);
  const [scope, setScope] = useState<'ALL' | 'BOOKMARKED'>(defaultScope);
  const [includeClosed, setIncludeClosed] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);

  const events = useMemo(
    () => buildCalendarEvents(dataset, userState, { scope, includeClosed }),
    [dataset, userState, scope, includeClosed]
  );

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEventItem[]>();
    for (const ev of events) {
      const list = map.get(ev.dateStr) ?? [];
      list.push(ev);
      map.set(ev.dateStr, list);
    }
    return map;
  }, [events]);

  const calendarStats = useMemo(() => {
    const postingEvents = events.filter((e) => e.type === 'posting_open' || e.type === 'posting_close');
    const aiSyncedCount = new Set(postingEvents.filter((e) => e.isAiSynced).map((e) => e.postingId)).size;
    const placeholderCount = dataset.postings.filter((p) => isPlaceholderPosting(p)).length;
    return {
      monthEventsCount: events.filter(
        (e) => e.dateStr.startsWith(`${calYear}-${String(calMonth + 1).padStart(2, '0')}`)
      ).length,
      totalPostingEvents: postingEvents.length,
      aiSyncedCount,
      placeholderCount,
    };
  }, [events, dataset.postings, calYear, calMonth]);

  const calendarDays = useMemo(() => {
    const firstDay = new Date(calYear, calMonth, 1).getDay();
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const cells: Array<{ day: number | null; dateStr: string }> = [];
    for (let i = 0; i < firstDay; i++) cells.push({ day: null, dateStr: '' });
    for (let d = 1; d <= daysInMonth; d++) {
      const mStr = String(calMonth + 1).padStart(2, '0');
      const dStr = String(d).padStart(2, '0');
      cells.push({ day: d, dateStr: `${calYear}-${mStr}-${dStr}` });
    }
    return cells;
  }, [calYear, calMonth]);

  const selectedDayEvents = selectedDate ? (eventsByDate.get(selectedDate) ?? []) : [];

  const prevMonth = () => {
    if (calMonth === 0) {
      setCalYear((y) => y - 1);
      setCalMonth(11);
    } else {
      setCalMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (calMonth === 11) {
      setCalYear((y) => y + 1);
      setCalMonth(0);
    } else {
      setCalMonth((m) => m + 1);
    }
  };

  const jumpToday = () => {
    setCalYear(Number(todayStr.slice(0, 4)) || 2026);
    setCalMonth((Number(todayStr.slice(5, 7)) || 12) - 1);
    setSelectedDate(todayStr);
  };

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <CalendarIcon className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <span className="font-mono tabular-nums">
              {calYear}년 {calMonth + 1}월 채용 일정
            </span>
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            이달 {calendarStats.monthEventsCount}건
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setScope('ALL')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                scope === 'ALL'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              전체 공고
            </button>
            <button
              type="button"
              onClick={() => setScope('BOOKMARKED')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                scope === 'BOOKMARKED'
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              관심·지원만
            </button>
          </div>

          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer whitespace-nowrap">
            <input
              type="checkbox"
              checked={includeClosed}
              onChange={(e) => setIncludeClosed(e.target.checked)}
              className="h-3.5 w-3.5 rounded accent-blue-600"
            />
            <span>마감 포함</span>
          </label>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={prevMonth}
              aria-label="이전 달"
              className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={jumpToday}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              오늘
            </button>
            <button
              type="button"
              onClick={nextMonth}
              aria-label="다음 달"
              className="rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Sync status banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/80 px-3.5 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-300">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>
            확인된 실시간 공고: <strong className="font-mono tabular-nums text-slate-900 dark:text-white">{calendarStats.aiSyncedCount}건</strong>
          </span>
          {dataset.mode === 'LIVE' && calendarStats.placeholderCount > 0 && (
            <>
              <span className="text-slate-300 dark:text-slate-700">|</span>
              <span>
                일정 미연동 기관: <strong className="font-mono tabular-nums">{calendarStats.placeholderCount}곳</strong> (미정 일정은 캘린더에서 제외)
              </span>
            </>
          )}
        </div>
        {onRequestSync && dataset.mode === 'LIVE' && (
          <button
            type="button"
            onClick={onRequestSync}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0F1D36] px-2.5 py-1 text-xs font-medium text-white hover:bg-[#1A2F54] disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500 whitespace-nowrap"
          >
            <RefreshCw className={`h-3 w-3 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? '검색 중...' : syncLabel}</span>
          </button>
        )}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400">
        {(['posting_open', 'posting_close', 'my_deadline', 'cert_goal'] as const).map((type) => (
          <div key={type} className="inline-flex items-center gap-1.5">
            <span className={`h-2 w-2 rounded-sm ${EVENT_STYLES[type].dot}`} />
            <span>{EVENT_STYLES[type].label}</span>
          </div>
        ))}
      </div>

      {/* Grid */}
      <div>
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-slate-500 mb-1">
          {['일', '월', '화', '수', '목', '금', '토'].map((d, idx) => (
            <div
              key={d}
              className={`py-1 ${idx === 0 ? 'text-rose-500' : idx === 6 ? 'text-blue-600 dark:text-blue-400' : ''}`}
            >
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {calendarDays.map((cell, i) => {
            const evs = cell.dateStr ? (eventsByDate.get(cell.dateStr) ?? []) : [];
            const isToday = cell.dateStr === todayStr;
            const isSelected = cell.dateStr !== '' && cell.dateStr === selectedDate;
            return (
              <div
                key={i}
                onClick={() => cell.dateStr && setSelectedDate(cell.dateStr)}
                role={cell.dateStr ? 'button' : undefined}
                tabIndex={cell.dateStr ? 0 : undefined}
                onKeyDown={(e) => {
                  if (cell.dateStr && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    setSelectedDate(cell.dateStr);
                  }
                }}
                className={`min-h-[76px] rounded-lg border p-1.5 text-left transition-colors ${
                  cell.day === null
                    ? 'border-transparent bg-slate-50/40 dark:bg-slate-900/20'
                    : isSelected
                      ? 'border-blue-600 bg-blue-50/60 dark:border-blue-500 dark:bg-blue-950/35 cursor-pointer'
                      : isToday
                        ? 'border-slate-400 bg-slate-50/80 dark:border-slate-600 dark:bg-slate-800/40 cursor-pointer'
                        : 'border-slate-100 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700 cursor-pointer'
                }`}
              >
                {cell.day && (
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        isToday
                          ? 'font-bold text-blue-700 dark:text-blue-400'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {cell.day}
                    </span>
                    {evs.length > 0 && (
                      <span className="font-mono text-[10px] text-slate-400 tabular-nums">{evs.length}</span>
                    )}
                  </div>
                )}
                <div className="mt-1 space-y-0.5">
                  {evs.slice(0, 2).map((ev) => (
                    <div
                      key={ev.id}
                      className={`truncate rounded px-1 py-0.5 text-[10px] font-medium leading-tight ${EVENT_STYLES[ev.type].bg}`}
                      title={`${ev.label}: ${ev.title}`}
                    >
                      {ev.label}
                    </div>
                  ))}
                  {evs.length > 2 && (
                    <div className="text-[10px] text-slate-400 pl-0.5">+{evs.length - 2}건 더보기</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Selected Day Agenda */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-slate-900/40">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <h3 className="text-xs font-semibold text-slate-900 dark:text-white font-mono tabular-nums">
            {selectedDate || '날짜 선택'} 일정 ({selectedDayEvents.length}건)
          </h3>
          {calendarStats.totalPostingEvents === 0 && dataset.mode === 'LIVE' && (
            <span className="text-[11px] text-amber-700 dark:text-amber-400">
              실시간 공고 동기화를 실행하면 확인된 공고 날짜가 자동 표시됩니다.
            </span>
          )}
        </div>

        {selectedDayEvents.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
            선택한 날짜에 등록된 확정 채용 일정이 없습니다. 다른 날짜를 누르거나 실시간 공고 동기화를 실행해 보세요.
          </p>
        ) : (
          <ul className="divide-y divide-slate-200/80 dark:divide-slate-800">
            {selectedDayEvents.map((ev) => {
              const safeApply = sanitizeExternalUrl(ev.applyUrl);
              return (
                <li key={ev.id} className="py-2.5 flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      <span className={`font-semibold px-1.5 py-0.5 rounded ${EVENT_STYLES[ev.type].bg}`}>
                        {EVENT_STYLES[ev.type].label}
                      </span>
                      {ev.institutionName && (
                        <span className="font-medium text-slate-700 dark:text-slate-300">{ev.institutionName}</span>
                      )}
                      {ev.isAiSynced && ev.isUnverified && (
                        <span className="text-amber-700 dark:text-amber-400">
                          AI 웹 검색 · 원문 확인 필요
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                      {ev.title}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {ev.institutionId && (
                      <button
                        type="button"
                        onClick={() => onSelectInstitution(ev.institutionId!)}
                        className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111A2E] dark:text-slate-200"
                      >
                        기관 상세
                      </button>
                    )}
                    {safeApply && (
                      <a
                        href={safeApply}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md bg-[#0F1D36] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#1A2F54] dark:bg-blue-600 dark:hover:bg-blue-500"
                      >
                        <span>공고 원문</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
