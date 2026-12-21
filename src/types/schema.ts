/**
 * PUBLIC INSIDE (공기업 인사이드) — Relational Data Schema
 *
 * Designed for seamless migration from LocalDemoAdapter (localStorage)
 * to Supabase / PostgreSQL. No regions or job families are hardcoded as closed unions
 * so nationwide expansion (all regions, local public enterprises, all job series)
 * works without schema changes.
 */

export type VerificationStatus = 'VERIFIED' | 'UNVERIFIED' | 'MISSING' | 'CONFLICT' | 'DEMO';

export type InstitutionType = '공기업' | '준정부기관' | '기타공공기관' | '지방공기업';

export type EmploymentType = '정규직' | '무기계약직' | '계약직';

export type HireType = '신입' | '경력' | '신입·경력';

export type EducationLevel = '학력무관' | '전문학사' | '학사' | '석사' | '박사';

export type PostingStatus = 'ACTIVE' | 'CLOSING_SOON' | 'UPCOMING' | 'CLOSED';

export type ApplicationStatus = '관심' | '지원예정' | '서류접수' | '필기전형' | '면접전형' | '최종합격' | '불합격';

export type MatchStatus =
  | '지원 조건 충족'
  | '추가 준비 필요'
  | '지원 불가'
  | '정보 부족으로 판단 불가';

export type DataOrigin = 'OFFICIAL_RAW' | 'AI_EXTRACTED' | 'MANUAL_ADMIN' | 'DEMO_SEED';

export interface DataSource {
  id: string;
  name: string;
  category: 'ALIO' | 'JOB_ALIO' | 'DATA_GO_KR' | 'NCS' | 'CLEANEYE' | 'OFFICIAL_SITE' | 'DEMO';
  url: string;
  baseDate: string; // 기준일 (YYYY-MM-DD)
  collectedAt: string; // 수집일 (YYYY-MM-DD)
  verificationStatus: VerificationStatus;
  notes?: string;
}

export interface VerificationLog {
  id: string;
  entityType: 'institution' | 'salary' | 'job_posting' | 'requirement' | 'source';
  entityId: string;
  entityName: string;
  action: 'CREATE' | 'UPDATE' | 'VERIFY' | 'FLAG_CONFLICT' | 'AI_APPROVE' | 'AI_REJECT' | 'CSV_IMPORT';
  previousStatus?: VerificationStatus;
  newStatus: VerificationStatus;
  origin: DataOrigin;
  actor: string;
  message: string;
  createdAt: string;
}

export interface Institution {
  id: string;
  name: string;
  shortCode: string; // 2-3 char monogram
  accentColor: string; // Hex for monogram surface
  type: InstitutionType;
  sector: string; // e.g. 에너지·환경, 철도·교통, ICT·데이터, 보건·복지
  websiteUrl: string;
  recruitUrl: string;
  establishedYear: number;
  summary: string;
  isDemo: boolean;
  verificationStatus: VerificationStatus;
  dataSourceId: string;
  baseDate: string;
  collectedAt: string;
  origin: DataOrigin;
}

export interface InstitutionLocation {
  id: string;
  institutionId: string;
  region: string; // 동적 확장 가능 (대전, 세종, 경기, 원주 등)
  address: string;
  isHeadquarters: boolean;
}

export interface AnnualSalary {
  id: string;
  institutionId: string;
  year: number;
  avgSalary: number; // 정규직 평균연봉 (만원, 기관 전체 기준)
  startingSalary: number; // 신입사원 초임 (만원, 기관 전체 기준)
  performanceBonusAvg: number | null; // 평균 성과급 (만원), null = 미공개
  bonusDisclosureNote: string; // 성과급 관련 공개 정보
  itTrackStartingSalary: number | null; // 전산직 별도 신입 초임 (만원), null = 미공개
  itTrackAvgSalary: number | null; // 전산직 별도 평균연봉 (만원), null = 미공개
  itSalaryNote: string; // 직렬별 급여 구분 설명
  verificationStatus: VerificationStatus;
  dataSourceId: string;
  baseDate: string;
}

export interface EmployeeStatistic {
  id: string;
  institutionId: string;
  year: number;
  totalEmployees: number | null;
  regularEmployees: number | null;
  avgTenureYears: number | null; // 평균 근속연수 (년), null = 미확인
  newHiresCount: number | null;
  verificationStatus: VerificationStatus;
}

