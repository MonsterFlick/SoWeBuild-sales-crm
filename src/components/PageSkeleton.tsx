import React from "react";

export function PageSkeleton() {
  return (
    <div className="min-h-screen bg-alabaster lg:flex">
      <div className="hidden lg:block lg:w-64 lg:shrink-0 lg:border-r lg:border-hairline lg:bg-surface" />
      <div className="flex-1 px-4 py-6 sm:px-6">
        <div className="mx-auto max-w-6xl space-y-5 animate-pulse">
          <div className="h-8 w-48 rounded-xl bg-hairline-light" />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="swb-card h-24 bg-paper" />
            ))}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="swb-card h-36 bg-paper" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
