import React, { useMemo, useState } from 'react';
import { Plus, Trash2, Check, X, HelpCircle } from 'lucide-react';
import type {
  PublicInsideDataset,
  UserProfile,
  UserQualification,
  MatchEvaluation,
  MatchStatus,
  EducationLevel,
} from '../../types/schema';
import { getDistinctJobFamilies, getDistinctRegions } from '../../lib/analytics';
import { MatchStatusText } from '../ui/Primitives';

interface SpecMatchingViewProps {
  dataset: PublicInsideDataset;
  profile: UserProfile;
  qualifications: UserQualification;
  matchResults: MatchEvaluation[];
  onSaveSpec: (profile: UserProfile, qualifications: UserQualification) => void;
  onSelectInstitution: (id: string) => void;
}

export function SpecMatchingView({
  dataset,
  profile,
  qualifications,
  matchResults,
  onSaveSpec,
  onSelectInstitution,
}: SpecMatchingViewProps) {
  const regions = useMemo(() => getDistinctRegions(dataset), [dataset]);
  const jobFamilies = useMemo(() => getDistinctJobFamilies(dataset), [dataset]);
  const nonLangCerts = useMemo(
    () => dataset.certificates.filter((c) => !c.isLanguageExam),
    [dataset.certificates]
  );

  const [draftProfile, setDraftProfile] = useState<UserProfile>(profile);
  const [draftQual, setDraftQual] = useState<UserQualification>(qualifications);
  const [newExamType, setNewExamType] = useState('TOEIC');
  const [newScore, setNewScore] = useState('800');
  const [newExpires, setNewExpires] = useState('2028-06-30');
  const [savedNotice, setSavedNotice] = useState(false);

  const [statusFilter, setStatusFilter] = useState<'전체' | MatchStatus>('전체');

  const toggleRegion = (reg: string) => {
    setDraftProfile((prev) => ({
      ...prev,
      preferredRegions: prev.preferredRegions.includes(reg)
        ? prev.preferredRegions.filter((r) => r !== reg)
        : [...prev.preferredRegions, reg],
    }));
  };

  const toggleJobFamily = (jf: string) => {
    setDraftProfile((prev) => ({
      ...prev,
      preferredJobFamilies: prev.preferredJobFamilies.includes(jf)
        ? prev.preferredJobFamilies.filter((j) => j !== jf)
        : [...prev.preferredJobFamilies, jf],
    }));
  };

  const toggleCert = (certName: string) => {
    setDraftQual((prev) => ({
      ...prev,
      certificateNames: prev.certificateNames.includes(certName)
        ? prev.certificateNames.filter((c) => c !== certName)
        : [...prev.certificateNames, certName],
    }));
  };

  const addLanguage = () => {
    const clean = newScore.trim();
    if (!clean) return;
    const numeric = newExamType === 'TOEIC' || newExamType === 'TEPS'
      ? Number(clean.replace(/[^\d]/g, '')) || null
      : null;
    setDraftQual((prev) => ({
      ...prev,
      languages: [
        ...prev.languages,
        {
          id: `lang-${Date.now()}`,
          examType: newExamType,
          scoreLabel: numeric !== null ? `${numeric}점` : clean,
          numericScore: numeric,
          expiresAt: newExpires,
        },
      ],
    }));
  };

  const removeLanguage = (id: string) => {
    setDraftQual((prev) => ({
      ...prev,
      languages: prev.languages.filter((l) => l.id !== id),
    }));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveSpec(
      { ...draftProfile, updatedAt: new Date().toISOString().slice(0, 10) },
      draftQual
    );
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  const counts = useMemo(() => {
    const map: Record<MatchStatus, number> = {
      '지원 조건 충족': 0,
      '추가 준비 필요': 0,
      '지원 불가': 0,
      '정보 부족으로 판단 불가': 0,
    };
    matchResults.forEach((m) => {
      map[m.status] += 1;
    });
    return map;
  }, [matchResults]);

  const displayed = useMemo(
    () =>
      statusFilter === '전체'
        ? matchResults
        : matchResults.filter((m) => m.status === statusFilter),
    [matchResults, statusFilter]
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          개인 스펙 매칭
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          입력한 스펙을 실제 채용공고의 필수·우대 조건과 규칙 기반 코드로 대조합니다.
          지원 조건 충족 여부는 합격 확률이 아닙니다.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Spec Form */}
        <form
          onSubmit={handleSave}
          className="xl:col-span-5 rounded-xl border border-slate-200 bg-white p-5 space-y-5 dark:border-slate-800 dark:bg-[#111A2E]"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">내 스펙 입력</h2>
            {savedNotice && (
              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                저장 및 재분석 완료
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="font-medium text-slate-700 dark:text-slate-300">최종 학력</span>
              <select
                value={draftProfile.education}
                onChange={(e) => setDraftProfile({ ...draftProfile, education: e.target.value as EducationLevel })}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value="학력무관">고졸 / 학력무관</option>
                <option value="전문학사">전문학사</option>
                <option value="학사">학사</option>
                <option value="석사">석사</option>
                <option value="박사">박사</option>
              </select>
            </label>

            <label className="space-y-1">
              <span className="font-medium text-slate-700 dark:text-slate-300">전공</span>
              <input
                type="text"
                value={draftProfile.major}
                onChange={(e) => setDraftProfile({ ...draftProfile, major: e.target.value })}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="space-y-1">
              <span className="font-medium text-slate-700 dark:text-slate-300">희망 신입 초임 (만원)</span>
              <input
                type="number"
                min={0}
                step={100}
                value={draftProfile.desiredMinSalary}
                onChange={(e) => setDraftProfile({ ...draftProfile, desiredMinSalary: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 font-mono tabular-nums text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </label>

            <div className="space-y-1">
              <span className="block font-medium text-slate-700 dark:text-slate-300">경력 여부</span>
              <div className="flex items-center gap-2 pt-1.5">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draftProfile.hasExperience}
                    onChange={(e) =>
                      setDraftProfile({
                        ...draftProfile,
                        hasExperience: e.target.checked,
                        experienceYears: e.target.checked ? Math.max(1, draftProfile.experienceYears) : 0,
                      })
                    }
                    className="h-4 w-4 rounded accent-blue-600"
                  />
                  <span>경력 보유</span>
                </label>
                {draftProfile.hasExperience && (
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={draftProfile.experienceYears}
                    onChange={(e) => setDraftProfile({ ...draftProfile, experienceYears: Number(e.target.value) })}
                    className="w-16 rounded border border-slate-200 px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                    aria-label="경력 연수"
                  />
                )}
              </div>
            </div>
          </div>

          <div className="space-y-2 text-xs">
            <span className="block font-medium text-slate-700 dark:text-slate-300">보유 자격증</span>
            <div className="grid grid-cols-2 gap-1.5">
              {nonLangCerts.map((cert) => {
                const checked = draftQual.certificateNames.includes(cert.name);
                return (
                  <button
                    key={cert.id}
                    type="button"
                    onClick={() => toggleCert(cert.name)}
                    className={`rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                      checked
                        ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                    }`}
                  >
                    {cert.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2 text-xs">
            <span className="block font-medium text-slate-700 dark:text-slate-300">어학 성적 및 유효기간</span>
            {draftQual.languages.map((l) => (
              <div
                key={l.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700"
              >
                <div className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                  {l.examType} {l.scoreLabel} <span className="text-slate-400">· 만료 {l.expiresAt}</span>
                </div>
                <button
                  type="button"
                  onClick={() => removeLanguage(l.id)}
                  aria-label="어학 성적 삭제"
                  className="text-slate-400 hover:text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            <div className="grid grid-cols-12 gap-1.5">
              <select
                value={newExamType}
                onChange={(e) => setNewExamType(e.target.value)}
                className="col-span-4 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="TOEIC">TOEIC</option>
                <option value="OPIC">OPIC</option>
                <option value="TOEIC Speaking">TOEIC Spk</option>
                <option value="TEPS">TEPS</option>
              </select>
              <input
                type="text"
                value={newScore}
                onChange={(e) => setNewScore(e.target.value)}
                placeholder="점수/등급"
                className="col-span-3 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 dark:border-slate-700 dark:bg-slate-900"
              />
              <input
                type="date"
                value={newExpires}
                onChange={(e) => setNewExpires(e.target.value)}
                className="col-span-3 rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-900"
              />
              <button
                type="button"
                onClick={addLanguage}
                aria-label="어학 성적 추가"
                className="col-span-2 inline-flex items-center justify-center rounded-lg bg-slate-800 text-white hover:bg-slate-700 dark:bg-slate-700"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="space-y-2 text-xs">
            <span className="block font-medium text-slate-700 dark:text-slate-300">희망 지역</span>
            <div className="flex flex-wrap gap-1.5">
              {regions.map((reg) => {
                const active = draftProfile.preferredRegions.includes(reg);
                return (
                  <button
                    key={reg}
                    type="button"
                    onClick={() => toggleRegion(reg)}
                    className={`rounded-lg border px-3 py-1.5 font-medium transition-colors ${
                      active
                        ? 'border-[#0F1D36] bg-[#0F1D36] text-white dark:border-blue-600 dark:bg-blue-600'
                        : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {reg}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2 text-xs">
            <span className="block font-medium text-slate-700 dark:text-slate-300">희망 직렬</span>
            <div className="flex flex-wrap gap-1.5">
              {jobFamilies.map((jf) => {
                const active = draftProfile.preferredJobFamilies.includes(jf);
                return (
                  <button
                    key={jf}
                    type="button"
                    onClick={() => toggleJobFamily(jf)}
                    className={`rounded-lg border px-3 py-1.5 font-medium transition-colors ${
                      active
                        ? 'border-[#0F1D36] bg-[#0F1D36] text-white dark:border-blue-600 dark:bg-blue-600'
                        : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {jf}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            className="w-full rounded-lg bg-[#0F1D36] py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#1A2F54] dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            스펙 저장 및 조건 재매칭
          </button>
        </form>

        {/* Results Pane */}
        <div className="xl:col-span-7 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {([
              '지원 조건 충족',
              '추가 준비 필요',
              '지원 불가',
              '정보 부족으로 판단 불가',
            ] as MatchStatus[]).map((st) => {
              const active = statusFilter === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(active ? '전체' : st)}
                  className={`rounded-xl border p-3.5 text-left transition-colors ${
                    active
                      ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40'
                      : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-[#111A2E]'
                  }`}
                >
                  <MatchStatusText status={st} />
                  <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                    {counts[st]}건
                  </div>
                </button>
              );
            })}
          </div>

          <div className="space-y-3">
            {displayed.map((m) => (
              <article
                key={m.posting.id}
                className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-[#111A2E]"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <MatchStatusText status={m.status} />
                      <span>·</span>
                      <span>{m.region}</span>
                      <span>·</span>
                      <span>{m.posting.hireType} / {m.posting.employmentType}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectInstitution(m.institution.id)}
                      className="mt-0.5 text-left text-base font-semibold text-slate-900 hover:text-blue-700 dark:text-white dark:hover:text-blue-400"
                    >
                      {m.institution.name}
                    </button>
                    <p className="text-xs text-slate-600 dark:text-slate-400">{m.posting.title}</p>
                  </div>
                </div>

                <p className="text-xs text-slate-700 dark:text-slate-300">{m.explanation}</p>

                {/* Mandatory Conditions */}
                <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-2">
                    필수 지원 조건
                  </div>
                  <ul className="space-y-1.5 text-xs">
                    {m.mandatoryGaps.map((g, idx) => (
                      <li key={idx} className="flex items-start justify-between gap-3">
                        <span className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                          {g.met === true ? (
                            <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                          ) : g.met === false ? (
                            <X className="h-3.5 w-3.5 text-rose-600 shrink-0" />
                          ) : (
                            <HelpCircle className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          )}
                          <span className="font-medium">{g.label}:</span>
                          <span className="text-slate-500 dark:text-slate-400">{g.required}</span>
                        </span>
                        <span
                          className={`text-right shrink-0 ${
                            g.met === true
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : g.met === false
                                ? 'text-rose-700 dark:text-rose-400'
                                : 'text-slate-500'
                          }`}
                        >
                          {g.actual}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Preferred Conditions (Strictly Separated) */}
                <div className="border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                    우대·가산점 조건 (필수와 별도)
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-600 dark:text-slate-400">
                    <span>
                      보유 일치:{' '}
                      <strong className="font-medium text-emerald-700 dark:text-emerald-400">
                        {m.preferredMatches.length > 0 ? m.preferredMatches.join(', ') : '없음'}
                      </strong>
                    </span>
                    <span>
                      추가 확보 가능:{' '}
                      <strong className="font-medium text-slate-800 dark:text-slate-200">
                        {m.preferredMissing.length > 0 ? m.preferredMissing.join(', ') : '없음'}
                      </strong>
                    </span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