export interface Benefit {
  id: string;
  institutionId: string;
  category: '주거·생활' | '건강·의료' | '육아·가족' | '자기계발' | '휴가·근무' | '금융·복지';
  title: string;
  description: string;
  annualValueLabel?: string; // e.g. '연 최대 120만원'
  verificationStatus: VerificationStatus;
}

export interface CertificateMaster {
  id: string;
  name: string;
  shortName: string;
  category: 'IT·전산' | '보안' | '데이터' | '일반·교양' | '어학' | '통신';
  issuer: string;
  difficultyLabel: '입문' | '중급' | '상급';
  typicalPrepMonths: number;
  isLanguageExam: boolean;
}

export interface LanguageRequirement {
  examType: string; // 'TOEIC' | 'OPIC' | 'TOEIC Speaking' | 'TEPS' | '없음'
  minScoreLabel: string; // e.g. '700점 이상', 'IM2 이상', '어학 무관'
  minNumericScore: number | null; // For TOEIC/TEPS deterministic compare
}

export interface JobPosting {
  id: string;
  institutionId: string;
  year: number;
  half: '상반기' | '하반기';
  month: number; // 1-12
  title: string;
  hireType: HireType;
  employmentType: EmploymentType;
  status: PostingStatus;
  openDate: string; // YYYY-MM-DD
  closeDate: string; // YYYY-MM-DD
  announcementUrl: string;
  applyUrl: string;
  competitionRate?: number | null; // 공개된 경쟁률 (예: 45.2 -> 45.2:1), null = 미공개
  isDemo: boolean;
  verificationStatus: VerificationStatus;
  dataSourceId: string;
  baseDate: string;
  collectedAt: string;
  origin: DataOrigin;
  rawSummaryText?: string;
}

export interface JobPosition {
  id: string;
  postingId: string;
  jobFamily: string; // 동적 확장 가능 (전산, IT, 정보보안, ICT, 정보통신 등)
  positionTitle: string;
  headcount: number;
  workLocation: string;
}

export interface JobRequirement {
  id: string;
  postingId: string;
  educationRequired: EducationLevel; // 학력무관 | 전문학사 | 학사 | 석사 | 박사
  requiresExperience: boolean; // 경력 필수 여부
  requiredCertificates: string[]; // 자격증 이름 목록 (필수, 빈 배열이면 자격증 무관)
  requiredCertificateMode: 'ANY' | 'ALL'; // OR / AND
  preferredCertificates: string[]; // 우대·가산점 자격증
  requiredLanguage: LanguageRequirement | null; // null = 정보 없음/판단불가, examType === '없음' = 무관
  preferredLanguage: string; // 예: 'TOEIC 850점 이상 가산점'
  ncsSubjects: string[];
  majorSubjects: string[];
  isIncompleteInfo?: boolean; // 정보 부족으로 판단 불가 테스트 케이스용
  notes?: string;
}

export interface RecruitmentStage {
  id: string;
  postingId: string;
  order: number;
  stageName: string; // 서류전형, 필기전형, 코딩테스트, 1차 면접, 2차 면접
  detail: string;
  weightLabel?: string; // e.g. '100점 (NCS 50 + 전공 50)'
}

export interface UserLanguageScore {
  id: string;
  examType: string; // TOEIC, OPIC, TOEIC Speaking, TEPS
  scoreLabel: string; // '820', 'IH', 'AL', '320'
  numericScore: number | null;
  expiresAt: string; // YYYY-MM-DD
}

export interface UserProfile {
  id: string;
  displayName: string;
  education: EducationLevel;
  major: string;
  hasExperience: boolean;
  experienceYears: number;
  preferredRegions: string[];
  preferredJobFamilies: string[];
  desiredMinSalary: number; // 만원
  updatedAt: string;
}

export interface UserQualification {
  id: string;
  userId: string;
  certificateNames: string[];
  languages: UserLanguageScore[];
}

export interface Bookmark {
  id: string;
  userId: string;
  targetType: 'institution' | 'posting';
  targetId: string;
  createdAt: string;
}

export interface ApplicationRecord {
  id: string;
  userId: string;
  institutionId: string;
  postingId?: string;
  title: string;
  status: ApplicationStatus;
  appliedDate: string;
  deadlineDate?: string;
  memo: string;
}

export interface ChecklistItem {
  id: string;
  title: string;
  category: '자격증' | '어학' | 'NCS·전공' | '서류·자소서' | '면접';
  done: boolean;
  dueDate?: string;
}

