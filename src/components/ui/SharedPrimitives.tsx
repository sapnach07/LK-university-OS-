import React from 'react';
import { MasteryLevel } from '../../core/types';

export const MASTERY_LABELS: Record<MasteryLevel, string> = {
  non_compris: 'Non compris',
  difficile: 'Difficile',
  moyen: 'Moyen',
  bien_compris: 'Bien compris',
  parfaitement_maitrise: 'Parfaitement maîtrisé',
};

export const MASTERY_TEXT_COLORS: Record<MasteryLevel, string> = {
  non_compris: 'text-rose-700 dark:text-rose-400',
  difficile: 'text-amber-700 dark:text-amber-400',
  moyen: 'text-slate-600 dark:text-slate-300',
  bien_compris: 'text-blue-700 dark:text-blue-400',
  parfaitement_maitrise: 'text-emerald-700 dark:text-emerald-400',
};

export const MASTERY_BAR_COLORS: Record<MasteryLevel, string> = {
  non_compris: '#e11d48',
  difficile: '#d97706',
  moyen: '#64748b',
  bien_compris: '#2563eb',
  parfaitement_maitrise: '#059669',
};

export const DAY_NAMES: Record<number, string> = {
  1: 'Lundi',
  2: 'Mardi',
  3: 'Mercredi',
  4: 'Jeudi',
  5: 'Vendredi',
  6: 'Samedi',
  7: 'Dimanche',
};

export const lkInputClass = 'lk-input px-3.5 py-2.5 text-sm';
export const lkSelectClass = 'lk-input px-3 py-2.5 text-sm cursor-pointer';
export const lkTextareaClass = 'lk-input px-3.5 py-2.5 text-sm leading-relaxed';

export function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'LK';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function SectionHeader({
  title,
  subtitle,
  kicker,
  action,
}: {
  title: string;
  subtitle?: string;
  kicker?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between mb-7">
      <div className="min-w-0">
        {kicker && (
          <div className="text-xs font-medium tracking-wide mb-1.5" style={{ color: 'var(--lk-accent-text)' }}>
            {kicker}
          </div>
        )}
        <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight leading-tight text-slate-900 dark:text-slate-50">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-2xl leading-relaxed">
            {subtitle}
          </p>
        )}
      </div>
      {action && <div className="flex flex-wrap items-center gap-2.5 shrink-0">{action}</div>}
    </div>
  );
}

export function Panel({
  children,
  className = '',
  variant = 'default',
}: {
  children: React.ReactNode;
  className?: string;
  variant?: 'default' | 'elevated' | 'subtle' | 'open';
}) {
  if (variant === 'open') {
    return <section className={`${className}`}>{children}</section>;
  }
  const surfaceClass =
    variant === 'elevated'
      ? 'lk-glass-elevated rounded-3xl p-6'
      : variant === 'subtle'
      ? 'lk-glass-subtle rounded-2xl p-5'
      : 'lk-glass rounded-3xl p-5 sm:p-6';

  return <section className={`${surfaceClass} ${className}`}>{children}</section>;
}

export function GlassGroup({
  children,
  title,
  description,
  className = '',
}: {
  children: React.ReactNode;
  title?: string;
  description?: string;
  className?: string;
}) {
  return (
    <section className={className}>
      {(title || description) && (
        <div className="px-2 mb-2.5">
          {title && (
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
          )}
          {description && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{description}</p>
          )}
        </div>
      )}
      <div className="lk-glass rounded-3xl lk-divide-y overflow-hidden">{children}</div>
    </section>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className = '',
}: {
  options: { value: T; label: string; count?: number }[];
  value: T;
  onChange: (val: T) => void;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`lk-seg-track inline-flex flex-wrap items-center gap-1 p-1 rounded-2xl ${className}`}
    >
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-xl transition-all duration-200 whitespace-nowrap shrink-0 cursor-pointer ${
              active
                ? 'lk-seg-active font-semibold'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <span>{opt.label}</span>
            {opt.count !== undefined && (
              <span className="ml-1.5 font-mono-nums opacity-65">{opt.count}</span>
            )}
          </button>
        );
      })}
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
    <div className="lk-glass-subtle rounded-3xl px-6 py-10 text-center">
      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
      <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 lk-btn-primary inline-flex items-center justify-center px-5 py-2.5 text-sm font-medium rounded-2xl whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function PrimaryButton({
  children,
  onClick,
  type = 'button',
  disabled = false,
  className = '',
}: {
  children: React.ReactNode;
  onClick?: () => void;
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`lk-btn-primary inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-2xl disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 ${className}`}
    >
      {children}
    </button>
  );
}

export function SecondaryButton({
  children,
  onClick,
  type = 'button',
  disabled = false,
  className = '',
}: {
  children: React.ReactNode;
  onClick?: () => void;
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`lk-btn-secondary inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium rounded-2xl disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 ${className}`}
    >
      {children}
    </button>
  );
}

export function ProgressRing({
  value,
  max,
  size = 112,
  strokeWidth = 9,
  thresholdRatio,
  label,
  sublabel,
}: {
  value: number;
  max: number;
  size?: number;
  strokeWidth?: number;
  thresholdRatio?: number;
  label: string;
  sublabel?: string;
}) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const ratio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const dashOffset = circumference * (1 - ratio);

  let thresholdDot: { x: number; y: number } | null = null;
  if (thresholdRatio !== undefined && thresholdRatio > 0 && thresholdRatio < 1) {
    const angle = thresholdRatio * 2 * Math.PI - Math.PI / 2;
    thresholdDot = {
      x: size / 2 + radius * Math.cos(angle),
      y: size / 2 + radius * Math.sin(angle),
    };
  }

  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-slate-900/10 dark:text-white/10"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--lk-accent)"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{ transition: 'stroke-dashoffset 500ms cubic-bezier(0.16, 1, 0.3, 1)' }}
        />
        {thresholdDot && (
          <circle
            cx={thresholdDot.x}
            cy={thresholdDot.y}
            r={3.5}
            fill="currentColor"
            className="text-slate-900 dark:text-white"
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
        <span className="text-xl font-semibold font-mono-nums text-slate-900 dark:text-white leading-none">
          {label}
        </span>
        {sublabel && (
          <span className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-none">
            {sublabel}
          </span>
        )}
      </div>
    </div>
  );
}
