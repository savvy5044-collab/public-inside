import React, { useState } from 'react';
import {
  LayoutDashboard,
  Building2,
  GitCompareArrows,
  Radar,
  UserCheck,
  Award,
  BarChart3,
  MessageSquareText,
  Bookmark,
  ShieldCheck,
  Search,
  Sun,
  Moon,
  Menu,
  X,
  ArrowRight,
  Trash2,
  Route,
} from 'lucide-react';
import type { Institution } from '../../types/schema';
import { InstitutionMark } from '../ui/Primitives';

export type NavRoute =
  | 'dashboard'
  | 'institutions'
  | 'detail'
  | 'compare'
  | 'radar'
  | 'matching'
  | 'certificates'
  | 'roadmap'
  | 'patterns'
  | 'ai'
  | 'mypage'
  | 'admin';

interface NavItem {
  id: NavRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  group: 'main' | 'tools' | 'manage';
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: '대시보드', icon: LayoutDashboard, group: 'main' },
  { id: 'institutions', label: '기관 검색·랭킹', icon: Building2, group: 'main' },
  { id: 'compare', label: '기관 비교', icon: GitCompareArrows, group: 'main' },
  { id: 'radar', label: '채용 레이더', icon: Radar, group: 'main' },
  { id: 'matching', label: '개인 스펙 매칭', icon: UserCheck, group: 'tools' },
  { id: 'certificates', label: '자격증 효율 분석', icon: Award, group: 'tools' },
  { id: 'roadmap', label: '취업 로드맵', icon: Route, group: 'tools' },
  { id: 'patterns', label: '채용 패턴 분석', icon: BarChart3, group: 'tools' },
  { id: 'ai', label: 'AI 취업 컨설턴트', icon: MessageSquareText, group: 'tools' },
  { id: 'mypage', label: '마이페이지', icon: Bookmark, group: 'manage' },
  { id: 'admin', label: '관리자', icon: ShieldCheck, group: 'manage' },
];

const GROUP_LABELS: Record<NavItem['group'], string> = {
  main: '탐색·비교',
  tools: '분석·전략',
  manage: '관리',
};

interface AppShellProps {
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  globalSearch: string;
  onGlobalSearchChange: (q: string) => void;
  onGlobalSearchSubmit: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  compareInstitutions: Institution[];
  onRemoveCompare: (id: string) => void;
  onClearCompare: () => void;
  bookmarkCount: number;
  children: React.ReactNode;
}

