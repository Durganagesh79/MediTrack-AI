import React from 'react';
import Button from './Button';

export default function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  actionIcon,
}) {
  return (
    <div className="rounded-[var(--radius-lg)] border border-dashed border-[var(--color-border-strong)] bg-[var(--color-surface-subtle)] px-6 py-10 text-center flex flex-col items-center">
      {Icon && (
        <div className="w-12 h-12 rounded-[var(--radius-lg)] bg-[var(--color-mint)] text-[var(--color-primary)] flex items-center justify-center mb-3.5">
          <Icon className="w-6 h-6" />
        </div>
      )}
      <h3 className="text-base font-bold text-[var(--color-navy)] m-0">{title}</h3>
      {description && (
        <p className="text-xs sm:text-sm text-[var(--color-muted)] max-w-md mt-1.5 leading-relaxed">
          {description}
        </p>
      )}
      {actionLabel && onAction && (
        <div className="mt-5">
          <Button variant="primary" size="sm" icon={actionIcon} onClick={onAction}>
            {actionLabel}
          </Button>
        </div>
      )}
    </div>
  );
}

