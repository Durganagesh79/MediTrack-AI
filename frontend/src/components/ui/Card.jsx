import React from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';

export function Card({ children, className = '', interactive = false, padding = 'p-5 sm:p-6', ...props }) {
  return (
    <div
      className={`mt-card ${interactive ? 'mt-card-interactive' : ''} ${padding} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({ title, subtitle, action, icon: Icon }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
      <div className="flex items-start gap-3 min-w-0">
        {Icon && (
          <div className="w-9 h-9 rounded-[var(--radius-md)] bg-[var(--color-mint)] text-[var(--color-primary)] flex items-center justify-center shrink-0">
            <Icon className="w-[18px] h-[18px]" />
          </div>
        )}
        <div className="min-w-0">
          <h2 className="section-title truncate">{title}</h2>
          {subtitle && <p className="meta-label mt-0.5">{subtitle}</p>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function StatCard({
  title,
  value,
  description,
  icon: Icon,
  tone = 'teal',
  trend,
  onClick,
}) {
  const toneStyles = {
    teal: 'bg-[var(--color-mint)] text-[var(--color-primary)]',
    navy: 'bg-[var(--color-surface-muted)] text-[var(--color-heading)]',
    success: 'bg-[var(--color-success-bg)] text-[var(--color-success)]',
    warning: 'bg-[var(--color-warning-bg)] text-[var(--color-warning)]',
    danger: 'bg-[var(--color-danger-bg)] text-[var(--color-danger)]',
    info: 'bg-[var(--color-info-bg)] text-[var(--color-info)]',
  };

  return (
    <div
      onClick={onClick}
      className={`mt-card mt-card-interactive p-5 flex flex-col justify-between ${onClick ? 'cursor-pointer' : ''}`}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">{title}</span>
        {Icon && (
          <div className={`w-9 h-9 rounded-[var(--radius-md)] flex items-center justify-center shrink-0 ${toneStyles[tone] || toneStyles.teal}`}>
            <Icon className="w-[18px] h-[18px]" />
          </div>
        )}
      </div>

      <div className="mt-3 flex items-baseline justify-between gap-2">
        <div className="text-[28px] leading-none font-extrabold font-display text-[var(--color-heading)] tabular-nums">
          {value}
        </div>
        {trend !== undefined && trend !== null && (
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums ${
              trend >= 0
                ? 'bg-[var(--color-success-bg)] text-[var(--color-success-text)]'
                : 'bg-[var(--color-danger-bg)] text-[var(--color-danger-text)]'
            }`}
          >
            {trend >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
            {trend >= 0 ? `+${trend}%` : `${trend}%`}
          </span>
        )}
      </div>

      {description && <p className="mt-2.5 meta-label leading-relaxed">{description}</p>}
    </div>
  );
}
