import type {
  PublicInsideDataset,
  InstitutionSummaryView,
  JobPosting,
  AnnualSalary,
  EmployeeStatistic,
  Institution,
} from '../types/schema';
import { REFERENCE_TODAY } from '../data/demoSeed';

export function formatManwon(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '미공개';
  return `${Math.round(value).toLocaleString('ko-KR')}만원`;
}

export function formatEokManwon(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '미공개';
  const rounded = Math.round(value);
  if (rounded >= 10000) {
    const eok = Math.floor(rounded / 10000);
    const rest = rounded % 10000;
    return rest === 0 ? `${eok}억원` : `${eok}억 ${rest.toLocaleString('ko-KR')}만원`;
  }
  return `${rounded.toLocaleString('ko-KR')}만원`;
}

export function formatTenure(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '미확인';
  return `${value.toFixed(1)}년`;
}

export function formatEmployees(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '미확인';
  return `${Math.round(value).toLocaleString('ko-KR')}명`;
}

export function calcDday(closeDate: string, referenceDate: string = REFERENCE_TODAY): {
  label: string;
  diffDays: number;
} {
  if (!closeDate || closeDate === '미정' || closeDate === '상시') {
    return { label: closeDate === '상시' ? '상시채용' : '일정미정', diffDays: 999 };
  }
  const ref = new Date(`${referenceDate}T00:00:00Z`).getTime();
  const target = new Date(`${closeDate}T00:00:00Z`).getTime();
  if (Number.isNaN(target)) return { label: '일정미정', diffDays: 999 };
  const diffDays = Math.round((target - ref) / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return { label: 'D-Day', diffDays: 0 };
  if (diffDays > 0) return { label: `D-${diffDays}`, diffDays };
  return { label: `마감 (${Math.abs(diffDays)}일 전)`, diffDays };
}

export function getDistinctRegions(dataset: PublicInsideDataset): string[] {
  const set = new Set<string>();
  dataset.locations.forEach((loc) => {
    if (loc.isHeadquarters && loc.region.trim()) set.add(loc.region.trim());
  });
  return Array.from(set);
}

export function getDistinctJobFamilies(dataset: PublicInsideDataset): string[] {
  const set = new Set<string>();
  dataset.positions.forEach((pos) => {
    if (pos.jobFamily.trim()) set.add(pos.jobFamily.trim());
  });
  return Array.from(set);
}

export function getDistinctInstitutionTypes(dataset: PublicInsideDataset): string[] {
  const set = new Set<string>();
  dataset.institutions.forEach((inst) => set.add(inst.type));
  return Array.from(set);
}

export function buildInstitutionViews(dataset: PublicInsideDataset): InstitutionSummaryView[] {
  const locationMap = new Map(
    dataset.locations.filter((l) => l.isHeadquarters).map((l) => [l.institutionId, l])
  );
  const sourceMap = new Map(dataset.dataSources.map((s) => [s.id, s]));

  const salariesByInst = new Map<string, AnnualSalary[]>();
  dataset.salaries.forEach((s) => {
    const arr = salariesByInst.get(s.institutionId) ?? [];
    arr.push(s);
    salariesByInst.set(s.institutionId, arr);
  });

  const statsByInst = new Map<string, EmployeeStatistic[]>();
  dataset.employeeStats.forEach((st) => {
    const arr = statsByInst.get(st.institutionId) ?? [];
    arr.push(st);
    statsByInst.set(st.institutionId, arr);
  });

  const benefitsByInst = new Map<string, typeof dataset.benefits>();
  dataset.benefits.forEach((b) => {
    const arr = benefitsByInst.get(b.institutionId) ?? [];
    arr.push(b);
    benefitsByInst.set(b.institutionId, arr);
  });

  const postingsByInst = new Map<string, JobPosting[]>();
  dataset.postings.forEach((p) => {
    const arr = postingsByInst.get(p.institutionId) ?? [];
    arr.push(p);
    postingsByInst.set(p.institutionId, arr);
  });

  const positionsByPosting = new Map<string, typeof dataset.positions>();
  dataset.positions.forEach((pos) => {
    const arr = positionsByPosting.get(pos.postingId) ?? [];
    arr.push(pos);
    positionsByPosting.set(pos.postingId, arr);
  });

  const reqByPosting = new Map(dataset.requirements.map((r) => [r.postingId, r]));

  const stagesByPosting = new Map<string, typeof dataset.stages>();
  dataset.stages.forEach((st) => {
    const arr = stagesByPosting.get(st.postingId) ?? [];
    arr.push(st);
    stagesByPosting.set(st.postingId, arr);
  });

  return dataset.institutions.map((institution) => {
    const hqLocation = locationMap.get(institution.id) ?? {
      id: `fallback-${institution.id}`,
      institutionId: institution.id,
      region: '미분류',
      address: '주소 미등록',
      isHeadquarters: true,
    };

    const salaryHistory = (salariesByInst.get(institution.id) ?? []).slice().sort((a, b) => a.year - b.year);
    const latestSalary =
      salaryHistory[salaryHistory.length - 1] ?? {
        id: `empty-sal-${institution.id}`,
        institutionId: institution.id,
        year: 2025,
        avgSalary: 0,
        startingSalary: 0,
        performanceBonusAvg: null,
        bonusDisclosureNote: '미공개',
        itTrackStartingSalary: null,
        itTrackAvgSalary: null,
        itSalaryNote: '미공개',
        verificationStatus: 'MISSING' as const,
        dataSourceId: institution.dataSourceId,
        baseDate: institution.baseDate,
      };
    const previousSalary = salaryHistory.length >= 2 ? salaryHistory[salaryHistory.length - 2] : null;

    const statsList = (statsByInst.get(institution.id) ?? []).slice().sort((a, b) => a.year - b.year);
    const latestStats =
      statsList[statsList.length - 1] ?? {
        id: `empty-stat-${institution.id}`,
        institutionId: institution.id,
        year: 2025,
        totalEmployees: null,
        regularEmployees: null,
        avgTenureYears: null,
        newHiresCount: null,
        verificationStatus: 'MISSING' as const,
      };

    const instPostings = (postingsByInst.get(institution.id) ?? [])
      .slice()
      .sort((a, b) => b.openDate.localeCompare(a.openDate));

    const jfSet = new Set<string>();
    const reqCertSet = new Set<string>();
    const prefCertSet = new Set<string>();
    const entryYears = new Set<number>();
    let recentHiresTotal = 0;

    instPostings.forEach((p) => {
      const pPositions = positionsByPosting.get(p.id) ?? [];
      pPositions.forEach((pos) => {
        jfSet.add(pos.jobFamily);
        if (p.year >= 2022 && p.year <= 2026) {
          recentHiresTotal += pos.headcount;
        }
      });
      const hasConfirmedHeadcount = pPositions.some((pos) => pos.headcount > 0);
      if (p.hireType !== '경력' && p.year >= 2022 && p.year <= 2026 && hasConfirmedHeadcount) {
        entryYears.add(p.year);
      }
      const req = reqByPosting.get(p.id);
      if (req && p.hireType !== '경력') {
        req.requiredCertificates.forEach((c) => reqCertSet.add(c));
        req.preferredCertificates.forEach((c) => prefCertSet.add(c));
      }
    });

    const latestEntryPosting =
      instPostings.find((p) => p.hireType !== '경력' && p.employmentType === '정규직') ?? instPostings[0];
    const latestRequirement = latestEntryPosting ? (reqByPosting.get(latestEntryPosting.id) ?? null) : null;
    const latestStages = latestEntryPosting
      ? (stagesByPosting.get(latestEntryPosting.id) ?? []).slice().sort((a, b) => a.order - b.order)
      : [];

    const langObj = latestRequirement?.requiredLanguage;
    const languageSummary =
      !latestRequirement || !langObj
        ? '미확인 (공고 원문 확인)'
        : langObj.examType === '없음'
          ? '어학 무관'
          : `${langObj.examType} ${langObj.minScoreLabel}`;

    const requiresLanguage = Boolean(langObj && langObj.examType !== '없음');

    return {
      institution,
      hqLocation,
      latestSalary,
      previousSalary,
      salaryHistory,
      latestStats,
      benefits: benefitsByInst.get(institution.id) ?? [],
      dataSource: sourceMap.get(institution.dataSourceId),
      jobFamilies: Array.from(jfSet),
      postings: instPostings,
      activePostingsCount: instPostings.filter((p) => p.status === 'ACTIVE' || p.status === 'CLOSING_SOON').length,
      recentHiresTotal,
      hiringFrequencyYears: entryYears.size,
      hasEntryLevelHistory: entryYears.size > 0,
      latestRequirement,
      latestStages,
      requiredCertificatesUnion: Array.from(reqCertSet),
      preferredCertificatesUnion: Array.from(prefCertSet),
      languageSummary,
      requiresLanguage,
    };
  });
}

export function findSimilarInstitutions(
  target: InstitutionSummaryView,
  allViews: InstitutionSummaryView[],
  limit: number = 4
): Array<{ view: InstitutionSummaryView; reasons: string[]; similarityScore: number }> {
  return allViews
    .filter((v) => v.institution.id !== target.institution.id)
    .map((candidate) => {
      let score = 0;
      const reasons: string[] = [];

      if (candidate.hqLocation.region === target.hqLocation.region) {
        score += 30;
        reasons.push(`동일 지역(${candidate.hqLocation.region})`);
      }
      if (candidate.institution.type === target.institution.type) {
        score += 20;
        reasons.push(`동일 유형(${candidate.institution.type})`);
      }
      if (candidate.institution.sector === target.institution.sector) {
        score += 20;
        reasons.push(`유사 분야`);
      }

      const sharedJobs = candidate.jobFamilies.filter((jf) => target.jobFamilies.includes(jf));
      if (sharedJobs.length > 0) {
        score += Math.min(20, sharedJobs.length * 10);
        reasons.push(`공통 직렬(${sharedJobs.slice(0, 2).join('·')})`);
      }

      const salaryDiff = Math.abs(candidate.latestSalary.avgSalary - target.latestSalary.avgSalary);
      if (salaryDiff <= 500) {
        score += 20;
        reasons.push('유사 연봉대');
      } else if (salaryDiff <= 1000) {
        score += 10;
      }

      if (candidate.requiresLanguage === target.requiresLanguage && candidate.latestRequirement?.requiredLanguage && target.latestRequirement?.requiredLanguage) {
        score += 5;
      }

      return { view: candidate, reasons: reasons.slice(0, 3), similarityScore: score };
    })
    .sort((a, b) => b.similarityScore - a.similarityScore || b.view.latestSalary.avgSalary - a.view.latestSalary.avgSalary)
    .slice(0, limit);
}

export interface HiringPatternsSummary {
  yearlyHires: Array<{ year: number; totalHires: number; postingsCount: number }>;
  monthlyFrequency: Array<{ month: string; monthNum: number; count: number; hires: number }>;
  halfYearShare: Array<{ name: string; postings: number; hires: number }>;
  jobFamilyFrequency: Array<{ jobFamily: string; postings: number; hires: number }>;
  certDemandFrequency: Array<{ certificate: string; requiredCount: number; preferredCount: number }>;
  languageTrend: Array<{ year: number; noLanguageCount: number; toeicCount: number; otherCount: number; missingCount: number }>;
  institutionCycles: Array<{
    institutionId: string;
    name: string;
    region: string;
    yearsCount: number;
    yearsList: string;
    avgHiresPerPosting: number;
    commonHalf: string;
  }>;
  disclosedCompetitionRates: Array<{
    postingId: string;
    institutionName: string;
    year: number;
    title: string;
    competitionRate: number;
  }>;
  qualificationShifts: Array<{ label: string; detail: string }>;
}

export function computeHiringPatterns(dataset: PublicInsideDataset): HiringPatternsSummary {
  const years = [2022, 2023, 2024, 2025, 2026];
  const entryPostings = dataset.postings.filter((p) => p.hireType !== '경력' && p.year >= 2022 && p.year <= 2026);
  const posByPosting = new Map<string, number>();
  const jfStats = new Map<string, { postings: Set<string>; hires: number }>();

  dataset.positions.forEach((pos) => {
    posByPosting.set(pos.postingId, (posByPosting.get(pos.postingId) ?? 0) + pos.headcount);
  });

  const entryIds = new Set(entryPostings.map((p) => p.id));
  dataset.positions.forEach((pos) => {
    if (!entryIds.has(pos.postingId)) return;
    const item = jfStats.get(pos.jobFamily) ?? { postings: new Set<string>(), hires: 0 };
    item.postings.add(pos.postingId);
    item.hires += pos.headcount;
    jfStats.set(pos.jobFamily, item);
  });

  const yearlyHires = years.map((year) => {
    const yp = entryPostings.filter((p) => p.year === year);
    const totalHires = yp.reduce((sum, p) => sum + (posByPosting.get(p.id) ?? 0), 0);
    return { year, totalHires, postingsCount: yp.length };
  });

  const monthlyFrequency = Array.from({ length: 12 }, (_, idx) => {
    const m = idx + 1;
    const mp = entryPostings.filter((p) => p.month === m);
    return {
      month: `${m}월`,
      monthNum: m,
      count: mp.length,
      hires: mp.reduce((sum, p) => sum + (posByPosting.get(p.id) ?? 0), 0),
    };
  });

  const firstHalf = entryPostings.filter((p) => p.half === '상반기');
  const secondHalf = entryPostings.filter((p) => p.half === '하반기');
  const halfYearShare = [
    {
      name: '상반기',
      postings: firstHalf.length,
      hires: firstHalf.reduce((sum, p) => sum + (posByPosting.get(p.id) ?? 0), 0),
    },
    {
      name: '하반기',
      postings: secondHalf.length,
      hires: secondHalf.reduce((sum, p) => sum + (posByPosting.get(p.id) ?? 0), 0),
    },
  ];

  const jobFamilyFrequency = Array.from(jfStats.entries())
    .map(([jobFamily, val]) => ({ jobFamily, postings: val.postings.size, hires: val.hires }))
    .sort((a, b) => b.hires - a.hires);

  const reqByPosting = new Map(dataset.requirements.map((r) => [r.postingId, r]));
  const latestPostingByInst = new Map<string, JobPosting>();
  entryPostings
    .slice()
    .sort((a, b) => b.year - a.year)
    .forEach((p) => {
      if (!latestPostingByInst.has(p.institutionId)) {
        latestPostingByInst.set(p.institutionId, p);
      }
    });

  const certMap = new Map<string, { requiredCount: number; preferredCount: number }>();
  latestPostingByInst.forEach((p) => {
    const req = reqByPosting.get(p.id);
    if (!req) return;
    req.requiredCertificates.forEach((c) => {
      const curr = certMap.get(c) ?? { requiredCount: 0, preferredCount: 0 };
      curr.requiredCount += 1;
      certMap.set(c, curr);
    });
    req.preferredCertificates.forEach((c) => {
      const curr = certMap.get(c) ?? { requiredCount: 0, preferredCount: 0 };
      curr.preferredCount += 1;
      certMap.set(c, curr);
    });
  });

  const certDemandFrequency = Array.from(certMap.entries())
    .map(([certificate, counts]) => ({ certificate, ...counts }))
    .sort((a, b) => b.requiredCount + b.preferredCount - (a.requiredCount + a.preferredCount));

  const languageTrend = years.map((year) => {
    const yp = entryPostings.filter((p) => p.year === year);
    let noLanguageCount = 0;
    let toeicCount = 0;
    let otherCount = 0;
    let missingCount = 0;
    yp.forEach((p) => {
      const req = reqByPosting.get(p.id);
      if (!req || !req.requiredLanguage) {
        missingCount += 1;
      } else if (req.requiredLanguage.examType === '없음') {
        noLanguageCount += 1;
      } else if (req.requiredLanguage.examType === 'TOEIC') {
        toeicCount += 1;
      } else {
        otherCount += 1;
      }
    });
    return { year, noLanguageCount, toeicCount, otherCount, missingCount };
  });

  const locMap = new Map(dataset.locations.filter((l) => l.isHeadquarters).map((l) => [l.institutionId, l.region]));
  const instNameMap = new Map(dataset.institutions.map((i) => [i.id, i.name]));

  const institutionCycles = dataset.institutions
    .map((inst) => {
      const list = entryPostings.filter((p) => p.institutionId === inst.id);
      const uniqueYears = Array.from(new Set(list.map((p) => p.year))).sort((a, b) => a - b);
      const totalH = list.reduce((sum, p) => sum + (posByPosting.get(p.id) ?? 0), 0);
      const firstCount = list.filter((p) => p.half === '상반기').length;
      const secondCount = list.filter((p) => p.half === '하반기').length;
      const commonHalf =
        list.length === 0 ? '이력 없음' : firstCount > secondCount ? '상반기 중심' : secondCount > firstCount ? '하반기 중심' : '상·하반기 균형';
      return {
        institutionId: inst.id,
        name: inst.name,
        region: locMap.get(inst.id) ?? '미분류',
        yearsCount: uniqueYears.length,
        yearsList: uniqueYears.join(', ') || '미등록',
        avgHiresPerPosting: list.length ? Number((totalH / list.length).toFixed(1)) : 0,
        commonHalf,
      };
    })
    .sort((a, b) => b.yearsCount - a.yearsCount || b.avgHiresPerPosting - a.avgHiresPerPosting);

  const disclosedCompetitionRates = dataset.postings
    .filter((p): p is JobPosting & { competitionRate: number } => typeof p.competitionRate === 'number' && Number.isFinite(p.competitionRate))
    .map((p) => ({
      postingId: p.id,
      institutionName: instNameMap.get(p.institutionId) ?? '미상',
      year: p.year,
      title: p.title,
      competitionRate: p.competitionRate,
    }))
    .sort((a, b) => b.year - a.year || b.competitionRate - a.competitionRate);

  const noLangLatest = Array.from(latestPostingByInst.values()).filter(
    (p) => reqByPosting.get(p.id)?.requiredLanguage?.examType === '없음'
  ).length;
  const missingLangLatest = Array.from(latestPostingByInst.values()).filter(
    (p) => !reqByPosting.get(p.id)?.requiredLanguage
  ).length;

  const qualificationShifts = [
    {
      label: '자격증 요구 추세',
      detail: certDemandFrequency[0]
        ? `등록된 최신 공고 기준 가장 많이 언급되는 자격증은 "${certDemandFrequency[0].certificate}"(필수 ${certDemandFrequency[0].requiredCount}개 · 우대 ${certDemandFrequency[0].preferredCount}개 기관)입니다.`
        : '등록된 자격증 수요 데이터가 부족합니다.',
    },
    {
      label: '어학 기준 확인 현황',
      detail: `최신 공고 ${latestPostingByInst.size}개 기관 중 어학 무관 확인 ${noLangLatest}곳, 기준 미기재(원문 확인 필요) ${missingLangLatest}곳입니다.`,
    },
    {
      label: '전형 시기 및 경쟁률 공개',
      detail: `상반기 ${firstHalf.length}건 · 하반기 ${secondHalf.length}건 기록됨. 공식 경쟁률 공개 건수: ${disclosedCompetitionRates.length}건.`,
    },
  ];

  return {
    yearlyHires,
    monthlyFrequency,
    halfYearShare,
    jobFamilyFrequency,
    certDemandFrequency,
    languageTrend,
    institutionCycles,
    disclosedCompetitionRates,
    qualificationShifts,
  };
}

export function detectDataQualityIssues(dataset: PublicInsideDataset): {
  duplicates: Array<{ reason: string; names: string[] }>;
  missing: Array<{ institution: Institution; missingFields: string[] }>;
  conflicts: Institution[];
} {
  const seenNames = new Map<string, string[]>();
  dataset.institutions.forEach((inst) => {
    const normalized = inst.name.replace(/\(가상\)/g, '').replace(/\s+/g, '').toLowerCase();
    const list = seenNames.get(normalized) ?? [];
    list.push(inst.name);
    seenNames.set(normalized, list);
  });

  const duplicates = Array.from(seenNames.entries())
    .filter(([, names]) => names.length > 1)
    .map(([key, names]) => ({ reason: `기관명 유사 중복 (${key})`, names }));

  const missing: Array<{ institution: Institution; missingFields: string[] }> = [];
  dataset.institutions.forEach((inst) => {
    const fields: string[] = [];
    const latestSal = dataset.salaries
      .filter((s) => s.institutionId === inst.id)
      .sort((a, b) => b.year - a.year)[0];
    if (!latestSal) fields.push('연봉 정보 없음');
    else {
      if (latestSal.itTrackStartingSalary === null) fields.push('전산직 별도 초임 미공개');
      if (latestSal.performanceBonusAvg === null) fields.push('성과급 미공개');
    }
    const latestStat = dataset.employeeStats
      .filter((s) => s.institutionId === inst.id)
      .sort((a, b) => b.year - a.year)[0];
    if (!latestStat || latestStat.avgTenureYears === null) fields.push('평균 근속연수 미확인');
    if (!latestStat || latestStat.totalEmployees === null) fields.push('직원 수 미확인');

    const instPost = dataset.postings.find((p) => p.institutionId === inst.id && p.status !== 'CLOSED');
    if (instPost) {
      const req = dataset.requirements.find((r) => r.postingId === instPost.id);
      if (!req || req.requiredLanguage === null || req.isIncompleteInfo) {
        fields.push('어학/자격 요건 미확인');
      }
      if (instPost.closeDate === '미정') fields.push('채용 마감일 미정');
    }
    if (inst.verificationStatus === 'MISSING') fields.push('검증 상태: MISSING');
    if (fields.length > 0) missing.push({ institution: inst, missingFields: fields });
  });

  const conflicts = dataset.institutions.filter((i) => i.verificationStatus === 'CONFLICT');

  return { duplicates, missing, conflicts };
}
