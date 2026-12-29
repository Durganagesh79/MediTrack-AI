import React from 'react';

export function SkeletonBlock({ className = 'h-4 w-full' }) {
  return <div className={`mt-skeleton ${className}`} aria-hidden="true" />;
}

export function DashboardSkeleton() {
  return (
    <div className="mt-page-stack" aria-busy="true" aria-label="Loading view">
      <div className="mt-card p-6 space-y-3">
        <SkeletonBlock className="h-7 w-64" />
        <SkeletonBlock className="h-4 w-80 max-w-full" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="mt-card p-5 space-y-3">
            <SkeletonBlock className="h-3 w-28" />
            <SkeletonBlock className="h-8 w-20" />
            <SkeletonBlock className="h-3 w-36" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 mt-card p-6 space-y-4">
          <SkeletonBlock className="h-5 w-48" />
          {[1, 2, 3].map((i) => (
            <SkeletonBlock key={i} className="h-16 w-full rounded-[var(--radius-md)]" />
          ))}
        </div>
        <div className="lg:col-span-5 mt-card p-6 space-y-4">
          <SkeletonBlock className="h-5 w-40" />
          <SkeletonBlock className="h-48 w-full rounded-[var(--radius-md)]" />
        </div>
      </div>
    </div>
  );
}
