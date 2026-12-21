import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import type {
  PublicInsideDataset,
  UserProfile,
  UserQualification,
  CertificateMaster,
} from '../../types/schema';
import { analyzeCertificateRoi, computeOptimalCertificateSequence } from '../../lib/matching';

interface CertRoiViewProps {
  dataset: PublicInsideDataset;
  profile: UserProfile;
  qualifications: UserQualification;
  onAddCertificateMaster: (cert: CertificateMaster) => void;
}

export function CertRoiView({
  dataset,
  profile,
  qualifications,
  onAddCertificateMaster,
}: CertRoiViewProps) {
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<CertificateMaster['category']>('IT·전산');
  const [newMonths, setNewMonths] = useState(2);

  const roiList = useMemo(
    () => analyzeCertificateRoi(dataset, profile, qualifications),
    [dataset, profile, qualifications]
  );

  const { combos, sequence } = useMemo(
    () => computeOptimalCertificateSequence(dataset, profile, qualifications),
    [dataset, profile, qualifications]
  );

  const unownedRoi = useMemo(
    () =>
      roiList
        .filter((r) => !r.alreadyOwned)
        .sort(
          (a, b) =>
            b.newlyEligibleInstitutions - a.newlyEligibleInstitutions ||
            b.newlyPreferredInstitutions - a.newlyPreferredInstitutions
        ),
    [roiList]
  );

  const chartData = useMemo(
    () =>
      unownedRoi.slice(0, 8).map((r) => ({
        name: r.certificateName.replace('한국사능력검정시험', '한능검').replace('컴퓨터활용능력', '컴활'),
        필수조건충족: r.newlyEligibleInstitutions,
        우대가산점: r.newlyPreferredInstitutions,
      })),
    [unownedRoi]
  );

  const handleAddCert = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    if (dataset.certificates.some((c) => c.name === trimmed)) return;
    onAddCertificateMaster({
      id: `cert-custom-${Date.now()}`,
      name: trimmed,
      shortName: trimmed.slice(0, 4),
      category: newCategory,
      issuer: '사용자 추가 항목',
      difficultyLabel: '중급',
      typicalPrepMonths: newMonths,
      isLanguageExam: false,
    });
    setNewName('');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          자격증 효율 분석기
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          현재 보유 스펙({qualifications.certificateNames.join(', ') || '없음'})을 기준으로 특정 자격증을 추가 취득했을 때의
          <strong className="font-semibold text-slate-900 dark:text-white"> 필수 지원 조건 충족 효과</strong>와
          <strong className="font-semibold text-slate-900 dark:text-white"> 우대·가산점 효과</strong>를 별도로 계산합니다.
        </p>
      </div>

      {/* Chart */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111A2E]">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">
          미보유 자격증별 추가 확보 가능 기관 수 비교
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          단위: 기관 수 (기관당 최신 신입 정규직 공고 1건 기준, 중복 제외)
        </p>
        <div className="mt-4 h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.22)" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} stroke="#64748b" />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} stroke="#64748b" width={40} />
              <Tooltip
                formatter={(v: unknown) => `${Number(v)}개 기관`}
                contentStyle={{ borderRadius: 8, borderColor: '#cbd5e1', fontSize: 12 }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="필수조건충족" fill="#0F1D36" radius={[4, 4, 0, 0]} maxBarSize={32} />
              <Bar dataKey="우대가산점" fill="#059669" radius={[4, 4, 0, 0]} maxBarSize={32} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Detailed Table */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden dark:border-slate-800 dark:bg-[#111A2E]">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs text-slate-500 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-400">
                <th className="py-3 pl-5 pr-3 text-left font-medium">자격증 / 어학시험</th>
                <th className="py-3 px-3 text-left font-medium">분류</th>
                <th className="py-3 px-3 text-right font-medium">권장 준비</th>
                <th className="py-3 px-3 text-right font-medium">필수 조건 충족 증가</th>
                <th className="py-3 px-3 text-right font-medium">우대·가산점 증가</th>
                <th className="py-3 pl-3 pr-5 text-left font-medium">영향 기관 예시</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {roiList.map((r) => (
                <tr
                  key={r.certificateName}
                  className={r.alreadyOwned ? 'bg-slate-50/50 text-slate-400 dark:bg-slate-900/20' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'}
                >
                  <td className="py-3 pl-5 pr-3 font-medium">
                    <span className={r.alreadyOwned ? 'line-through' : 'text-slate-900 dark:text-slate-100'}>
                      {r.certificateName}
                    </span>
                    {r.alreadyOwned && (
                      <span className="ml-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">보유중</span>
                    )}
                  </td>
                  <td className="py-3 px-3 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {r.category}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                    약 {r.typicalPrepMonths}개월
                  </td>
                  <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap text-[#0F1D36] dark:text-blue-400">
                    {r.alreadyOwned ? '—' : `+${r.newlyEligibleInstitutions}기관 / +${r.newlyEligiblePostings}공고`}
                  </td>
                  <td className="py-3 px-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap text-emerald-700 dark:text-emerald-400">
                    {r.alreadyOwned ? '—' : `+${r.newlyPreferredInstitutions}기관 / +${r.newlyPreferredPostings}공고`}
                  </td>
                  <td className="py-3 pl-3 pr-5 text-xs text-slate-600 dark:text-slate-400 max-w-[260px] truncate">
                    {r.alreadyOwned
                      ? '현재 스펙에 이미 반영됨'
                      : [...r.eligibleInstitutionNames, ...r.preferredInstitutionNames].slice(0, 2).join(', ') || '추가 영향 없음'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Recommended Sequence & 2-Cert Combinations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-[#111A2E]">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">권장 취득 순서 (필수 우선)</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              현재 스펙에서 단계별 추가 지원 가능 기관 수를 최대화하는 순차 조합입니다.
            </p>
          </div>
          {sequence.length === 0 ? (
            <p className="py-4 text-xs text-slate-500 dark:text-slate-400">
              현재 등록된 공고 기준 추가로 필수·우대 기관을 늘릴 수 있는 미보유 자격증 항목이 없습니다.
            </p>
          ) : (
            <ol className="divide-y divide-slate-100 dark:divide-slate-800">
              {sequence.map((st) => (
                <li key={st.certificateName} className="py-3 flex items-start justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      <span className="font-mono text-xs text-blue-700 dark:text-blue-400 mr-2">STEP {st.step}</span>
                      {st.certificateName}
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">{st.reason}</p>
                  </div>
                  <div className="text-right shrink-0 font-mono text-xs tabular-nums">
                    <div className="font-semibold text-slate-900 dark:text-white">누적 {st.cumulativeEligible}곳</div>
                    <div className="text-slate-500">약 {st.typicalPrepMonths}개월</div>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-[#111A2E]">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">2개 자격증 조합 효율</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              필수 지원 자격 확보 효과와 우대·가산점 증가를 분리 표기합니다.
            </p>
          </div>
          {combos.length === 0 ? (
            <p className="py-4 text-xs text-slate-500 dark:text-slate-400">
              조합 효과를 계산할 공고 자격 요건 데이터가 부족합니다.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-100 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <th className="py-2 pr-2 text-left font-medium">조합</th>
                    <th className="py-2 px-2 text-right font-medium">필수 증가</th>
                    <th className="py-2 px-2 text-right font-medium">우대 증가</th>
                    <th className="py-2 pl-2 text-right font-medium">예상 기간</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {combos.map((c) => (
                    <tr key={c.pair.join('+')}>
                      <td className="py-2.5 pr-2 font-medium text-slate-900 dark:text-slate-100">
                        {c.pair[0]} + {c.pair[1]}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono font-semibold tabular-nums text-[#0F1D36] dark:text-blue-400">
                        +{c.newlyEligibleInstitutions}곳
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                        +{c.newlyPreferredInstitutions}건
                      </td>
                      <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-slate-500">
                        약 {c.estimatedTotalMonths}개월
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Extensible Certificate Adder */}
      <form
        onSubmit={handleAddCert}
        className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111A2E]"
      >
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">분석 자격증 항목 확장</h3>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          SQLP, AWS SAA 등 분석 대상 자격증을 직접 추가해 향후 공고 요건과 연동할 수 있습니다.
        </p>
        <div className="mt-3 flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="자격증 명칭 입력 (예: AWS Certified Solutions Architect)"
            className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as CertificateMaster['category'])}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="IT·전산">IT·전산</option>
            <option value="보안">보안</option>
            <option value="데이터">데이터</option>
            <option value="통신">통신</option>
            <option value="일반·교양">일반·교양</option>
          </select>
          <input
            type="number"
            min={1}
            max={24}
            value={newMonths}
            onChange={(e) => setNewMonths(Number(e.target.value))}
            aria-label="예상 준비 개월 수"
            className="w-24 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono tabular-nums dark:border-slate-700 dark:bg-slate-900"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-[#0F1D36] px-4 py-2 text-xs font-medium text-white hover:bg-[#1A2F54] dark:bg-blue-600 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>항목 추가</span>
          </button>
        </div>
      </form>
    </div>
  );
}