export interface CertGoal {
  id: string;
  certificateName: string;
  targetDate: string;
  status: '계획중' | '준비중' | '응시완료' | '취득완료';
  memo: string;
}

export interface SearchHistoryItem {
  id: string;
  query: string;
  source: 'search' | 'ai';
  createdAt: string;
}

export interface NotificationSettings {
  enabled: boolean;
  deadlineD3: boolean;
  deadlineD7: boolean;
  bookmarkedNewPosting: boolean;
  eligibleMatchAlert: boolean;
  preferredRegionsOnly: boolean;
}

export interface CollectorLogEntry {
  id: string;
  sourceName: string;
  status: 'SUCCESS' | 'PARTIAL' | 'FAILED' | 'SKIPPED';
  recordsChecked: number;
  recordsUpdated: number;
  message: string;
  ranAt: string;
}

export interface AiExtractionDraft {
  id: string;
  fileName?: string;
  mimeType?: string;
  rawText: string;
  sourceUrl: string;
  extractedAt: string;
  model: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  extracted: {
    institutionName: string;
    title: string;
    region?: string;
    workLocation?: string;
    jobFamily?: string;
    hireType?: string;
    employmentType?: string;
    headcount?: number | null;
    educationRequirement?: string;
    experienceRequirement?: string;
    requiredCertificates: string[];
    preferredCertificates: string[];
    languageRequirement?: string;
    preferredLanguage?: string;
    bonusPoints?: string;
    restrictions?: string;
    ncsSubjects?: string[];
    majorSubjects?: string[];
    stages?: string[];
    openDate?: string;
    closeDate?: string;
    sourceQuotes?: Array<{ field: string; quote: string; pageHint?: string }>;
    missingOrAmbiguousNotes: string[];
  };
}

export interface PublicInsideDataset {
  schemaVersion: number;
  mode: 'DEMO' | 'LIVE';
  lastUpdated: string;
  institutions: Institution[];
  locations: InstitutionLocation[];
  salaries: AnnualSalary[];
  employeeStats: EmployeeStatistic[];
  benefits: Benefit[];
  certificates: CertificateMaster[];
  postings: JobPosting[];
  positions: JobPosition[];
  requirements: JobRequirement[];
  stages: RecruitmentStage[];
  dataSources: DataSource[];
  verificationLogs: VerificationLog[];
  collectorLogs?: CollectorLogEntry[];
  aiDrafts: AiExtractionDraft[];
}

export interface UserState {
  profile: UserProfile;
  qualifications: UserQualification;
  bookmarks: Bookmark[];
  applications: ApplicationRecord[];
  checklist: ChecklistItem[];
  certGoals: CertGoal[];
  searchHistory: SearchHistoryItem[];
  compareIds: string[]; // max 4
  notifications?: NotificationSettings;
}

export interface InstitutionSummaryView {
  institution: Institution;
  hqLocation: InstitutionLocation;
  latestSalary: AnnualSalary;
  previousSalary: AnnualSalary | null;
  salaryHistory: AnnualSalary[];
  latestStats: EmployeeStatistic;
  benefits: Benefit[];
  dataSource: DataSource | undefined;
  jobFamilies: string[];
  postings: JobPosting[];
  activePostingsCount: number;
  recentHiresTotal: number; // 2022-2026 sum
  hiringFrequencyYears: number; // distinct years with new-hire IT posting
  hasEntryLevelHistory: boolean;
  latestRequirement: JobRequirement | null;
  latestStages: RecruitmentStage[];
  requiredCertificatesUnion: string[];
  preferredCertificatesUnion: string[];
  languageSummary: string;
  requiresLanguage: boolean;
}

export interface RequirementGapItem {
  category: '학력' | '경력' | '자격증' | '어학' | '데이터';
  label: string;
  required: string;
  actual: string;
  met: boolean | null; // null = unknown
}

export interface MatchEvaluation {
  posting: JobPosting;
  institution: Institution;
  region: string;
  jobFamilies: string[];
  status: MatchStatus;
  mandatoryGaps: RequirementGapItem[];
  preferredMatches: string[];
  preferredMissing: string[];
  explanation: string;
}

export interface CertificateRoiItem {
  certificateName: string;
  category: string;
  alreadyOwned: boolean;
  newlyEligibleInstitutions: number;
  newlyEligiblePostings: number;
  newlyPreferredInstitutions: number;
  newlyPreferredPostings: number;
  eligibleInstitutionNames: string[];
  preferredInstitutionNames: string[];
  typicalPrepMonths: number;
}
