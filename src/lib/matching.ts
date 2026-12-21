import type {
  PublicInsideDataset,
  UserProfile,
  UserQualification,
  MatchEvaluation,
  MatchStatus,
  RequirementGapItem,
  CertificateRoiItem,
  EducationLevel,
  JobRequirement,
  UserLanguageScore,
} from '../types/schema';
import { REFERENCE_TODAY } from '../data/demoSeed';

const EDU_RANK: Record<EducationLevel, number> = {
  학력무관: 0,
  전문학사: 1,
  학사: 2,
  석사: 3,
  박사: 4,
};

function isLanguageValid(score: UserLanguageScore, referenceDate: string = REFERENCE_TODAY): boolean {
  if (!score.expiresAt) return true;
  return score.expiresAt >= referenceDate;
}

function normalizeCertName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, '');
}

function hasCertificate(ownedCerts: string[], requiredCert: string): boolean {
  const target = normalizeCertName(requiredCert);
  return ownedCerts.some((c) => {
    const owned = normalizeCertName(c);
    return owned === target || owned.includes(target) || target.includes(owned);
  });
}

function checkLanguageRequirement(
  req: JobRequirement,
  languages: UserLanguageScore[]
): { met: boolean | null; actualLabel: string; requiredLabel: string; isExpiredIssue: boolean } {
  if (!req.requiredLanguage || req.isIncompleteInfo) {
    return {
      met: null,
      actualLabel: languages.length > 0 ? languages.map((l) => `${l.examType} ${l.scoreLabel}`).join(', ') : '미보유',
      requiredLabel: '공고문 기준 미기재',
      isExpiredIssue: false,
    };
  }

  if (req.requiredLanguage.examType === '없음') {
    return {
      met: true,
      actualLabel: languages.length > 0 ? languages.map((l) => `${l.examType} ${l.scoreLabel}`).join(', ') : '미보유',
      requiredLabel: '어학 조건 없음',
      isExpiredIssue: false,
    };
  }

  const reqExam = req.requiredLanguage.examType.toUpperCase();
  const minScore = req.requiredLanguage.minNumericScore;
  const requiredLabel = `${req.requiredLanguage.examType} ${req.requiredLanguage.minScoreLabel}`;

  const matchingExamAll = languages.filter((l) => l.examType.toUpperCase().includes(reqExam) || reqExam.includes(l.examType.toUpperCase()));
  const validMatching = matchingExamAll.filter((l) => isLanguageValid(l));

  if (matchingExamAll.length > 0 && validMatching.length === 0) {
    return {
      met: false,
      actualLabel: `${matchingExamAll[0].examType} ${matchingExamAll[0].scoreLabel} (유효기간 만료)`,
      requiredLabel,
      isExpiredIssue: true,
    };
  }

  // Also check accepted speaking alternative for simple OPIC/TOEIC comparison
  const opicOrder = ['NL', 'NM', 'NH', 'IL', 'IM1', 'IM2', 'IM3', 'IH', 'AL'];
  if (reqExam === 'OPIC') {
    const reqLevel = opicOrder.findIndex((lvl) => req.requiredLanguage!.minScoreLabel.toUpperCase().includes(lvl));
    const userOpic = validMatching[0];
    if (!userOpic) {
      return { met: false, actualLabel: 'OPIC 유효 성적 없음', requiredLabel, isExpiredIssue: false };
    }
    const userLevel = opicOrder.findIndex((lvl) => userOpic.scoreLabel.toUpperCase().includes(lvl));
    if (userLevel === -1 || reqLevel === -1) {
      return { met: null, actualLabel: `${userOpic.examType} ${userOpic.scoreLabel}`, requiredLabel, isExpiredIssue: false };
    }
    return {
      met: userLevel >= reqLevel,
      actualLabel: `${userOpic.examType} ${userOpic.scoreLabel}`,
      requiredLabel,
      isExpiredIssue: false,
    };
  }

  if (validMatching.length === 0) {
    const otherValid = languages.filter((l) => isLanguageValid(l));
    return {
      met: false,
      actualLabel: otherValid.length > 0 ? otherValid.map((l) => `${l.examType} ${l.scoreLabel}`).join(', ') : '유효 성적 없음',
      requiredLabel,
      isExpiredIssue: false,
    };
  }

  const bestScore = Math.max(...validMatching.map((l) => l.numericScore ?? 0));
  if (minScore !== null) {
    return {
      met: bestScore >= minScore,
      actualLabel: `${validMatching[0].examType} ${bestScore}점`,
      requiredLabel,
      isExpiredIssue: false,
    };
  }

  return {
    met: true,
    actualLabel: `${validMatching[0].examType} ${validMatching[0].scoreLabel}`,
    requiredLabel,
    isExpiredIssue: false,
  };
}

