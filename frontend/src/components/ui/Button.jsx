import React from 'react';
import { Loader2 } from 'lucide-react';

const VARIANTS = {
  primary: 'bg-[var(--color-primary-dark)] hover:bg-[var(--color-primary-hover)] text-white shadow-[var(--shadow-xs)]',
  navy: 'bg-[var(--color-navy-surface)] hover:bg-[#193B5C] text-white shadow-[var(--shadow-xs)]',
  secondary:
    'bg-[var(--color-surface)] hover:bg-[var(--color-surface-subtle)] text-[var(--color-text)] border border-[var(--color-border-strong)] hover:border-[var(--color-primary)] shadow-[var(--shadow-xs)]',
  tertiary: 'bg-transparent hover:bg-[var(--color-surface-muted)] text-[var(--color-text)]',
  danger:
    'bg-[var(--color-danger-bg)] hover:opacity-90 text-[var(--color-danger-text)] border border-[var(--color-danger-border)]',
  dangerSolid: 'bg-[#B42318] hover:bg-[#912018] text-white shadow-[var(--shadow-xs)]',
  icon: 'bg-[var(--color-surface)] hover:bg-[var(--color-surface-muted)] text-[var(--color-muted)] hover:text-[var(--color-text)] border border-[var(--color-border)]',
};

const SIZES = {
  sm: 'px-3 py-1.5 text-xs min-h-[36px]',
  md: 'px-4 py-2 text-sm min-h-[40px]',
  lg: 'px-5 py-2.5 text-sm min-h-[44px]',
  icon: 'w-9 h-9 p-0',
};

export default function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  icon: Icon,
  children,
  className = '',
  type = 'button',
  ...props
}) {
  const vClass = VARIANTS[variant] || VARIANTS.primary;
  const sClass = variant === 'icon' ? SIZES.icon : SIZES[size] || SIZES.md;

  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`mt-btn ${vClass} ${sClass} ${className}`}
      {...props}
    >
      {loading ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : Icon ? <Icon className="w-4 h-4 shrink-0" /> : null}
      {children}
    </button>
  );
}
