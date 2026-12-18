export function PageLoadingSkeleton({
  mode = "public",
}: {
  mode?: "public" | "admin" | "teacher" | "student";
}) {
  const maxWidthClass = mode === "public" ? "max-w-6xl" : "max-w-7xl";

  return (
    <div className="flex-1 bg-[var(--background)]">
      <div className="h-0.5 w-full overflow-hidden bg-blue-100/70">
        <div className="h-full w-1/2 fbu-shimmer rounded-r bg-blue-600" />
      </div>

      {mode === "public" ? (
        <main className={`mx-auto w-full ${maxWidthClass} px-4 py-6 sm:px-6 sm:py-8 space-y-6`}>
          <div className="h-48 sm:h-56 fbu-shimmer rounded-3xl border border-slate-200/70" />
          <div className="space-y-3">
            <div className="h-6 w-56 fbu-shimmer rounded-lg" />
            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-40 fbu-shimmer rounded-2xl border border-slate-200/70"
                />
              ))}
            </div>
          </div>
        </main>
      ) : (
        <main className={`mx-auto w-full ${maxWidthClass} px-4 py-8 sm:px-6 space-y-6`}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-2">
              <div className="h-6 w-56 fbu-shimmer rounded-lg" />
              <div className="h-4 w-72 fbu-shimmer rounded-lg" />
            </div>
            <div className="h-9 w-36 fbu-shimmer rounded-xl" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div
                key={i}
                className="h-24 fbu-shimmer rounded-2xl border border-slate-200/70"
              />
            ))}
          </div>
          <div className="h-64 fbu-shimmer rounded-2xl border border-slate-200/70" />
        </main>
      )}
    </div>
  );
}