/**
 * Deterministic eligibility evaluation — NEVER computes fake admission probability.
 */
export function evaluatePostingEligibility(
  dataset: PublicInsideDataset,
  postingId: string,
  profile: UserProfile,
  qualifications: UserQualification
): MatchEvaluation | null {
  const posting = dataset.postings.find((p) => p.id === postingId);
  if (!posting) return null;
  const institution = dataset.institutions.find((i) => i.id === posting.institutionId);
  if (!institution) return null;
  const region =
    dataset.locations.find((l) => l.institutionId === institution.id && l.isHeadquarters)?.region ?? '미분류';
  const jobFamilies = Array.from(
    new Set(dataset.positions.filter((pos) => pos.postingId === posting.id).map((pos) => pos.jobFamily))
  );
  const req = dataset.requirements.find((r) => r.postingId === posting.id);

  if (!req) {
    return {
      posting,
      institution,
      region,
      jobFamilies,
      status: '정보 부족으로 판단 불가',
      mandatoryGaps: [
        {
          category: '데이터',
          label: '지원자격 데이터',
          required: '공고 요건 필요',
          actual: '미등록',
          met: null,
        },
      ],
      preferredMatches: [],
      preferredMissing: [],
      explanation: '채용공고의 세부 지원자격 정보가 등록되어 있지 않아 판단할 수 없습니다.',
    };
  }

  const mandatoryGaps: RequirementGapItem[] = [];

  // 1. Education check (hard requirement)
  const eduMet = EDU_RANK[profile.education] >= EDU_RANK[req.educationRequired];
  mandatoryGaps.push({
    category: '학력',
    label: '최종 학력',
    required: req.educationRequired === '학력무관' ? '학력무관' : `${req.educationRequired} 이상`,
    actual: profile.education,
    met: eduMet,
  });

  // 2. Experience check (hard requirement if career-only)
  const expMet = !req.requiresExperience || (profile.hasExperience && profile.experienceYears > 0);
  if (req.requiresExperience) {
    mandatoryGaps.push({
      category: '경력',
      label: '경력 요건',
      required: '경력직 전용 (실무 경력 필수)',
      actual: profile.hasExperience ? `경력 ${profile.experienceYears}년` : '신입 (경력 없음)',
      met: expMet,
    });
  }

  // 3. Required certificates check
  let certMet: boolean = true;
  if (req.requiredCertificates.length > 0) {
    if (req.requiredCertificateMode === 'ALL') {
      const missingCerts = req.requiredCertificates.filter((c) => !hasCertificate(qualifications.certificateNames, c));
      certMet = missingCerts.length === 0;
      mandatoryGaps.push({
        category: '자격증',
        label: '필수 자격증 (모두 충족)',
        required: req.requiredCertificates.join(' + '),
        actual: certMet ? '모두 보유' : `미보유: ${missingCerts.join(', ')}`,
        met: certMet,
      });
    } else {
      const matched = req.requiredCertificates.filter((c) => hasCertificate(qualifications.certificateNames, c));
      certMet = matched.length > 0;
      mandatoryGaps.push({
        category: '자격증',
        label: '필수 자격증 (1개 이상)',
        required: req.requiredCertificates.join(' 또는 '),
        actual: certMet ? `보유: ${matched.join(', ')}` : '해당 자격증 미보유',
        met: certMet,
      });
    }
  } else {
    mandatoryGaps.push({
      category: '자격증',
      label: '필수 자격증',
      required: '필수 자격증 없음',
      actual: qualifications.certificateNames.length > 0 ? `${qualifications.certificateNames.length}개 보유` : '미보유',
      met: true,
    });
  }

  // 4. Language check
  const langResult = checkLanguageRequirement(req, qualifications.languages);
  mandatoryGaps.push({
    category: '어학',
    label: '어학 기준',
    required: langResult.requiredLabel,
    actual: langResult.actualLabel,
    met: langResult.met,
  });

  // 5. Preferred items (strictly separated from mandatory)
  const preferredMatches = req.preferredCertificates.filter((c) => hasCertificate(qualifications.certificateNames, c));
  const preferredMissing = req.preferredCertificates.filter((c) => !hasCertificate(qualifications.certificateNames, c));

  // Classify strictly into 4 required states
  let status: MatchStatus;
  let explanation: string;

  const hardIneligible = !eduMet || !expMet;
  const hasUnknown = req.isIncompleteInfo || langResult.met === null;
  const prepNeeded = !certMet || langResult.met === false;

  if (hardIneligible) {
    status = '지원 불가';
    explanation = !eduMet
      ? `요구 학력(${req.educationRequired} 이상)을 충족하지 못했습니다.`
      : '경력직 전용 공고로 신입 지원 대상이 아닙니다.';
  } else if (hasUnknown) {
    status = '정보 부족으로 판단 불가';
    explanation = req.notes ?? '공고문 내 일부 필수 기준(어학 등)이 누락되어 원문 확인이 필요합니다.';
  } else if (prepNeeded) {
    status = '추가 준비 필요';
    const reasons: string[] = [];
    if (!certMet) reasons.push(`필수 자격증(${req.requiredCertificates.join(req.requiredCertificateMode === 'ALL' ? '·' : ' 또는 ')})`);
    if (langResult.met === false) reasons.push(`어학(${langResult.requiredLabel}${langResult.isExpiredIssue ? ', 유효기간 만료' : ''})`);
    explanation = `${reasons.join(' 및 ')} 충족 시 지원 자격이 확보됩니다.`;
  } else {
    status = '지원 조건 충족';
    explanation = '명시된 필수 학력·자격증·어학 조건을 모두 충족합니다. (합격 확률이 아닌 지원 가능 여부 기준)';
  }

  return {
    posting,
    institution,
    region,
    jobFamilies,
    status,
    mandatoryGaps,
    preferredMatches,
    preferredMissing,
    explanation,
  };
}

