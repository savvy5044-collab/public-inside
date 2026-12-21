import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  HelpCircle,
  Plus,
  Route,
  BookOpen,
  ShieldCheck,
  ArrowRight,
} from 'lucide-react';
import type {
  PublicInsideDataset,
  InstitutionSummaryView,
  UserState,
  ChecklistItem,
} from '../../types/schema';
import { evaluatePostingEligibility } from '../../lib/matching';
import { formatManwon, formatTenure, getDistinctJobFamilies } from '../../lib/analytics';
import { PageHeader, Card, SectionTitle, PrimaryButton, VerificationBadge } from '../ui/Primitives';

interface RoadmapViewProps {
  dataset: PublicInsideDataset;
  views: InstitutionSummaryView[];
  userState: UserState;
  onAddChecklistItems: (items: Omit<ChecklistItem, 'id' | 'done'>[]) => void;
  onSelectInstitution: (id: string) => void;
}

export function RoadmapView({
  dataset,
  views,
  userState,
  onAddChecklistItems,
  onSelectInstitution,
}: RoadmapViewProps) {
  const jobFamilies = useMemo(() => getDistinctJobFamilies(dataset), [dataset]);
  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    if (userState.compareIds.length > 0) return userState.compareIds.slice(0, 3);
    return views.slice(0, 2).map((v) => v.institution.id);
  });
  const [targetJobFamily, setTargetJobFamily] = useState<string>('전체');
  const [addedBanner, setAddedBanner] = useState<string>('');

  const toggleTarget = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 4) return prev;
      return [...prev, id];
    });
  };

  const roadmapPlan = useMemo(() => {
    const selectedViews = views.filter((v) => selectedIds.includes(v.institution.id));
    const reqCertSet = new Set<string>();
    const prefCertSet = new Set<string>();
    const ncsSet = new Set<string>();
    const majorSet = new Set<string>();
    const languageTargets = new Set<string>();

    const evaluations = selectedViews.map((v) => {
      const targetPosting =
        v.postings.find((p) => p.hireType !== '경력' && p.employmentType === '정규직') ?? v.postings[0];
      const evalResult = targetPosting
        ? evaluatePostingEligibility(dataset, targetPosting.id, userState.profile, userState.qualifications)
        : null;

      v.requiredCertificatesUnion.forEach((c) => reqCertSet.add(c));
      v.preferredCertificatesUnion.forEach((c) => prefCertSet.add(c));
      if (v.latestRequirement) {
        v.latestRequirement.ncsSubjects.forEach((s) => ncsSet.add(s));
        v.latestRequirement.majorSubjects.forEach((s) => majorSet.add(s));
        if (v.latestRequirement.requiredLanguage && v.latestRequirement.requiredLanguage.examType !== '없음') {
          languageTargets.add(`${v.latestRequirement.requiredLanguage.examType} ${v.latestRequirement.requiredLanguage.minScoreLabel}`);
        }
      }
      return { view: v, evalResult };
    });

    const ownedNorm = userState.qualifications.certificateNames.map((n) => n.replace(/\s+/g, '').toLowerCase());
    const isOwned = (cert: string) => {
      const target = cert.replace(/\s+/g, '').toLowerCase();
      return ownedNorm.some((o) => o === target || o.includes(target) || target.includes(o));
    };

    const missingRequiredCerts = Array.from(reqCertSet).filter((c) => !isOwned(c));
    const missingPreferredCerts = Array.from(prefCertSet).filter((c) => !isOwned(c) && !reqCertSet.has(c));

    const generatedTasks: Omit<ChecklistItem, 'id' | 'done'>[] = [];
    missingRequiredCerts.forEach((c) => {
      generatedTasks.push({ title: `[필수] ${c} 취득 준비`, category: '자격증' });
    });
    Array.from(languageTargets).forEach((l) => {
      generatedTasks.push({ title: `[어학] ${l} 성적 확보`, category: '어학' });
    });
    missingPreferredCerts.slice(0, 4).forEach((c) => {
      generatedTasks.push({ title: `[우대] ${c} 가산점 검토`, category: '자격증' });
    });
    if (ncsSet.size > 0) {
      generatedTasks.push({
        title: `[NCS] ${Array.from(ncsSet).slice(0, 4).join('·')} 모듈 집중 풀이`,
        category: 'NCS·전공',
      });
    }
    if (majorSet.size > 0) {
      generatedTasks.push({
        title: `[전공] ${Array.from(majorSet).slice(0, 4).join('·')} 기출 정리`,
        category: 'NCS·전공',
      });
    }
    if (selectedViews.length > 0) {
      generatedTasks.push({
        title: `[서류] ${selectedViews.map((v) => v.institution.name).join(', ')} 직무기술서·자소서 초안 작성`,
        category: '서류·자소서',
      });
      generatedTasks.push({
        title: `[면접] 직무·인성 및 디지털 공공현안 답변 정리`,
        category: '면접',
      });
    }

    return {
      selectedViews,
      evaluations,
      missingRequiredCerts,
      missingPreferredCerts,
      ncsList: Array.from(ncsSet),
      majorList: Array.from(majorSet),
      languageTargets: Array.from(languageTargets),
      generatedTasks,
    };
  }, [dataset, selectedIds, userState.profile, userState.qualifications, views]);

  const handlePushChecklist = () => {
    const existing = new Set(userState.checklist.map((c) => c.title));
    const uniqueNew = roadmapPlan.generatedTasks.filter((t) => !existing.has(t.title));
    if (uniqueNew.length === 0) {
      setAddedBanner('생성된 항목이 이미 내 체크리스트에 모두 추가되어 있습니다.');
      return;
    }
    onAddChecklistItems(uniqueNew);
    setAddedBanner(`${uniqueNew.length}개 항목을 내 페이지 체크리스트에 추가했습니다.`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="분석 · 전략"
        title="취업 준비 로드맵 생성기"
        description="목표 기관(최대 4곳)을 선택하면 현재 스펙과 공고 요건을 대조해 자격증·어학·NCS·전공 실행 계획을 자동 구성합니다."
        actions={
          <PrimaryButton
            onClick={handlePushChecklist}
            disabled={roadmapPlan.generatedTasks.length === 0}
          >
            <Plus className="h-4 w-4" />
            <span>체크리스트에 일괄 추가</span>
          </PrimaryButton>
        }
      />

      {addedBanner && (
        <div className="flex items-center justify-between rounded-lg border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-sm text-blue-900 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-200">
          <span>{addedBanner}</span>
          <button
            type="button"
            onClick={() => setAddedBanner('')}
            className="text-xs font-medium underline underline-offset-2"
          >
            닫기
          </button>
        </div>
      )}

      {/* Target selector */}
      <Card>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <SectionTitle title="1. 목표 기관 선택 (최대 4곳)" subtitle={`현재 선택: ${selectedIds.length} / 4곳`} />
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="roadmap-jf" className="text-xs font-medium text-slate-500 dark:text-slate-400">
              관심 직렬
            </label>
            <select
              id="roadmap-jf"
              value={targetJobFamily}
              onChange={(e) => setTargetJobFamily(e.target.value)}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              <option value="전체">전체 직렬</option>
              {jobFamilies.map((jf) => (
                <option key={jf} value={jf}>
                  {jf}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {views
            .filter((v) => targetJobFamily === '전체' || v.jobFamilies.includes(targetJobFamily))
            .map((v) => {
              const active = selectedIds.includes(v.institution.id);
              const disabled = !active && selectedIds.length >= 4;
              return (
                <button
                  key={v.institution.id}
                  type="button"
                  onClick={() => toggleTarget(v.institution.id)}
                  disabled={disabled}
                  className={`flex items-center justify-between rounded-lg border px-3 py-2.5 text-left transition-colors ${
                    active
                      ? 'border-blue-500 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40'
                      : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/60'
                  } ${disabled ? 'cursor-not-allowed opacity-45' : ''}`}
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                      {v.institution.name}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {v.hqLocation.region} · {formatManwon(v.latestSalary.avgSalary)}
                    </div>
                  </div>
                  <div
                    className={`ml-2 h-4 w-4 shrink-0 rounded border ${
                      active
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-300 dark:border-slate-600'
                    } flex items-center justify-center`}
                  >
                    {active && <CheckCircle2 className="h-3.5 w-3.5" />}
                  </div>
                </button>
              );
            })}
        </div>
      </Card>

      {/* Gap Matrix */}
      {roadmapPlan.selectedViews.length === 0 ? (
        <Card>
          <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
            위에서 목표 기관을 1곳 이상 선택하면 맞춤형 취업 로드맵이 생성됩니다.
          </div>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {roadmapPlan.evaluations.map(({ view, evalResult }) => (
              <Card key={view.institution.id}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <button
                      type="button"
                      onClick={() => onSelectInstitution(view.institution.id)}
                      className="text-base font-semibold text-slate-900 hover:text-blue-600 dark:text-slate-100 dark:hover:text-blue-400"
                    >
                      {view.institution.name}
                    </button>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {view.hqLocation.region} · {view.institution.type} · 평균연봉{' '}
                      <span className="font-mono tabular-nums">{formatManwon(view.latestSalary.avgSalary)}</span> · 근속{' '}
                      <span className="font-mono tabular-nums">{formatTenure(view.latestStats.avgTenureYears)}</span>
                    </div>
                  </div>
                  <VerificationBadge status={view.institution.verificationStatus} />
                </div>

                {evalResult && (
                  <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      {evalResult.status === '지원 조건 충족' && (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span className="text-emerald-700 dark:text-emerald-400">지원 조건 충족</span>
                        </>
                      )}
                      {evalResult.status === '추가 준비 필요' && (
                        <>
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                          <span className="text-amber-700 dark:text-amber-400">추가 준비 필요</span>
                        </>
                      )}
                      {evalResult.status === '정보 부족으로 판단 불가' && (
                        <>
                          <HelpCircle className="h-3.5 w-3.5 text-slate-500" />
                          <span className="text-slate-600 dark:text-slate-300">정보 부족으로 판단 불가</span>
                        </>
                      )}
                      {evalResult.status === '지원 불가' && (
                        <>
                          <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
                          <span className="text-rose-700 dark:text-rose-400">지원 불가</span>
                        </>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">{evalResult.explanation}</p>
                  </div>
                )}
              </Card>
            ))}
          </div>

          {/* 3-Step Execution Plan */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Card>
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <ShieldCheck className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <span>STEP 1 · 자격증 & 어학</span>
              </div>
              <div className="mt-3 space-y-2.5 text-xs">
                <div>
                  <div className="font-medium text-slate-500 dark:text-slate-400">미보유 필수 자격증</div>
                  <div className="mt-1 text-slate-800 dark:text-slate-200">
                    {roadmapPlan.missingRequiredCerts.length > 0
                      ? roadmapPlan.missingRequiredCerts.join(', ')
                      : '확인된 필수 자격증 공백 없음 (원문 기준 재확인 권장)'}
                  </div>
                </div>
                <div>
                  <div className="font-medium text-slate-500 dark:text-slate-400">어학 기준</div>
                  <div className="mt-1 text-slate-800 dark:text-slate-200">
                    {roadmapPlan.languageTargets.length > 0
                      ? roadmapPlan.languageTargets.join(' · ')
                      : '등록된 어학 커트라인 없음 (미기재 또는 어학 무관)'}
                  </div>
                </div>
                <div>
                  <div className="font-medium text-slate-500 dark:text-slate-400">우대·가산점 자격증</div>
                  <div className="mt-1 text-slate-800 dark:text-slate-200">
                    {roadmapPlan.missingPreferredCerts.length > 0
                      ? roadmapPlan.missingPreferredCerts.join(', ')
                      : '추가 우대 항목 없음'}
                  </div>
                </div>
              </div>
            </Card>

            <Card>
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <BookOpen className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <span>STEP 2 · NCS & 전공 필기</span>
              </div>
              <div className="mt-3 space-y-2.5 text-xs">
                <div>
                  <div className="font-medium text-slate-500 dark:text-slate-400">NCS 직업기초능력 영역</div>
                  <div className="mt-1 text-slate-800 dark:text-slate-200">
                    {roadmapPlan.ncsList.length > 0
                      ? roadmapPlan.ncsList.join(' · ')
                      : '공고문 내 NCS 영역 미기재 (채용 원문 확인 필요)'}
                  </div>
                </div>
                <div>
                  <div className="font-medium text-slate-500 dark:text-slate-400">전공시험 범위</div>
                  <div className="mt-1 text-slate-800 dark:text-slate-200">
                    {roadmapPlan.majorList.length > 0
                      ? roadmapPlan.majorList.join(' · ')
                      : '공고문 내 전공 과목 미기재 (직무기술서 확인 필요)'}
                  </div>
                </div>
              </div>
            </Card>

            <Card>
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <Route className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <span>STEP 3 · 서류 & 면접</span>
              </div>
              <ul className="mt-3 space-y-2 text-xs text-slate-700 dark:text-slate-300">
                <li className="flex items-start gap-1.5">
                  <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <span>선택 기관 최신 직무기술서 KSA(지식·기술·태도) 키워드 정리</span>
                </li>
                <li className="flex items-start gap-1.5">
                  <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <span>블라인드 원칙 준수 경험·프로젝트 기술서 작성</span>
                </li>
                <li className="flex items-start gap-1.5">
                  <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <span>기관별 주요 정보시스템·보안·디지털 전환 이슈 요약</span>
                </li>
              </ul>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
