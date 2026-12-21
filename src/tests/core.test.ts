import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { INITIAL_REAL_DATASET } from '../data/realSeed.ts';
import { INITIAL_DEMO_DATASET, INITIAL_CERTIFICATES } from '../data/demoSeed.ts';
import {
  formatManwon,
  formatTenure,
  formatEmployees,
  calcDday,
  buildInstitutionViews,
  computeHiringPatterns,
} from '../lib/analytics.ts';
import {
  evaluatePostingEligibility,
  analyzeCertificateRoi,
  computeOptimalCertificateSequence,
} from '../lib/matching.ts';
import { escapeCsvCell, sanitizeExternalUrl } from '../lib/csv.ts';
import {
  applyLiveSyncResultToDataset,
  buildCalendarEvents,
  isPlaceholderPosting,
} from '../lib/liveSync.ts';
import type { PublicInsideDataset, UserProfile, UserQualification, UserState } from '../types/schema.ts';

function buildFixtureDataset(): PublicInsideDataset {
  return {
    schemaVersion: 1,
    mode: 'DEMO',
    lastUpdated: '2026-12-20',
    dataSources: [
      {
        id: 'src-test',
        name: '테스트 출처',
        category: 'ALIO',
        url: 'https://www.alio.go.kr/',
        baseDate: '2025-12-31',
        collectedAt: '2026-12-20',
        verificationStatus: 'VERIFIED',
        notes: 'fixture',
      },
    ],
    institutions: [
      {
        id: 'inst-1',
        name: '테스트기관',
        shortCode: 'TI',
        accentColor: '#0F1D36',
        type: '준정부기관',
        sector: '디지털',
        websiteUrl: 'https://example.go.kr/',
        recruitUrl: 'https://example.go.kr/recruit',
        establishedYear: 2005,
        summary: '테스트 기관',
        isDemo: true,
        verificationStatus: 'VERIFIED',
        dataSourceId: 'src-test',
        baseDate: '2025-12-31',
        collectedAt: '2026-12-20',
        origin: 'DEMO_SEED',
      },
    ],
    locations: [
      {
        id: 'loc-1',
        institutionId: 'inst-1',
        region: '대전',
        address: '대전광역시 유성구',
        isHeadquarters: true,
      },
    ],
    salaries: [
      {
        id: 'sal-1',
        institutionId: 'inst-1',
        year: 2025,
        avgSalary: 8000,
        startingSalary: 4200,
        performanceBonusAvg: null,
        bonusDisclosureNote: '미공개',
        itTrackStartingSalary: null,
        itTrackAvgSalary: null,
        itSalaryNote: '미공개',
        verificationStatus: 'VERIFIED',
        dataSourceId: 'src-test',
        baseDate: '2025-12-31',
      },
    ],
    employeeStats: [
      {
        id: 'stat-1',
        institutionId: 'inst-1',
        year: 2025,
        totalEmployees: null,
        regularEmployees: null,
        avgTenureYears: null,
        newHiresCount: null,
        verificationStatus: 'MISSING',
      },
    ],
    benefits: [],
    certificates: INITIAL_CERTIFICATES.slice(0, 6),
    postings: [
      {
        id: 'post-eligible',
        institutionId: 'inst-1',
        year: 2026,
        half: '상반기',
        month: 4,
        title: '충족 테스트 공고',
        employmentType: '정규직',
        hireType: '신입',
        openDate: '2026-04-01',
        closeDate: '2026-04-15',
        status: 'ACTIVE',
        announcementUrl: 'https://job.alio.go.kr/',
        applyUrl: 'https://job.alio.go.kr/',
        isDemo: true,
        verificationStatus: 'VERIFIED',
        dataSourceId: 'src-test',
        baseDate: '2026-04-01',
        collectedAt: '2026-04-01',
        origin: 'DEMO_SEED',
      },
      {
        id: 'post-prep',
        institutionId: 'inst-1',
        year: 2026,
        half: '상반기',
        month: 4,
        title: '추가준비 테스트 공고',
        employmentType: '정규직',
        hireType: '신입',
        openDate: '2026-04-02',
        closeDate: '2026-04-16',
        status: 'ACTIVE',
        announcementUrl: 'https://job.alio.go.kr/',
        applyUrl: 'https://job.alio.go.kr/',
        isDemo: true,
        verificationStatus: 'VERIFIED',
        dataSourceId: 'src-test',
        baseDate: '2026-04-01',
        collectedAt: '2026-04-01',
        origin: 'DEMO_SEED',
      },
      {
        id: 'post-ineligible',
        institutionId: 'inst-1',
        year: 2026,
        half: '상반기',
        month: 4,
        title: '지원불가 테스트 공고',
        employmentType: '정규직',
        hireType: '경력',
        openDate: '2026-04-03',
        closeDate: '2026-04-17',
        status: 'ACTIVE',
        announcementUrl: 'https://job.alio.go.kr/',
        applyUrl: 'https://job.alio.go.kr/',
        isDemo: true,
        verificationStatus: 'VERIFIED',
        dataSourceId: 'src-test',
        baseDate: '2026-04-01',
        collectedAt: '2026-04-01',
        origin: 'DEMO_SEED',
      },
      {
        id: 'post-unknown',
        institutionId: 'inst-1',
        year: 2026,
        half: '상반기',
        month: 4,
        title: '정보부족 테스트 공고',
        employmentType: '정규직',
        hireType: '신입',
        openDate: '2026-04-04',
        closeDate: '미정',
        status: 'UPCOMING',
        announcementUrl: 'https://job.alio.go.kr/',
        applyUrl: 'https://job.alio.go.kr/',
        isDemo: true,
        verificationStatus: 'UNVERIFIED',
        dataSourceId: 'src-test',
        baseDate: '2026-04-01',
        collectedAt: '2026-04-01',
        origin: 'DEMO_SEED',
      },
    ],
    positions: [
      { id: 'pos-1', postingId: 'post-eligible', jobFamily: '전산', positionTitle: '전산직', headcount: 2, workLocation: '대전' },
      { id: 'pos-2', postingId: 'post-prep', jobFamily: '정보보안', positionTitle: '보안직', headcount: 1, workLocation: '대전' },
      { id: 'pos-3', postingId: 'post-ineligible', jobFamily: 'IT', positionTitle: '경력 IT', headcount: 1, workLocation: '대전' },
      { id: 'pos-4', postingId: 'post-unknown', jobFamily: 'ICT', positionTitle: 'ICT직', headcount: 1, workLocation: '대전' },
    ],
    requirements: [
      {
        id: 'req-1',
        postingId: 'post-eligible',
        educationRequired: '학사',
        requiresExperience: false,
        requiredCertificates: ['정보처리기사'],
        requiredCertificateMode: 'ANY',
        preferredCertificates: ['SQLD'],
        requiredLanguage: { examType: 'TOEIC', minScoreLabel: '700점 이상', minNumericScore: 700 },
        preferredLanguage: 'TOEIC 고득점 우대',
        ncsSubjects: ['의사소통', '수리', '문제해결'],
        majorSubjects: ['컴퓨터공학'],
        isIncompleteInfo: false,
      },
      {
        id: 'req-2',
        postingId: 'post-prep',
        educationRequired: '학사',
        requiresExperience: false,
        requiredCertificates: ['정보보안기사'],
        requiredCertificateMode: 'ALL',
        preferredCertificates: ['SQLD', '리눅스마스터 1급'],
        requiredLanguage: { examType: 'TOEIC', minScoreLabel: '700점 이상', minNumericScore: 700 },
        preferredLanguage: '없음',
        ncsSubjects: ['의사소통', '문제해결'],
        majorSubjects: ['정보보안'],
        isIncompleteInfo: false,
      },
      {
        id: 'req-3',
        postingId: 'post-ineligible',
        educationRequired: '석사',
        requiresExperience: true,
        requiredCertificates: [],
        requiredCertificateMode: 'ANY',
        preferredCertificates: [],
        requiredLanguage: { examType: '없음', minScoreLabel: '무관', minNumericScore: null },
        preferredLanguage: '없음',
        ncsSubjects: [],
        majorSubjects: ['시스템 아키텍처'],
        isIncompleteInfo: false,
      },
      {
        id: 'req-4',
        postingId: 'post-unknown',
        educationRequired: '학력무관',
        requiresExperience: false,
        requiredCertificates: [],
        requiredCertificateMode: 'ANY',
        preferredCertificates: [],
        requiredLanguage: null,
        preferredLanguage: '미확인',
        ncsSubjects: [],
        majorSubjects: [],
        isIncompleteInfo: true,
      },
    ],
    stages: [],
    verificationLogs: [],
    aiDrafts: [],
  };
}