/**
 * Evaluates all current / latest entry-level postings (excludes historical CLOSED duplicates per institution
 * unless specifically requested) so users see clean, non-double-counted matching results.
 */
export function evaluateAllLatestPostings(
  dataset: PublicInsideDataset,
  profile: UserProfile,
  qualifications: UserQualification,
  options?: { includeClosed?: boolean; preferredRegionsOnly?: boolean }
): MatchEvaluation[] {
  const results: MatchEvaluation[] = [];
  const activePostings = dataset.postings.filter((p) => {
    if (!options?.includeClosed && p.status === 'CLOSED') return false;
    return true;
  });

  // Deduplicate: keep all active/closing/upcoming postings; if includeClosed, keep latest per inst
  const seenKey = new Set<string>();
  const targetPostings = activePostings
    .slice()
    .sort((a, b) => b.openDate.localeCompare(a.openDate))
    .filter((p) => {
      const key = options?.includeClosed ? `${p.institutionId}-${p.employmentType}` : p.id;
      if (seenKey.has(key)) return false;
      seenKey.add(key);
      return true;
    });

  targetPostings.forEach((p) => {
    const evalItem = evaluatePostingEligibility(dataset, p.id, profile, qualifications);
    if (!evalItem) return;
    if (options?.preferredRegionsOnly && profile.preferredRegions.length > 0) {
      if (!profile.preferredRegions.includes(evalItem.region)) return;
    }
    results.push(evalItem);
  });

  const statusOrder: Record<MatchStatus, number> = {
    '지원 조건 충족': 0,
    '추가 준비 필요': 1,
    '정보 부족으로 판단 불가': 2,
    '지원 불가': 3,
  };

  return results.sort((a, b) => statusOrder[a.status] - statusOrder[b.status]);
}

