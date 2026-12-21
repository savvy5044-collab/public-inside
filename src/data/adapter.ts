import type { PublicInsideDataset, UserState, NotificationSettings } from '../types/schema';
import { INITIAL_DEMO_DATASET, INITIAL_USER_STATE, SCHEMA_VERSION } from './demoSeed';
import { INITIAL_REAL_DATASET } from './realSeed';

export type DataMode = 'LIVE' | 'DEMO';

const LIVE_DATASET_STORAGE_KEY = 'public_inside_live_dataset_v4';
const DEMO_DATASET_STORAGE_KEY = 'public_inside_demo_dataset_v2';
const USER_STORAGE_KEY = 'public_inside_user_v2';
const MODE_STORAGE_KEY = 'public_inside_data_mode';
const THEME_STORAGE_KEY = 'public_inside_theme';

export const DEFAULT_NOTIFICATIONS: NotificationSettings = {
  enabled: true,
  deadlineD3: true,
  deadlineD7: true,
  bookmarkedNewPosting: true,
  eligibleMatchAlert: false,
  preferredRegionsOnly: true,
};

/**
 * DataAdapter interface isolates storage so switching between localStorage
 * and Supabase / PostgreSQL requires zero UI rewrites.
 * Strictly separates LIVE (verified real data) and DEMO (virtual test data).
 */
export interface DataAdapter {
  loadDataset(mode: DataMode): PublicInsideDataset;
  saveDataset(mode: DataMode, dataset: PublicInsideDataset): void;
  resetDataset(mode: DataMode): PublicInsideDataset;
  loadDataMode(): DataMode;
  saveDataMode(mode: DataMode): void;
  loadUserState(): UserState;
  saveUserState(state: UserState): void;
  resetUserState(): UserState;
  clearAllUserData(): UserState;
}

class LocalSeparatedAdapter implements DataAdapter {
  loadDataMode(): DataMode {
    try {
      const m = localStorage.getItem(MODE_STORAGE_KEY);
      if (m === 'LIVE' || m === 'DEMO') return m;
    } catch {
      // ignore
    }
    return 'LIVE'; // Default to REAL verified 2025 ALIO dataset
  }

  saveDataMode(mode: DataMode): void {
    try {
      localStorage.setItem(MODE_STORAGE_KEY, mode);
    } catch {
      // ignore
    }
  }

  private getKey(mode: DataMode): string {
    return mode === 'LIVE' ? LIVE_DATASET_STORAGE_KEY : DEMO_DATASET_STORAGE_KEY;
  }

  private getSeed(mode: DataMode): PublicInsideDataset {
    return mode === 'LIVE' ? INITIAL_REAL_DATASET : INITIAL_DEMO_DATASET;
  }

  loadDataset(mode: DataMode): PublicInsideDataset {
    try {
      const raw = localStorage.getItem(this.getKey(mode));
      if (!raw) return structuredClone(this.getSeed(mode));
      const parsed = JSON.parse(raw) as PublicInsideDataset;
      if (
        !parsed ||
        parsed.schemaVersion !== SCHEMA_VERSION ||
        parsed.mode !== mode ||
        !Array.isArray(parsed.institutions)
      ) {
        return structuredClone(this.getSeed(mode));
      }
      return parsed;
    } catch {
      return structuredClone(this.getSeed(mode));
    }
  }

  saveDataset(mode: DataMode, dataset: PublicInsideDataset): void {
    // Hard guard: never mix DEMO and LIVE modes in the same bucket
    if (dataset.mode !== mode) return;
    try {
      localStorage.setItem(this.getKey(mode), JSON.stringify(dataset));
    } catch {
      // ignore storage quota errors
    }
  }

  resetDataset(mode: DataMode): PublicInsideDataset {
    const fresh = structuredClone(this.getSeed(mode));
    this.saveDataset(mode, fresh);
    return fresh;
  }