describe('LIVE / DEMO data separation integrity', () => {
  it('keeps INITIAL_REAL_DATASET strictly LIVE with 40 2025 ALIO institutions and company-specific recruit URLs', () => {
    assert.equal(INITIAL_REAL_DATASET.mode, 'LIVE');
    assert.equal(INITIAL_REAL_DATASET.institutions.length, 40);

    for (const inst of INITIAL_REAL_DATASET.institutions) {
      assert.equal(inst.isDemo, false, `LIVE institution must not be flagged demo: ${inst.name}`);
      assert.notEqual(inst.verificationStatus, 'DEMO', `LIVE institution status must not be DEMO: ${inst.name}`);
      assert.ok(sanitizeExternalUrl(inst.recruitUrl), `Invalid recruitUrl for ${inst.name}`);
      assert.notEqual(
        inst.recruitUrl,
        'https://job.alio.go.kr/',
        `Institution must link to its own recruitment site rather than generic JOB-ALIO root: ${inst.name}`
      );
    }

    for (const sal of INITIAL_REAL_DATASET.salaries) {
      assert.equal(sal.year, 2025, `LIVE dataset must only include verified 2025 salaries: ${sal.institutionId}`);
      assert.equal(sal.itTrackStartingSalary, null, `Undisclosed IT track salary must remain null: ${sal.institutionId}`);
    }

    for (const post of INITIAL_REAL_DATASET.postings) {
      assert.equal(post.isDemo, false, `LIVE posting must not be flagged demo: ${post.id}`);
      if (post.verificationStatus === 'UNVERIFIED') {
        assert.equal(post.competitionRate ?? null, null, `Unverified posting competition rate must stay null: ${post.id}`);
      }
      assert.notEqual(post.announcementUrl, 'https://job.alio.go.kr/', `Posting announcementUrl must be company-specific: ${post.id}`);
      assert.notEqual(post.applyUrl, 'https://job.alio.go.kr/', `Posting applyUrl must be company-specific: ${post.id}`);
    }
  });

  it('keeps INITIAL_DEMO_DATASET strictly DEMO with 22 virtual institutions', () => {
    assert.equal(INITIAL_DEMO_DATASET.mode, 'DEMO');
    assert.equal(INITIAL_DEMO_DATASET.institutions.length, 22);
    assert.ok(INITIAL_DEMO_DATASET.institutions.every((inst) => inst.isDemo));
  });

  it('builds regional distribution correctly for LIVE headquarters', () => {
    const views = buildInstitutionViews(INITIAL_REAL_DATASET);
    const byRegion = views.reduce<Record<string, number>>((acc, v) => {
      acc[v.hqLocation.region] = (acc[v.hqLocation.region] ?? 0) + 1;
      return acc;
    }, {});
    assert.equal(byRegion['대전'], 11);
    assert.equal(byRegion['세종'], 10);
    assert.equal(byRegion['경기'], 11);
    assert.equal(byRegion['원주'], 8);
  });

  it('reports only officially disclosed competition rates and excludes 0-headcount placeholders from hiring years', () => {
    const patterns = computeHiringPatterns(INITIAL_REAL_DATASET);
    assert.equal(patterns.disclosedCompetitionRates.length, 1);
    assert.equal(patterns.disclosedCompetitionRates[0].competitionRate, 154.1);

    const views = buildInstitutionViews(INITIAL_REAL_DATASET);
    const hira = views.find((v) => v.institution.id === 'real-wj-hira');
    assert.equal(hira?.hiringFrequencyYears, 5);
    assert.equal(hira?.recentHiresTotal, 73);

    const unconfirmed = views.filter((v) => v.recentHiresTotal === 0);
    assert.ok(unconfirmed.every((v) => v.hiringFrequencyYears === 0));
  });
});