/**
 * Certificate Efficiency / ROI Analyzer
 * Separately calculates mandatory eligibility gain vs preferred/bonus gain.
 */
export function analyzeCertificateRoi(
  dataset: PublicInsideDataset,
  profile: UserProfile,
  qualifications: UserQualification
): CertificateRoiItem[] {
  // Use latest entry-level regular posting per institution to avoid historical double counting
  const latestPostingPerInst = new Map<string, string>();
  dataset.postings
    .filter((p) => p.hireType !== '경력' && p.employmentType === '정규직')
    .sort((a, b) => b.year - a.year || b.openDate.localeCompare(a.openDate))
    .forEach((p) => {
      if (!latestPostingPerInst.has(p.institutionId)) {
        latestPostingPerInst.set(p.institutionId, p.id);
      }
    });

  const targetPostingIds = Array.from(latestPostingPerInst.values());

  // Baseline evaluation with current user qualifications
  const baselineByPosting = new Map<string, MatchEvaluation>();
  targetPostingIds.forEach((pid) => {
    const ev = evaluatePostingEligibility(dataset, pid, profile, qualifications);
    if (ev) baselineByPosting.set(pid, ev);
  });

  return dataset.certificates.map((cert) => {
    const isLangCert = cert.isLanguageExam;
    const isToeic700 = cert.name.includes('TOEIC');
    const isOpicIm2 = cert.name.includes('OPIC');

    const alreadyOwned = isLangCert
      ? qualifications.languages.some((l) => {
          if (!isLanguageValid(l)) return false;
          if (isToeic700) return l.examType.toUpperCase().includes('TOEIC') && (l.numericScore ?? 0) >= 700;
          if (isOpicIm2) {
            const ord = ['NL', 'NM', 'NH', 'IL', 'IM1', 'IM2', 'IM3', 'IH', 'AL'];
            return l.examType.toUpperCase().includes('OPIC') && ord.findIndex((o) => l.scoreLabel.toUpperCase().includes(o)) >= 4;
          }
          return false;
        })
      : hasCertificate(qualifications.certificateNames, cert.name);

    const simulatedQual: UserQualification = isLangCert
      ? {
          ...qualifications,
          languages: [
            ...qualifications.languages,
            isToeic700
              ? { id: 'sim-toeic', examType: 'TOEIC', scoreLabel: '750점', numericScore: 750, expiresAt: '2028-12-31' }
              : { id: 'sim-opic', examType: 'OPIC', scoreLabel: 'IM2', numericScore: null, expiresAt: '2028-12-31' },
          ],
        }
      : {
          ...qualifications,
          certificateNames: Array.from(new Set([...qualifications.certificateNames, cert.name])),
        };

    const newlyEligibleInstSet = new Set<string>();
    let newlyEligiblePostings = 0;
    const newlyPreferredInstSet = new Set<string>();
    let newlyPreferredPostings = 0;
    const eligibleNames: string[] = [];
    const preferredNames: string[] = [];

    targetPostingIds.forEach((pid) => {
      const base = baselineByPosting.get(pid);
      if (!base) return;
      const req = dataset.requirements.find((r) => r.postingId === pid);
      if (!req) return;

      const sim = evaluatePostingEligibility(dataset, pid, profile, simulatedQual);
      if (!sim) return;

      // Mandatory gain: moved from non-eligible -> eligible
      if (!alreadyOwned && base.status !== '지원 조건 충족' && sim.status === '지원 조건 충족') {
        newlyEligiblePostings += 1;
        if (!newlyEligibleInstSet.has(base.institution.id)) {
          newlyEligibleInstSet.add(base.institution.id);
          eligibleNames.push(base.institution.name);
        }
      }

      // Preferred gain: not already matched in preferred, matched now
      if (!alreadyOwned && !isLangCert) {
        const hadPref = base.preferredMatches.some((c) => normalizeCertName(c) === normalizeCertName(cert.name));
        const hasPrefNow = req.preferredCertificates.some((c) => normalizeCertName(c) === normalizeCertName(cert.name));
        if (!hadPref && hasPrefNow) {
          newlyPreferredPostings += 1;
          if (!newlyPreferredInstSet.has(base.institution.id)) {
            newlyPreferredInstSet.add(base.institution.id);
            preferredNames.push(base.institution.name);
          }
        }
      } else if (!alreadyOwned && isLangCert) {
        const mentions = req.preferredLanguage.toUpperCase().includes(isToeic700 ? 'TOEIC' : 'OPIC');
        if (mentions) {
          newlyPreferredPostings += 1;
          if (!newlyPreferredInstSet.has(base.institution.id)) {
            newlyPreferredInstSet.add(base.institution.id);
            preferredNames.push(base.institution.name);
          }
        }
      }
    });

    return {
      certificateName: cert.name,
      category: cert.category,
      alreadyOwned,
      newlyEligibleInstitutions: newlyEligibleInstSet.size,
      newlyEligiblePostings,
      newlyPreferredInstitutions: newlyPreferredInstSet.size,
      newlyPreferredPostings,
      eligibleInstitutionNames: eligibleNames,
      preferredInstitutionNames: preferredNames,
      typicalPrepMonths: cert.typicalPrepMonths,
    };
  });
}

