import React, { useMemo } from 'react';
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
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import type { PublicInsideDataset } from '../../types/schema';
import { computeHiringPatterns } from '../../lib/analytics';

interface PatternsViewProps {
  dataset: PublicInsideDataset;
  onSelectInstitution: (id: string) => void;
}

const PIE_COLORS = ['#0F1D36', '#2563EB'];

export function PatternsView({ dataset, onSelectInstitution }: PatternsViewProps) {
  const patterns = useMemo(() => computeHiringPatterns(dataset), [dataset]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          채용 패턴 분석 (2022–2026)
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {dataset.mode === 'LIVE'
            ? '등록된 실제 채용 프로파일 기준 통계입니다. 미확인 연도별 인원이나 경쟁률은 임의로 추정하지 않습니다.'
            : '최근 5년간 과거 채용 이력(DEMO)에 기반한 통계 분석입니다. 미래 채용 일정 및 인원을 확정적으로 예측하지 않습니다.'}
        </p>
      </div>

      {/* Qualification Shifts Summary */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {patterns.qualificationShifts.map((shift) => (
          <div
            key={shift.label}
            className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111A2E]"
          >
            <div className="text-xs font-semibold text-blue-700 dark:text-blue-400">{shift.label}</div>
            <p className="mt-2 text-sm text-slate-700 leading-relaxed dark:text-slate-300">
              {shift.detail}
            </p>
          </div>
        ))}
      </section>

      {/* Row 1: Yearly Hires + Monthly Frequency */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111A2E]">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">연도별 신입 채용 인원</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">전산·IT·정보보안·ICT·정보통신 직렬 합계</p>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={patterns.yearlyHires}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                <XAxis dataKey="year" tick={{ fontSize: 12 }} stroke="#64748b" />
                <YAxis tick={{ fontSize: 11 }} stroke="#64748b" width={42} />
                <Tooltip contentStyle={{ borderRadius: 8, fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="totalHires" name="채용 인원(명)" fill="#0F1D36" radius={[4, 4, 0, 0]} maxBarSize={44} />
                <Bar dataKey="postingsCount" name="공고 수(건)" fill="#2563EB" radius={[4, 4, 0, 0]} maxBarSize={44} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111A2E]">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">월별 채용공고 발생 빈도</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">2022–2026 누적 공고 건수</p>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={patterns.monthlyFrequency}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} stroke="#64748b" />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} stroke="#64748b" width={36} />
                <Tooltip contentStyle={{ borderRadius: 8, fontSize: 12 }} />
                <Line type="monotone" dataKey="count" name="공고 건수" stroke="#2563EB" strokeWidth={2.5} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Row 2: Half-Year Share + Job Family Frequency */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111A2E]">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">상반기·하반기 채용 비중</h2>
          <div className="mt-4 h-60">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={patterns.halfYearShare}
                  dataKey="postings"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={80}
                  paddingAngle={3}
                >
                  {patterns.halfYearShare.map((_, i) => (
                    <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(val: unknown) => `${Number(val)}건`} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111A2E]">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">직렬별 채용 빈도 및 인원</h2>
          <div className="mt-4 h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={patterns.jobFamilyFrequency} layout="vertical" margin={{ left: 16 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                <XAxis type="number" tick={{ fontSize: 11 }} stroke="#64748b" />
                <YAxis type="category" dataKey="jobFamily" tick={{ fontSize: 12 }} stroke="#64748b" width={68} />
                <Tooltip contentStyle={{ borderRadius: 8, fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="hires" name="누적 인원(명)" fill="#0F1D36" radius={[0, 4, 4, 0]} maxBarSize={24} />
                <Bar dataKey="postings" name="등장 공고(건)" fill="#059669" radius={[0, 4, 4, 0]} maxBarSize={24} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Row 3: Cert Demand Frequency + Language Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111A2E]">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">자격증 요구 빈도 (기관 기준)</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">필수 요구 vs 우대·가산점</p>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={patterns.certDemandFrequency.slice(0, 8)}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                <XAxis
                  dataKey="certificate"
                  tick={{ fontSize: 10 }}
                  stroke="#64748b"
                  tickFormatter={(v: string) => v.replace('한국사능력검정시험', '한능검').replace('컴퓨터활용능력', '컴활')}
                />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} stroke="#64748b" width={36} />
                <Tooltip contentStyle={{ borderRadius: 8, fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="requiredCount" name="필수(기관)" fill="#0F1D36" stackId="a" maxBarSize={36} />
                <Bar dataKey="preferredCount" name="우대(기관)" fill="#059669" stackId="a" radius={[4, 4, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111A2E]">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">연도별 어학 조건 변화</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">TOEIC 요구 / 기타 어학 / 무관 / 정보 누락</p>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={patterns.languageTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
                <XAxis dataKey="year" tick={{ fontSize: 12 }} stroke="#64748b" />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} stroke="#64748b" width={36} />
                <Tooltip contentStyle={{ borderRadius: 8, fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="toeicCount" name="TOEIC 요구" fill="#2563EB" stackId="lang" maxBarSize={36} />
                <Bar dataKey="otherCount" name="기타 어학" fill="#0F1D36" stackId="lang" maxBarSize={36} />
                <Bar dataKey="noLanguageCount" name="어학 무관" fill="#059669" stackId="lang" maxBarSize={36} />
                <Bar dataKey="missingCount" name="정보 누락" fill="#D97706" stackId="lang" radius={[4, 4, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Institution Cycles Table */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-[#111A2E]">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            기관별 채용 주기 (2022–2026)
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2.5 pl-5 pr-3 text-left font-medium">기관명</th>
                <th className="py-2.5 px-3 text-left font-medium">지역</th>
                <th className="py-2.5 px-3 text-right font-medium">채용 연도 수</th>
                <th className="py-2.5 px-3 text-left font-medium">발생 연도</th>
                <th className="py-2.5 px-3 text-right font-medium">회당 평균 인원</th>
                <th className="py-2.5 pl-3 pr-5 text-left font-medium">주요 시기</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {patterns.institutionCycles.map((c) => (
                <tr key={c.institutionId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 pl-5 pr-3">
                    <button
                      type="button"
                      onClick={() => onSelectInstitution(c.institutionId)}
                      className="font-medium text-slate-900 hover:text-blue-700 dark:text-slate-100 dark:hover:text-blue-400 text-left"
                    >
                      {c.name}
                    </button>
                  </td>
                  <td className="py-2.5 px-3 text-xs text-slate-600 dark:text-slate-400">{c.region}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">{c.yearsCount}/5년</td>
                  <td className="py-2.5 px-3 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    {c.yearsList || '이력 없음'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{c.avgHiresPerPosting}명</td>
                  <td className="py-2.5 pl-3 pr-5 text-xs text-slate-600 dark:text-slate-400">{c.commonHalf}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Disclosed Competition Rates */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111A2E]">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          공개된 경쟁률 추이
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          공식 발표로 확인된 경쟁률만 집계하며, 미공개 기관은 수치를 추정하거나 채우지 않습니다.
        </p>
        {patterns.disclosedCompetitionRates.length === 0 ? (
          <div className="mt-4 rounded-lg border border-dashed border-slate-200 bg-slate-50/70 px-6 py-8 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900/40 dark:text-slate-400">
            공개 데이터 부족 (미공개) — 현재 데이터셋에 공식 확인된 직렬별 경쟁률 수치가 없습니다.
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-100 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2 pr-3 text-left font-medium">연도</th>
                  <th className="py-2 px-3 text-left font-medium">기관명</th>
                  <th className="py-2 px-3 text-left font-medium">공고명</th>
                  <th className="py-2 pl-3 text-right font-medium">공개 경쟁률</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {patterns.disclosedCompetitionRates.map((item) => (
                  <tr key={item.postingId}>
                    <td className="py-2 pr-3 font-mono tabular-nums">{item.year}</td>
                    <td className="py-2 px-3 font-medium text-slate-900 dark:text-slate-100">{item.institutionName}</td>
                    <td className="py-2 px-3 text-slate-600 dark:text-slate-400">{item.title}</td>
                    <td className="py-2 pl-3 text-right font-mono font-semibold tabular-nums text-blue-700 dark:text-blue-400">
                      {item.competitionRate.toFixed(1)} : 1
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