  loadUserState(): UserState {
    try {
      const raw = localStorage.getItem(USER_STORAGE_KEY);
      if (!raw) {
        return {
          ...structuredClone(INITIAL_USER_STATE),
          bookmarks: [],
          applications: [],
          compareIds: ['real-dj-nrf', 'real-sj-fis', 'real-wj-nhis'],
          notifications: { ...DEFAULT_NOTIFICATIONS },
        };
      }
      const parsed = JSON.parse(raw) as UserState;
      if (!parsed || !parsed.profile || !parsed.qualifications) {
        return structuredClone(INITIAL_USER_STATE);
      }
      return {
        ...parsed,
        notifications: parsed.notifications ?? { ...DEFAULT_NOTIFICATIONS },
      };
    } catch {
      return structuredClone(INITIAL_USER_STATE);
    }
  }

  saveUserState(state: UserState): void {
    try {
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore
    }
  }

  resetUserState(): UserState {
    const fresh: UserState = {
      ...structuredClone(INITIAL_USER_STATE),
      notifications: { ...DEFAULT_NOTIFICATIONS },
    };
    this.saveUserState(fresh);
    return fresh;
  }

  clearAllUserData(): UserState {
    const emptyState: UserState = {
      profile: {
        id: 'user-local-1',
        displayName: '사용자',
        education: '학사',
        major: '',
        hasExperience: false,
        experienceYears: 0,
        preferredRegions: [],
        preferredJobFamilies: ['전산'],
        desiredMinSalary: 3500,
        updatedAt: new Date().toISOString().slice(0, 10),
      },
      qualifications: {
        id: 'qual-local-1',
        userId: 'user-local-1',
        certificateNames: [],
        languages: [],
      },
      bookmarks: [],
      applications: [],
      checklist: [],
      certGoals: [],
      searchHistory: [],
      compareIds: [],
      notifications: { ...DEFAULT_NOTIFICATIONS },
    };
    this.saveUserState(emptyState);
    return emptyState;
  }
}

export const dataAdapter: DataAdapter = new LocalSeparatedAdapter();

export function loadThemePreference(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore
  }
  return 'light';
}

export function saveThemePreference(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // ignore
  }
}

export const LIVE_INTEGRATION_REQUIREMENTS = [
  {
    name: 'ALIO 2025 결산 기본·연봉 데이터 (대전·세종·경기·원주 40개 기관)',
    status: '적용 완료',
    detail: '본사 소재지 기준 실제 기관 평균연봉·신입초임, 기관별 공식 채용 사이트 링크 및 확인된 근속연수·정현원 적재 (전산직 별도 급여·미확인 항목은 미공개 표기)',
  },
  {
    name: 'ALIO OpenAPI 자동 증분 수집 파이프라인',
    status: '미연동',
    detail: '공공데이터포털 API 인증키 등록 및 외부 스케줄러(Cloud Scheduler/Cron) 연동 필요',
  },
  {
    name: 'JOB-ALIO 실시간 공고·마감일·경쟁률 자동 동기화',
    status: '미연동',
    detail: '허용된 API 또는 PDF 공고 AI 업로드·검토 승인을 통해 등록하도록 구성됨',
  },
  {
    name: 'Supabase / PostgreSQL 원격 영구 데이터베이스',
    status: '미연동',
    detail: '현재 브라우저 로컬 저장소 및 서버 메모리 기반 동작. 운영 배포 시 원격 RDBMS 어댑터 연결 필요',
  },
  {
    name: '외부 푸시·이메일 채용 알림 발송',
    status: '미연동',
    detail: '마이페이지 알림 조건 저장만 구현됨. 실제 발송은 SMTP/Web Push 서비스 연결 필요',
  },
  {
    name: '관리자 인증 및 권한 검증 (scrypt + Bearer 세션)',
    status: '적용 완료',
    detail: 'ADMIN_PASSCODE 미설정 시 최초 1회 설정(claim) 플로우 동작, 세션 토큰은 React 메모리에만 보관',
  },
];