describe('Null-safe formatting helpers', () => {
  it('formats undisclosed numbers honestly without fabricating zeros', () => {
    assert.equal(formatManwon(null), '미공개');
    assert.equal(formatManwon(undefined), '미공개');
    assert.equal(formatManwon(8234), '8,234만원');
    assert.equal(formatTenure(null), '미확인');
    assert.equal(formatTenure(12.34), '12.3년');
    assert.equal(formatEmployees(null), '미확인');
    assert.equal(formatEmployees(1250), '1,250명');
  });

  it('handles undetermined and rolling posting deadlines safely', () => {
    assert.equal(calcDday('미정', '2026-12-20').label, '일정미정');
    assert.equal(calcDday('상시', '2026-12-20').label, '상시채용');
    assert.equal(calcDday('2026-12-20', '2026-12-20').label, 'D-Day');
    assert.equal(calcDday('2026-12-25', '2026-12-20').label, 'D-5');
    assert.equal(calcDday('2026-12-18', '2026-12-20').label, '마감 (2일 전)');
  });
});

describe('Deterministic 4-state matching engine', () => {
  const fixture = buildFixtureDataset();
  const baseProfile: UserProfile = {
    id: 'user-test',
    displayName: '테스터',
    education: '학사',
    major: '컴퓨터공학',
    hasExperience: false,
    experienceYears: 0,
    preferredRegions: ['대전'],
    preferredJobFamilies: ['전산'],
    desiredMinSalary: 4000,
    updatedAt: '2026-12-20',
  };
  const baseQual: UserQualification = {
    id: 'qual-test',
    userId: 'user-test',
    certificateNames: ['정보처리기사'],
    languages: [
      { id: 'l1', examType: 'TOEIC', scoreLabel: '750점', numericScore: 750, expiresAt: '2028-01-01' },
    ],
  };

  it('classifies all 4 eligibility states accurately', () => {
    const eligible = evaluatePostingEligibility(fixture, 'post-eligible', baseProfile, baseQual);
    const prep = evaluatePostingEligibility(fixture, 'post-prep', baseProfile, baseQual);
    const ineligible = evaluatePostingEligibility(fixture, 'post-ineligible', baseProfile, baseQual);
    const unknown = evaluatePostingEligibility(fixture, 'post-unknown', baseProfile, baseQual);

    assert.equal(eligible?.status, '지원 조건 충족');
    assert.equal(prep?.status, '추가 준비 필요');
    assert.equal(ineligible?.status, '지원 불가');
    assert.equal(unknown?.status, '정보 부족으로 판단 불가');
  });

  it('flags expired language scores as 추가 준비 필요 instead of 충족', () => {
    const expiredQual: UserQualification = {
      id: 'qual-exp',
      userId: 'user-test',
      certificateNames: ['정보처리기사'],
      languages: [
        { id: 'l-exp', examType: 'TOEIC', scoreLabel: '850점', numericScore: 850, expiresAt: '2025-01-01' },
      ],
    };
    const res = evaluatePostingEligibility(fixture, 'post-eligible', baseProfile, expiredQual);
    assert.equal(res?.status, '추가 준비 필요');
    assert.match(res?.explanation ?? '', /유효기간 만료/);
  });
});