export interface CertificateComboItem {
  pair: [string, string];
  newlyEligibleInstitutions: number;
  newlyPreferredInstitutions: number;
  eligibleInstitutionNames: string[];
  estimatedTotalMonths: number;
}

export interface SequenceStep {
  step: number;
  certificateName: string;
  newlyEligibleGain: number;
  newlyPreferredGain: number;
  cumulativeEligible: number;
  typicalPrepMonths: number;
  reason: string;
}

export function computeOptimalCertificateSequence(
  dataset: PublicInsideDataset,
  profile: UserProfile,
  qualifications: UserQualification
): {
  combos: CertificateComboItem[];
  sequence: SequenceStep[];
} {
  const latestPostingPerInst = new Map<string, string>();
  dataset.postings
    .filter((p) => p.hireType !== '경력' && p.employmentType === '정규직')
    .sort((a, b) => b.year - a.year || b.openDate.localeCompare(a.openDate))
    .forEach((p) => {
      if (!latestPostingPerInst.has(p.institutionId)) {
        latestPostingPerInst.set(p.institutionId, p.id);
      }
    });

  const targetPostingIds = Array.from(latestPostingPerInst.values());
  const baselineEligible = new Set<string>();
  targetPostingIds.forEach((pid) => {
    const ev = evaluatePostingEligibility(dataset, pid, profile, qualifications);
    if (ev && ev.status === '지원 조건 충족') baselineEligible.add(ev.institution.id);
  });

  const addCertToQual = (qual: UserQualification, certName: string, isLang: boolean): UserQualification => {
    if (isLang) {
      const isToeic = certName.toUpperCase().includes('TOEIC');
      return {
        ...qual,
        languages: [
          ...qual.languages,
          isToeic
            ? { id: `seq-${certName}`, examType: 'TOEIC', scoreLabel: '750점', numericScore: 750, expiresAt: '2028-12-31' }
            : { id: `seq-${certName}`, examType: 'OPIC', scoreLabel: 'IM2', numericScore: null, expiresAt: '2028-12-31' },
        ],
      };
    }
    return {
      ...qual,
      certificateNames: Array.from(new Set([...qual.certificateNames, certName])),
    };
  };

  const singleRoi = analyzeCertificateRoi(dataset, profile, qualifications);
  const candidates = singleRoi.filter((r) => !r.alreadyOwned);
  const certMetaMap = new Map(dataset.certificates.map((c) => [c.name, c]));

  // Top 2-certificate combinations
  const topCandidates = candidates
    .slice()
    .sort(
      (a, b) =>
        b.newlyEligibleInstitutions * 3 +
        b.newlyPreferredInstitutions -
        (a.newlyEligibleInstitutions * 3 + a.newlyPreferredInstitutions)
    )
    .slice(0, 8);

  const combos: CertificateComboItem[] = [];
  for (let i = 0; i < topCandidates.length; i += 1) {
    for (let j = i + 1; j < topCandidates.length; j += 1) {
      const c1 = topCandidates[i];
      const c2 = topCandidates[j];
      const m1 = certMetaMap.get(c1.certificateName);
      const m2 = certMetaMap.get(c2.certificateName);
      if (!m1 || !m2) continue;

      const simQual = addCertToQual(addCertToQual(qualifications, m1.name, m1.isLanguageExam), m2.name, m2.isLanguageExam);
      const newlyEligibleNames: string[] = [];
      let newlyPreferred = 0;

      targetPostingIds.forEach((pid) => {
        const base = evaluatePostingEligibility(dataset, pid, profile, qualifications);
        const sim = evaluatePostingEligibility(dataset, pid, profile, simQual);
        if (!base || !sim) return;
        if (!baselineEligible.has(base.institution.id) && sim.status === '지원 조건 충족') {
          newlyEligibleNames.push(base.institution.name);
        }
        const prefGain = Math.max(0, sim.preferredMatches.length - base.preferredMatches.length);
        newlyPreferred += prefGain;
      });

      if (newlyEligibleNames.length > 0 || newlyPreferred > 0) {
        combos.push({
          pair: [m1.name, m2.name],
          newlyEligibleInstitutions: newlyEligibleNames.length,
          newlyPreferredInstitutions: newlyPreferred,
          eligibleInstitutionNames: newlyEligibleNames,
          estimatedTotalMonths: m1.typicalPrepMonths + m2.typicalPrepMonths,
        });
      }
    }
  }

  combos.sort(
    (a, b) =>
      b.newlyEligibleInstitutions - a.newlyEligibleInstitutions ||
      b.newlyPreferredInstitutions - a.newlyPreferredInstitutions ||
      a.estimatedTotalMonths - b.estimatedTotalMonths
  );

  // Greedy 3-step optimal acquisition sequence (mandatory-first, then preferred)
  let currentQual = qualifications;
  let currentEligibleCount = baselineEligible.size;
  const picked = new Set<string>();
  const sequence: SequenceStep[] = [];

  for (let step = 1; step <= 3; step += 1) {
    const stepRois = analyzeCertificateRoi(dataset, profile, currentQual).filter(
      (r) => !r.alreadyOwned && !picked.has(r.certificateName)
    );
    stepRois.sort(
      (a, b) =>
        b.newlyEligibleInstitutions - a.newlyEligibleInstitutions ||
        b.newlyPreferredInstitutions - a.newlyPreferredInstitutions ||
        a.typicalPrepMonths - b.typicalPrepMonths
    );
    const best = stepRois[0];
    if (!best || (best.newlyEligibleInstitutions === 0 && best.newlyPreferredInstitutions === 0)) break;

    picked.add(best.certificateName);
    const meta = certMetaMap.get(best.certificateName);
    if (meta) {
      currentQual = addCertToQual(currentQual, meta.name, meta.isLanguageExam);
    }
    currentEligibleCount += best.newlyEligibleInstitutions;
    sequence.push({
      step,
      certificateName: best.certificateName,
      newlyEligibleGain: best.newlyEligibleInstitutions,
      newlyPreferredGain: best.newlyPreferredInstitutions,
      cumulativeEligible: currentEligibleCount,
      typicalPrepMonths: best.typicalPrepMonths,
      reason:
        best.newlyEligibleInstitutions > 0
          ? `필수 지원 가능 기관 +${best.newlyEligibleInstitutions}곳 확보 (우대 +${best.newlyPreferredInstitutions}곳)`
          : `우대·가산점 기관 +${best.newlyPreferredInstitutions}곳 추가 확보`,
    });
  }

  return { combos: combos.slice(0, 6), sequence };
}

