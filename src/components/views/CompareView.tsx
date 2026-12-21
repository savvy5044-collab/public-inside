import React, { useMemo, useState } from 'react';
import { X, Plus } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import type { InstitutionSummaryView } from '../../types/schema';
import { formatEmployees, formatManwon, formatTenure } from '../../lib/analytics';
import { EmptyState, InstitutionMark } from '../ui/Primitives';

interface CompareViewProps {
  views: InstitutionSummaryView[];
  compareIds: string[];
  onToggleCompare: (id: string) => void;
  onSelectInstitution: (id: string) => void;
}

const LINE_COLORS = ['#0F1D36', '#2563EB', '#059669', '#D97706'];

export function CompareView({
  views,
  compareIds,
  onToggleCompare,
  onSelectInstitution,
}: CompareViewProps) {
  const [addId, setAddId] = useState('');
  const [weights, setWeights] = useState({
    avgSalary: 30,
    startingSalary: 30,
    tenure: 20,
    hiringFreq: 10,
    lowLangBurden: 10,
  });

  const selected = useMemo(
    () => compareIds.map((id) => views.find((v) => v.institution.id === id)).filter((v): v is InstitutionSummaryView => Boolean(v)),
    [views, compareIds]
  );

  const weightedRanking = useMemo(() => {
    if (selected.length === 0) return [];
    const totalW =
      weights.avgSalary + weights.startingSalary + weights.tenure + weights.hiringFreq + weights.lowLangBurden || 1;
    const maxAvg = Math.max(...selected.map((v) => v.latestSalary.avgSalary), 1);
    const maxStart = Math.max(...selected.map((v) => v.latestSalary.startingSalary), 1);
    const maxTenure = Math.max(...selected.map((v) => v.latestStats.avgTenureYears ?? 0), 1);
    const maxFreq = Math.max(...selected.map((v) => v.hiringFrequencyYears), 1);

    return selected
      .map((v) => {
        const sAvg = (v.latestSalary.avgSalary / maxAvg) * weights.avgSalary;
        const sStart = (v.latestSalary.startingSalary / maxStart) * weights.startingSalary;
        const sTenure = v.latestStats.avgTenureYears !== null ? (v.latestStats.avgTenureYears / maxTenure) * weights.tenure : 0;
        const sFreq = (v.hiringFrequencyYears / maxFreq) * weights.hiringFreq;
        const langFactor = !v.latestRequirement?.requiredLanguage ? 0.5 : v.requiresLanguage ? 0.4 : 1;
        const sLang = langFactor * weights.lowLangBurden;
        const score = Math.round(((sAvg + sStart + sTenure + sFreq + sLang) / totalW) * 100);
        return { view: v, score };
      })
      .sort((a, b) => b.score - a.score);
  }, [selected, weights]);

  const hasMultiYearSalary = useMemo(
    () => selected.some((v) => v.salaryHistory.length > 1),
    [selected]
  );

  const availableToAdd = useMemo(
    () => views.filter((v) => !compareIds.includes(v.institution.id)),
    [views, compareIds]
  );

  const barChartData = useMemo(
    () => [
      {
        metric: '평균연봉',
        ...Object.fromEntries(selected.map((v) => [v.institution.name.replace('(가상)', ''), v.latestSalary.avgSalary])),
      },
      {
        metric: '신입 초임',
        ...Object.fromEntries(selected.map((v) => [v.institution.name.replace('(가상)', ''), v.latestSalary.startingSalary])),
      },
      {
        metric: '성과급 평균',
        ...Object.fromEntries(
          selected.map((v) => [v.institution.name.replace('(가상)', ''), v.latestSalary.performanceBonusAvg ?? 0])
        ),
      },
    ],
    [selected]
  );

  const trendData = useMemo(() => {
    const years = [2021, 2022, 2023, 2024, 2025];
    return years.map((year) => {
      const row: Record<string, string | number | null> = { year: `${year}` };
      selected.forEach((v) => {
        const s = v.salaryHistory.find((h) => h.year === year);
        row[v.institution.name.replace('(가상)', '')] = s?.avgSalary ?? null;
      });
      return row;
    });
  }, [selected]);

  const compareRows: Array<{ label: string; render: (v: InstitutionSummaryView) => string }> = [
    { label: '본사 소재지', render: (v) => v.hqLocation.region },
    { label: '기관 유형', render: (v) => v.institution.type },
    { label: '대상 직렬', render: (v) => v.jobFamilies.join(', ') },
    { label: '정규직 평균연봉 (기관 전체)', render: (v) => formatManwon(v.latestSalary.avgSalary) },
    { label: '신입 초임 (기관 전체)', render: (v) => formatManwon(v.latestSalary.startingSalary) },
    { label: '전산직 별도 초임', render: (v) => formatManwon(v.latestSalary.itTrackStartingSalary) },
    { label: '성과급 평균 (공개분)', render: (v) => formatManwon(v.latestSalary.performanceBonusAvg) },
    { label: '평균 근속연수', render: (v) => formatTenure(v.latestStats.avgTenureYears) },
    { label: '직원 수', render: (v) => formatEmployees(v.latestStats.totalEmployees) },
    { label: '채용 빈도 (2022–2026)', render: (v) => `${v.hiringFrequencyYears}개 연도` },
    { label: '누적 채용 인원 (5년)', render: (v) => `${v.recentHiresTotal}명` },
    {
      label: '필수 자격증',
      render: (v) => (v.requiredCertificatesUnion.length > 0 ? v.requiredCertificatesUnion.join(', ') : '없음'),
    },
    { label: '어학 조건', render: (v) => v.languageSummary },
    {
      label: '주요 복리후생',
      render: (v) => v.benefits.slice(0, 2).map((b) => b.title).join(', ') || '미공개',
    },
    {
      label: '채용 전형',
      render: (v) => v.latestStages.map((s) => s.stageName).join(' → ') || '미공개',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            기관 비교 (최대 4개)
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            연봉, 근속, 채용 빈도, 필수 자격증, 복리후생과 전형을 한눈에 비교합니다.
          </p>
        </div>

        {selected.length < 4 && (
          <div className="flex items-center gap-2">
            <select
              value={addId}
              onChange={(e) => setAddId(e.target.value)}
              aria-label="비교할 기관 선택"
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111A2E] dark:text-slate-100"
            >
              <option value="">기관 추가 선택...</option>
              {availableToAdd.map((v) => (
                <option key={v.institution.id} value={v.institution.id}>
                  [{v.hqLocation.region}] {v.institution.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                if (addId) {
                  onToggleCompare(addId);
                  setAddId('');
                }
              }}
              disabled={!addId}
              className="inline-flex items-center gap-1 rounded-lg bg-[#0F1D36] px-3.5 py-2 text-xs font-medium text-white disabled:opacity-40 dark:bg-blue-600 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>추가</span>
            </button>
          </div>
        )}
      </div>

      {selected.length === 0 ? (
        <EmptyState
          title="비교할 기관이 선택되지 않았습니다"
          description="상단 드롭다운에서 기관을 추가하거나, 기관 검색·랭킹 페이지에서 체크박스로 최대 4개까지 담아보세요."
        />
      ) : (
        <>
          {/* Comparison Matrix Table */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-[#111A2E]">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40">
                    <th className="py-4 px-4 text-left text-xs font-medium text-slate-500 dark:text-slate-400 w-44 min-w-[160px]">
                      비교 항목
                    </th>
                    {selected.map((v) => (
                      <th key={v.institution.id} className="py-4 px-4 text-left min-w-[200px]">
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onSelectInstitution(v.institution.id)}
                            className="flex items-center gap-2.5 text-left group min-w-0"
                          >
                            <InstitutionMark
                              shortCode={v.institution.shortCode}
                              accentColor={v.institution.accentColor}
                              size="sm"
                            />
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-slate-900 group-hover:text-blue-700 truncate dark:text-white dark:group-hover:text-blue-400">
                                {v.institution.name}
                              </div>
                              <div className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                                {v.hqLocation.region} · {v.institution.type}
                              </div>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleCompare(v.institution.id)}
                            aria-label={`${v.institution.name} 제거`}
                            className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {compareRows.map((row) => (
                    <tr key={row.label} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30">
                      <td className="py-3 px-4 text-xs font-medium text-slate-500 dark:text-slate-400">
                        {row.label}
                      </td>
                      {selected.map((v) => (
                        <td
                          key={v.institution.id}
                          className="py-3 px-4 text-xs sm:text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                        >
                          {row.render(v)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Comparison Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111A2E]">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                연봉·초임·성과급 비교 (만원)
              </h2>
              <div className="mt-4 h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={barChartData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                    <XAxis dataKey="metric" tick={{ fontSize: 12 }} stroke="#64748b" />
                    <YAxis tick={{ fontSize: 11 }} stroke="#64748b" width={54} />
                    <Tooltip
                      formatter={(val: unknown) => `${Number(val).toLocaleString()}만원`}
                      contentStyle={{ borderRadius: 8, borderColor: '#cbd5e1', fontSize: 12 }}
                    />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    {selected.map((v, i) => (
                      <Bar
                        key={v.institution.id}
                        dataKey={v.institution.name.replace('(가상)', '')}
                        fill={LINE_COLORS[i % LINE_COLORS.length]}
                        radius={[4, 4, 0, 0]}
                        maxBarSize={36}
                      />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111A2E]">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                {hasMultiYearSalary ? '5년간 평균연봉 추이 비교 (2021–2025)' : '가중치 기반 선호도 적합 비교'}
              </h2>
              {hasMultiYearSalary ? (
                <div className="mt-4 h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={trendData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                      <XAxis dataKey="year" tick={{ fontSize: 12 }} stroke="#64748b" />
                      <YAxis tick={{ fontSize: 11 }} stroke="#64748b" width={54} />
                      <Tooltip
                        formatter={(val: unknown) => (val === null ? '미공개' : `${Number(val).toLocaleString()}만원`)}
                        contentStyle={{ borderRadius: 8, borderColor: '#cbd5e1', fontSize: 12 }}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      {selected.map((v, i) => (
                        <Line
                          key={v.institution.id}
                          type="monotone"
                          dataKey={v.institution.name.replace('(가상)', '')}
                          stroke={LINE_COLORS[i % LINE_COLORS.length]}
                          strokeWidth={2.5}
                          dot={{ r: 3 }}
                        />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                  현재 LIVE 모드는 검증된 2025년 결산 확정치만 보유하므로 과거 추이선을 임의로 생성하지 않습니다. 아래 가중치 슬라이더로 나만의 우선순위 비교를 확인하세요.
                </p>
              )}
            </section>
          </div>

          {/* Preference Weight Sliders */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-5 dark:border-slate-800 dark:bg-[#111A2E]">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                선호도 가중치 비교 (사용자 설정 상대지수)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                선택한 기관 간 상대 비교 지표이며 합격 가능성이나 공식 평가 점수가 아닙니다.
              </p>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-6 space-y-3 text-xs">
                {(
                  [
                    ['avgSalary', '평균연봉'],
                    ['startingSalary', '신입 초임'],
                    ['tenure', '근속연수 (미확인 시 0점)'],
                    ['hiringFreq', '채용 빈도'],
                    ['lowLangBurden', '어학 부담 낮음'],
                  ] as const
                ).map(([key, label]) => (
                  <label key={key} className="block space-y-1">
                    <div className="flex justify-between font-medium text-slate-700 dark:text-slate-300">
                      <span>{label}</span>
                      <span className="font-mono tabular-nums text-blue-700 dark:text-blue-400">{weights[key]}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={weights[key]}
                      onChange={(e) => setWeights((prev) => ({ ...prev, [key]: Number(e.target.value) }))}
                      className="w-full accent-blue-600"
                    />
                  </label>
                ))}
              </div>
              <div className="lg:col-span-6 space-y-3">
                {weightedRanking.map(({ view: v, score }, i) => (
                  <div key={v.institution.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {i + 1}. {v.institution.name}
                      </span>
                      <span className="font-mono font-bold tabular-nums text-blue-700 dark:text-blue-400">
                        {score}점
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all"
                        style={{ width: `${score}%`, backgroundColor: LINE_COLORS[i % LINE_COLORS.length] }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