describe('Certificate ROI and optimal acquisition sequence', () => {
  it('separates mandatory eligibility gain from preferred gain', () => {
    const profile: UserProfile = {
      id: 'user-roi',
      displayName: 'ROI테스터',
      education: '학사',
      major: '컴퓨터공학',
      hasExperience: false,
      experienceYears: 0,
      preferredRegions: [],
      preferredJobFamilies: ['전산'],
      desiredMinSalary: 0,
      updatedAt: '2026-12-20',
    };
    const emptyQual: UserQualification = {
      id: 'qual-empty',
      userId: 'user-roi',
      certificateNames: [],
      languages: [],
    };
    const rois = analyzeCertificateRoi(INITIAL_DEMO_DATASET, profile, emptyQual);
    assert.ok(rois.length > 0);
    for (const item of rois) {
      assert.equal(item.alreadyOwned, false);
      assert.ok(item.newlyEligibleInstitutions >= 0);
      assert.ok(item.newlyPreferredInstitutions >= 0);
    }

    const { combos, sequence } = computeOptimalCertificateSequence(INITIAL_DEMO_DATASET, profile, emptyQual);
    assert.ok(Array.isArray(combos));
    assert.ok(Array.isArray(sequence));
    assert.ok(sequence.length <= 3);
    if (sequence.length > 0) {
      assert.equal(sequence[0].step, 1);
    }
  });
});

