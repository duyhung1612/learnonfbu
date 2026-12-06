export function PageLoadingSkeleton() {
  return (
    <div className="min-h-screen bg-slate-50">
      <div className="h-1 w-full bg-blue-100 overflow-hidden">
        <div className="h-full w-1/2 fbu-shimmer bg-blue-700 rounded-r" />
      </div>
      <div className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-blue-700 flex items-center justify-center text-white font-bold text-xs">
              FBU
            </div>
            <span className="text-base font-bold text-slate-900">
              Learn on FBU
            </span>
          </div>
          <div className="h-9 w-36 fbu-shimmer rounded-xl" />
        </div>
      </div>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-6">
        <div className="space-y-2">
          <div className="h-7 w-64 fbu-shimmer rounded-lg" />
          <div className="h-4 w-80 fbu-shimmer rounded-lg" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-28 fbu-shimmer rounded-2xl border border-slate-200 p-5"
            />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="h-72 fbu-shimmer rounded-2xl border border-slate-200" />
          <div className="h-72 fbu-shimmer rounded-2xl border border-slate-200" />
        </div>
      </main>
    </div>
  );
}
