import React from 'react';
import type { VerificationStatus, MatchStatus, PostingStatus } from '../../types/schema';

export function InstitutionMark({
  shortCode,
  accentColor,
  size = 'md',
}: {
  shortCode: string;
  accentColor: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const sizeClass =
    size === 'sm'
      ? 'h-8 w-8 text-[11px] rounded-lg'
      : size === 'lg'
        ? 'h-12 w-12 text-sm rounded-xl'
        : 'h-9 w-9 text-xs rounded-lg';

  return (
    <div
      className={`${sizeClass} shrink-0 flex items-center justify-center font-mono font-semibold text-white tracking-tight select-none`}
      style={{ backgroundColor: accentColor }}
      aria-hidden="true"
    >
      {shortCode}
    </div>
  );
}

export function VerificationText({ status }: { status: VerificationStatus }) {
  const colorMap: Record<VerificationStatus, string> = {
    VERIFIED: 'text-emerald-700 dark:text-emerald-400',
    DEMO: 'text-blue-700 dark:text-blue-400',
    UNVERIFIED: 'text-slate-600 dark:text-slate-400',
    MISSING: 'text-amber-700 dark:text-amber-400',
    CONFLICT: 'text-rose-700 dark:text-rose-400',
  };
  const labelMap: Record<VerificationStatus, string> = {
    VERIFIED: '검증됨 (VERIFIED)',
    DEMO: '데모 (DEMO)',
    UNVERIFIED: '미검증 (UNVERIFIED)',
    MISSING: '누락 (MISSING)',
    CONFLICT: '상충 (CONFLICT)',
  };
  return <span className={`font-medium text-xs ${colorMap[status]}`}>{labelMap[status]}</span>;
}

export function MatchStatusText({ status }: { status: MatchStatus }) {
  const colorMap: Record<MatchStatus, string> = {
    '지원 조건 충족': 'text-emerald-700 dark:text-emerald-400 font-semibold',
    '추가 준비 필요': 'text-amber-700 dark:text-amber-400 font-semibold',
    '지원 불가': 'text-rose-700 dark:text-rose-400 font-semibold',
    '정보 부족으로 판단 불가': 'text-slate-600 dark:text-slate-400 font-semibold',
  };
  return <span className={`text-xs ${colorMap[status]}`}>{status}</span>;
}

export function PostingStatusText({ status }: { status: PostingStatus }) {
  const map: Record<PostingStatus, { label: string; cls: string }> = {
    ACTIVE: { label: '접수중', cls: 'text-emerald-700 dark:text-emerald-400 font-semibold' },
    CLOSING_SOON: { label: '마감임박', cls: 'text-amber-700 dark:text-amber-400 font-semibold' },
    UPCOMING: { label: '채용예정', cls: 'text-blue-700 dark:text-blue-400 font-semibold' },
    CLOSED: { label: '마감됨', cls: 'text-slate-500 dark:text-slate-400 font-medium' },
  };
  const item = map[status];
  return <span className={`text-xs whitespace-nowrap ${item.cls}`}>{item.label}</span>;
}

export function SectionHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h2 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          {title}
        </h2>
        {description && (
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{description}</p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function KpiMetric({
  label,
  value,
  subtext,
  accent,
}: {
  label: string;
  value: string;
  subtext?: string;
  accent?: 'default' | 'blue' | 'emerald' | 'amber';
}) {
  const valueClass =
    accent === 'blue'
      ? 'text-blue-700 dark:text-blue-400'
      : accent === 'emerald'
        ? 'text-emerald-700 dark:text-emerald-400'
        : accent === 'amber'
          ? 'text-amber-700 dark:text-amber-400'
          : 'text-slate-900 dark:text-slate-100';

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111A2E]">
      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</div>
      <div className={`mt-2 text-2xl font-bold tracking-tight tabular-nums font-mono ${valueClass}`}>
        {value}
      </div>
      {subtext && (
        <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">{subtext}</div>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-6 py-12 text-center dark:border-slate-700 dark:bg-[#111A2E]/60">
      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
      <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600 dark:text-slate-400">
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 inline-flex items-center justify-center rounded-lg bg-[#0F1D36] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1A2F54] dark:bg-blue-600 dark:hover:bg-blue-500"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function LoadingSkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111A2E]">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center justify-between gap-4 animate-pulse">
          <div className="flex items-center gap-3 flex-1">
            <div className="h-8 w-8 rounded-lg bg-slate-200 dark:bg-slate-800" />
            <div className="space-y-1.5 flex-1">
              <div className="h-3.5 w-1/3 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-3 w-1/2 rounded bg-slate-100 dark:bg-slate-800/60" />
            </div>
          </div>
          <div className="h-4 w-20 rounded bg-slate-200 dark:bg-slate-800" />
        </div>
      ))}
    </div>
  );
}

export function DemoDataNotice({
  mode,
  lastUpdated,
  onOpenAdmin,
  onSwitchMode,
}: {
  mode: 'DEMO' | 'LIVE';
  lastUpdated: string;
  onOpenAdmin?: () => void;
  onSwitchMode?: (nextMode: 'LIVE' | 'DEMO') => void;
}) {
  const isLive = mode === 'LIVE';
  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 md:flex-row md:items-center md:justify-between dark:border-slate-800 dark:bg-[#111A2E] dark:text-slate-300">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className={`font-semibold ${isLive ? 'text-emerald-700 dark:text-emerald-400' : 'text-blue-700 dark:text-blue-400'}`}>
          {isLive ? '실데이터 모드 (LIVE)' : '데모 모드 (DEMO)'}
        </span>
        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
        <span>
          {isLive
            ? 'ALIO 2025 결산 공식 확인 수치 기반입니다. 전산직 별도 급여·미확인 항목은 미공개로 표시하며 가상 데이터와 혼합하지 않습니다.'
            : '현재 화면은 기능 검증용 가상(DEMO) 데이터셋입니다. 실제 공공기관 수치를 보려면 LIVE 모드로 전환하세요.'}
        </span>
        <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">·</span>
        <span className="tabular-nums font-mono">업데이트 {lastUpdated}</span>
      </div>
      <div className="flex items-center gap-3 shrink-0">
        {onSwitchMode && (
          <div className="inline-flex rounded-lg border border-slate-200 p-0.5 dark:border-slate-700" role="group" aria-label="데이터 모드 전환">
            <button
              type="button"
              onClick={() => onSwitchMode('LIVE')}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                isLive
                  ? 'bg-[#0F1D36] text-white dark:bg-emerald-600'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
              }`}
            >
              LIVE 실데이터
            </button>
            <button
              type="button"
              onClick={() => onSwitchMode('DEMO')}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                !isLive
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
              }`}
            >
              DEMO 테스트
            </button>
          </div>
        )}
        {onOpenAdmin && (
          <button
            type="button"
            onClick={onOpenAdmin}
            className="shrink-0 font-medium text-[#0F1D36] underline-offset-4 hover:underline dark:text-blue-400 whitespace-nowrap"
          >
            출처·관리
          </button>
        )}
      </div>
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && (
          <div className="text-xs font-medium text-blue-700 dark:text-blue-400">{eyebrow}</div>
        )}
        <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          {title}
        </h1>
        {description && (
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{description}</p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export function Card({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#111A2E] ${className}`}
    >
      {children}
    </div>
  );
}

export function SectionTitle({
  title,
  subtitle,
}: {
  title: string;
  subtitle?: string;
}) {
  return (
    <div>
      <h2 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
        {title}
      </h2>
      {subtitle && (
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
      )}
    </div>
  );
}

export function PrimaryButton({
  children,
  onClick,
  disabled,
  type = 'button',
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  type?: 'button' | 'submit';
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F1D36] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#1A2F54] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500 whitespace-nowrap"
    >
      {children}
    </button>
  );
}

export function VerificationBadge({ status }: { status: VerificationStatus }) {
  return <VerificationText status={status} />;
}

