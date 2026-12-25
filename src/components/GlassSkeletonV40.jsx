export function GlassSkeletonBlock({ className = '' }) {
  return (
    <div
      aria-hidden="true"
      className={`lf-shimmer rounded-2xl bg-slate-200/55 dark:bg-white/[0.06] ${className}`}
    />
  );
}

export function RouteSkeletonV40() {
  return (
    <div className="min-h-screen pb-32 md:pb-16 pt-8 md:pt-32 px-4 md:px-8 max-w-7xl mx-auto" role="status" aria-label="Memuat halaman">
      <div className="mb-7 space-y-2.5">
        <GlassSkeletonBlock className="h-3 w-32 rounded-full" />
        <GlassSkeletonBlock className="h-9 w-56 rounded-2xl" />
      </div>
      <div className="liquid-nav rounded-[2.2rem] p-6 md:p-8 mb-5 space-y-5">
        <GlassSkeletonBlock className="h-3.5 w-36 rounded-full" />
        <GlassSkeletonBlock className="h-12 w-64 max-w-full rounded-2xl" />
        <div className="grid grid-cols-2 gap-3 pt-2">
          <GlassSkeletonBlock className="h-20 rounded-[1.4rem]" />
          <GlassSkeletonBlock className="h-20 rounded-[1.4rem]" />
        </div>
      </div>
      <div className="grid md:grid-cols-2 gap-5">
        <GlassSkeletonBlock className="h-44 rounded-[2rem]" />
        <GlassSkeletonBlock className="h-44 rounded-[2rem]" />
      </div>
    </div>
  );
}

export function DashboardSkeletonV40() {
  return (
    <div className="space-y-5" role="status" aria-label="Memuat data dashboard">
      <div className="liquid-nav rounded-[2.2rem] p-5 md:p-6">
        <GlassSkeletonBlock className="h-3 w-28 rounded-full mb-3" />
        <div className="grid md:grid-cols-3 gap-3">
          <GlassSkeletonBlock className="h-20 rounded-2xl" />
          <GlassSkeletonBlock className="h-20 rounded-2xl" />
          <GlassSkeletonBlock className="h-20 rounded-2xl" />
        </div>
      </div>
      <div className="grid md:grid-cols-2 gap-5">
        <div className="liquid-nav rounded-[2.2rem] p-5 md:p-6 space-y-4">
          <GlassSkeletonBlock className="h-4 w-40 rounded-full" />
          <GlassSkeletonBlock className="h-28 w-full rounded-2xl" />
        </div>
        <div className="liquid-nav rounded-[2.2rem] p-5 md:p-6 space-y-3">
          <GlassSkeletonBlock className="h-4 w-36 rounded-full" />
          <GlassSkeletonBlock className="h-3 w-full rounded-full" />
          <GlassSkeletonBlock className="h-7 w-full rounded-xl" />
          <GlassSkeletonBlock className="h-7 w-5/6 rounded-xl" />
          <GlassSkeletonBlock className="h-7 w-4/6 rounded-xl" />
        </div>
      </div>
    </div>
  );
}

export function WalletGridSkeletonV40() {
  return (
    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5" role="status" aria-label="Memuat daftar dompet">
      {[1, 2, 3].map((item) => (
        <div key={item} className="liquid-nav rounded-[2rem] p-6 space-y-5">
          <div className="flex items-center justify-between">
            <GlassSkeletonBlock className="h-7 w-20 rounded-full" />
            <GlassSkeletonBlock className="h-9 w-9 rounded-xl" />
          </div>
          <div className="space-y-2">
            <GlassSkeletonBlock className="h-3.5 w-24 rounded-full" />
            <GlassSkeletonBlock className="h-8 w-44 rounded-xl" />
          </div>
          <div className="grid grid-cols-3 gap-3 pt-4 border-t border-white/40 dark:border-white/10">
            <GlassSkeletonBlock className="h-8 rounded-lg" />
            <GlassSkeletonBlock className="h-8 rounded-lg" />
            <GlassSkeletonBlock className="h-8 rounded-lg" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ReportListSkeletonV40() {
  return (
    <div className="space-y-4" role="status" aria-label="Memuat daftar transaksi">
      {[1, 2].map((group) => (
        <div key={group} className="rounded-[1.9rem] border border-white/60 dark:border-white/10 bg-white/30 dark:bg-white/[0.025] overflow-hidden">
          <div className="px-5 py-4 flex items-center justify-between gap-4 bg-white/30 dark:bg-white/[0.03]">
            <GlassSkeletonBlock className="h-4 w-32 rounded-full" />
            <GlassSkeletonBlock className="h-4 w-44 rounded-full" />
          </div>
          <div className="divide-y divide-white/40 dark:divide-white/10 px-4">
            {[1, 2, 3].map((row) => (
              <div key={row} className="py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <GlassSkeletonBlock className="w-10 h-10 rounded-2xl shrink-0" />
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <GlassSkeletonBlock className="h-3.5 w-40 max-w-full rounded-full" />
                    <GlassSkeletonBlock className="h-3 w-56 max-w-full rounded-full" />
                  </div>
                </div>
                <GlassSkeletonBlock className="h-4 w-24 rounded-full shrink-0" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
