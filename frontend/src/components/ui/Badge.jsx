import React from 'react';
import { AlertCircle, CheckCircle2, Clock, Info, MinusCircle } from 'lucide-react';

const STYLES = {
  pending: {
    cls: 'bg-[var(--color-surface-subtle)] text-[var(--color-text-secondary)] border-[var(--color-border-strong)]',
    icon: Clock,
  },
  taken: {
    cls: 'bg-[var(--color-success-bg)] text-[var(--color-success-text)] border-[var(--color-success-border)]',
    icon: CheckCircle2,
  },
  missed: {
    cls: 'bg-[var(--color-danger-bg)] text-[var(--color-danger-text)] border-[var(--color-danger-border)]',
    icon: AlertCircle,
  },
  skipped: {
    cls: 'bg-[var(--color-warning-bg)] text-[var(--color-warning-text)] border-[var(--color-warning-border)]',
    icon: MinusCircle,
  },
  low: {
    cls: 'bg-[var(--color-success-bg)] text-[var(--color-success-text)] border-[var(--color-success-border)]',
    icon: CheckCircle2,
  },
  moderate: {
    cls: 'bg-[var(--color-warning-bg)] text-[var(--color-warning-text)] border-[var(--color-warning-border)]',
    icon: AlertCircle,
  },
  high: {
    cls: 'bg-[var(--color-danger-bg)] text-[var(--color-danger-text)] border-[var(--color-danger-border)]',
    icon: AlertCircle,
  },
  info: {
    cls: 'bg-[var(--color-info-bg)] text-[var(--color-info-text)] border-[var(--color-info-border)]',
    icon: Info,
  },
  mint: {
    cls: 'bg-[var(--color-mint)] text-[var(--color-primary)] border-[var(--color-mint-border)]',
    icon: CheckCircle2,
  },
};

export default function Badge({ tone = 'pending', children, showIcon = true, className = '' }) {
  const cfg = STYLES[tone] || STYLES.pending;
  const Icon = cfg.icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${cfg.cls} ${className}`}
    >
      {showIcon && <Icon className="w-3 h-3 shrink-0" />}
      <span>{children}</span>
    </span>
  );
}