describe('Security utilities', () => {
  it('neutralizes CSV spreadsheet formula injection payloads', () => {
    assert.equal(escapeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
    assert.equal(escapeCsvCell('+cmd|"/C calc"!A0'), "\"'+cmd|\"\"/C calc\"\"!A0\"");
    assert.equal(escapeCsvCell('-1+1'), "'-1+1");
    assert.equal(escapeCsvCell('@HYPERLINK("http://evil")'), "\"'@HYPERLINK(\"\"http://evil\"\")\"");
    assert.equal(escapeCsvCell('한국연구재단'), '한국연구재단');
  });

  it('blocks unsafe URL schemes and preserves valid http/https links', () => {
    assert.equal(sanitizeExternalUrl('javascript:alert(1)'), null);
    assert.equal(sanitizeExternalUrl('data:text/html,<script>alert(1)</script>'), null);
    assert.equal(sanitizeExternalUrl('vbscript:msgbox(1)'), null);
    assert.equal(sanitizeExternalUrl('not-a-url'), null);
    assert.equal(sanitizeExternalUrl('https://www.alio.go.kr/'), 'https://www.alio.go.kr/');
    assert.equal(sanitizeExternalUrl('http://job.alio.go.kr/main.do'), 'http://job.alio.go.kr/main.do');
  });
});

describe('Live posting sync and calendar integration', () => {
  it('merges live search results cleanly, replaces placeholder summaries, deduplicates re-syncs, and labels AI_EXTRACTED / UNVERIFIED', () => {
    const targetInst = INITIAL_REAL_DATASET.institutions.find((i) => i.name.includes('한국연구재단'));
    assert.ok(targetInst, '한국연구재단 should exist in real dataset');

    const beforePlaceholders = INITIAL_REAL_DATASET.postings.filter(
      (p) => p.institutionId === targetInst.id && isPlaceholderPosting(p)
    );
    assert.equal(beforePlaceholders.length, 1);

    const syncResult = {
      institutionName: targetInst.name,
      checkedAt: '2026-12-20T12:00:00Z',
      referenceDate: '2026-12-20',
      model: 'gemini-helium',
      foundPostings: [
        {
          title: '2026년 하반기 한국연구재단 정규직(전산) 신입 채용',
          status: 'ACTIVE' as const,
          hireType: '신입' as const,
          employmentType: '정규직' as const,
          openDate: '2026-12-18',
          closeDate: '2026-12-28',
          jobFamilies: ['전산'],
          positionTitle: '전산직 신입',
          headcount: 3,
          educationRequirement: '학사',
          requiredCertificates: ['정보처리기사'],
          preferredCertificates: ['SQLD'],
          languageRequirement: 'TOEIC 700점 이상',
          preferredLanguage: '',
          ncsSubjects: ['의사소통', '문제해결'],
          majorSubjects: ['데이터베이스'],
          announcementUrl: 'https://www.nrf.re.kr/',
          summary: '테스트 실시간 공고 요약',
          sourceQuotes: ['전산직 3명 모집'],
          confidenceNote: 'AI 웹 검색 테스트',
        },
      ],
      sources: [{ title: '한국연구재단 공식 채용', url: 'https://www.nrf.re.kr/' }],
      noActivePostingReason: '',
      parseWarning: null,
    };

    const first = applyLiveSyncResultToDataset(INITIAL_REAL_DATASET, targetInst.id, syncResult);
    assert.equal(first.addedCount, 1);
    assert.equal(first.updatedCount, 0);
    assert.equal(first.replacedPlaceholder, true);
    assert.equal(first.dataset.mode, 'LIVE');

    const added = first.dataset.postings.find((p) => p.title === syncResult.foundPostings[0].title);
    assert.ok(added);
    assert.equal(added.origin, 'AI_EXTRACTED');
    assert.equal(added.verificationStatus, 'UNVERIFIED');
    assert.equal(added.isDemo, false);

    // Re-syncing identical posting updates instead of duplicating
    const second = applyLiveSyncResultToDataset(first.dataset, targetInst.id, syncResult);
    assert.equal(second.addedCount, 0);
    assert.equal(second.updatedCount, 1);
    assert.equal(
      second.dataset.postings.filter((p) => p.title === syncResult.foundPostings[0].title).length,
      1
    );

    // Calendar includes valid real open/close dates and excludes placeholder 미정 dates
    const emptyUserState: UserState = {
      profile: {
        id: 'u1',
        displayName: '테스트',
        education: '학사',
        major: '컴퓨터공학',
        hasExperience: false,
        experienceYears: 0,
        preferredRegions: [],
        preferredJobFamilies: [],
        desiredMinSalary: 0,
        updatedAt: '2026-12-20',
      },
      qualifications: { id: 'q1', userId: 'u1', certificateNames: [], languages: [] },
      bookmarks: [],
      applications: [
        {
          id: 'app-1',
          userId: 'u1',
          institutionId: targetInst.id,
          postingId: added.id,
          title: added.title,
          status: '지원예정',
          appliedDate: '2026-12-20',
          deadlineDate: '2026-12-28',
          memo: '',
        },
      ],
      checklist: [],
      certGoals: [
        {
          id: 'cg-1',
          certificateName: 'SQLD',
          targetDate: '2027-03-15',
          status: '준비중',
          memo: '',
        },
      ],
      searchHistory: [],
      compareIds: [],
    };

    const allEvents = buildCalendarEvents(second.dataset, emptyUserState, { scope: 'ALL' });
    assert.ok(allEvents.some((e) => e.dateStr === '2026-12-18' && e.type === 'posting_open'));
    assert.ok(allEvents.some((e) => e.dateStr === '2026-12-28' && e.type === 'posting_close'));
    assert.ok(allEvents.some((e) => e.dateStr === '2026-12-28' && e.type === 'my_deadline'));
    assert.ok(allEvents.some((e) => e.dateStr === '2027-03-15' && e.type === 'cert_goal'));
    assert.ok(allEvents.every((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.dateStr)));
  });

  it('keeps placeholder profile intact when live search returns zero postings', () => {
    const targetInst = INITIAL_REAL_DATASET.institutions[0];
    const beforeCount = INITIAL_REAL_DATASET.postings.filter((p) => p.institutionId === targetInst.id).length;

    const emptyRes = applyLiveSyncResultToDataset(INITIAL_REAL_DATASET, targetInst.id, {
      institutionName: targetInst.name,
      checkedAt: '2026-12-20T12:00:00Z',
      referenceDate: '2026-12-20',
      model: 'gemini-helium',
      foundPostings: [],
      sources: [],
      noActivePostingReason: '진행 중인 공고가 없습니다.',
      parseWarning: null,
    });

    assert.equal(emptyRes.addedCount, 0);
    assert.equal(emptyRes.replacedPlaceholder, false);
    assert.equal(
      emptyRes.dataset.postings.filter((p) => p.institutionId === targetInst.id).length,
      beforeCount
    );
  });
});