export function AppShell({
  activeRoute,
  onNavigate,
  globalSearch,
  onGlobalSearchChange,
  onGlobalSearchSubmit,
  theme,
  onToggleTheme,
  compareInstitutions,
  onRemoveCompare,
  onClearCompare,
  bookmarkCount,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleNavClick = (route: NavRoute) => {
    onNavigate(route);
    setMobileMenuOpen(false);
  };

  const renderNavContent = () => (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center px-5 border-b border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => handleNavClick('dashboard')}
          className="text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
        >
          <span className="block text-[15px] font-bold tracking-tight text-[#0F1D36] dark:text-white whitespace-nowrap">
            PUBLIC INSIDE
          </span>
          <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
            공기업 인사이드
          </span>
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6" aria-label="주요 메뉴">
        {(['main', 'tools', 'manage'] as const).map((group) => (
          <div key={group}>
            <div className="px-3 mb-2 text-[11px] font-medium text-slate-400 dark:text-slate-500">
              {GROUP_LABELS[group]}
            </div>
            <ul className="space-y-0.5">
              {NAV_ITEMS.filter((item) => item.group === group).map((item) => {
                const Icon = item.icon;
                const isActive =
                  activeRoute === item.id || (activeRoute === 'detail' && item.id === 'institutions');
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => handleNavClick(item.id)}
                      className={`w-full flex items-center justify-between gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                        isActive
                          ? 'bg-[#0F1D36] text-white dark:bg-blue-600 dark:text-white'
                          : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.id === 'compare' && compareInstitutions.length > 0 && (
                        <span className={`font-mono text-[11px] tabular-nums ${isActive ? 'text-blue-200' : 'text-blue-700 dark:text-blue-400'}`}>
                          {compareInstitutions.length}/4
                        </span>
                      )}
                      {item.id === 'mypage' && bookmarkCount > 0 && (
                        <span className={`font-mono text-[11px] tabular-nums ${isActive ? 'text-blue-200' : 'text-slate-500 dark:text-slate-400'}`}>
                          {bookmarkCount}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-slate-200 p-4 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
        <p className="font-medium text-slate-700 dark:text-slate-300">데이터로 찾는 나의 공공기관</p>
        <p className="mt-1">기준 연봉: 2025 결산 구조</p>
        <p className="mt-0.5">채용 분석: 2022–2026</p>
      </div>
    </div>
  );

  const activeLabel =
    activeRoute === 'detail'
      ? '기관 상세 분석'
      : NAV_ITEMS.find((i) => i.id === activeRoute)?.label ?? '대시보드';

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900 dark:bg-[#0B1220] dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F172A] sticky top-0 h-screen">
        {renderNavContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-64 max-w-[82vw] bg-white dark:bg-[#0F172A] h-full shadow-xl">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="메뉴 닫기"
              className="absolute right-3 top-4 rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <X className="h-5 w-5" />
            </button>
            {renderNavContent()}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar (Clean, single-row, compact on mobile <= 15% viewport) */}
        <header className="sticky top-0 z-30 h-16 shrink-0 border-b border-slate-200 bg-white/95 backdrop-blur-sm dark:border-slate-800 dark:bg-[#0F172A]/95">
          <div className="flex h-full items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="메뉴 열기"
                className="lg:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="hidden sm:flex items-center gap-2 text-sm min-w-0">
                <span className="text-slate-400 dark:text-slate-500 whitespace-nowrap">공기업 인사이드</span>
                <span className="text-slate-300 dark:text-slate-600">/</span>
                <span className="font-semibold text-slate-900 dark:text-white truncate">{activeLabel}</span>
              </div>
              <span className="sm:hidden font-semibold text-sm text-slate-900 dark:text-white truncate">
                {activeLabel}
              </span>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                onGlobalSearchSubmit();
              }}
              className="hidden md:flex flex-1 max-w-md items-center relative"
            >
              <Search className="h-4 w-4 text-slate-400 absolute left-3 pointer-events-none" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => onGlobalSearchChange(e.target.value)}
                placeholder="기관명, 지역, 직렬, 자격증 통합 검색..."
                className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:border-blue-500"
              />
            </form>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={theme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환'}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('ai')}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-[#0F1D36] px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1A2F54] dark:bg-blue-600 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
              >
                <span>AI 질문하기</span>
              </button>
            </div>
          </div>
        </header>

        <main className={`flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto ${compareInstitutions.length > 0 && activeRoute !== 'compare' ? 'pb-28' : 'pb-12'}`}>
          {children}
        </main>
      </div>

      {/* Persistent Institution Comparison Tray */}
      {compareInstitutions.length > 0 && activeRoute !== 'compare' && (
        <div className="fixed bottom-4 left-4 right-4 lg:left-[calc(15rem+1.5rem)] lg:right-6 z-40">
          <div className="mx-auto max-w-4xl flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur-sm dark:border-slate-700 dark:bg-[#111A2E]/95">
            <div className="flex items-center gap-2 overflow-x-auto min-w-0">
              <span className="shrink-0 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap pr-1">
                비교함 <span className="font-mono tabular-nums text-blue-700 dark:text-blue-400">{compareInstitutions.length}/4</span>
              </span>
              {compareInstitutions.map((inst) => (
                <div
                  key={inst.id}
                  className="shrink-0 inline-flex items-center gap-2 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-800 dark:bg-slate-800 dark:text-slate-100"
                >
                  <InstitutionMark shortCode={inst.shortCode} accentColor={inst.accentColor} size="sm" />
                  <span className="max-w-[120px] truncate">{inst.name.replace('(가상)', '')}</span>
                  <button
                    type="button"
                    onClick={() => onRemoveCompare(inst.id)}
                    aria-label={`${inst.name} 비교함에서 제거`}
                    className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex items-center gap-2 shrink-0 justify-end">
              <button
                type="button"
                onClick={onClearCompare}
                className="inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>비우기</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('compare')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F1D36] px-4 py-2 text-xs font-medium text-white hover:bg-[#1A2F54] dark:bg-blue-600 dark:hover:bg-blue-500 whitespace-nowrap"
              >
                <span>비교하기</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
