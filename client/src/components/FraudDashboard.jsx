function formatPercent(value = 0) {
  return `${Math.round(Number(value) || 0)}%`;
}

function StatCard({ label, value, helper }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 shadow-lg shadow-black/20">
      <div className="font-data text-[11px] uppercase tracking-[0.28em] text-slate-500">{label}</div>
      <div className="mt-2 text-2xl font-semibold text-slate-50">{value}</div>
      {helper ? <div className="mt-1 text-sm text-slate-400">{helper}</div> : null}
    </div>
  );
}

function RankedList({ title, items, emptyText, renderItem }) {
  return (
    <section className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 shadow-lg shadow-black/20">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold uppercase tracking-[0.24em] text-slate-200">{title}</h3>
        <span className="font-data text-[11px] uppercase tracking-[0.24em] text-slate-500">Top signals</span>
      </div>
      {items.length ? (
        <div className="space-y-3">{items.map((item, index) => renderItem(item, index))}</div>
      ) : (
        <div className="rounded-lg border border-slate-800 bg-slate-900/40 px-4 py-5 text-sm text-slate-400">{emptyText}</div>
      )}
    </section>
  );
}

function TrendBars({ points = [] }) {
  const maxCount = Math.max(...points.map((point) => Number(point.count) || 0), 1);
  return (
    <div className="space-y-3">
      {points.length ? points.map((point) => {
        const count = Number(point.count) || 0;
        const width = Math.max(6, Math.round((count / maxCount) * 100));
        return (
          <div key={point.day} className="grid gap-2 sm:grid-cols-[110px_1fr_48px] sm:items-center">
            <div className="font-data text-xs uppercase tracking-[0.22em] text-slate-500">{point.day}</div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-900">
              <div className="h-full rounded-full bg-gradient-to-r from-blue-500 to-cyan-400" style={{ width: `${width}%` }} />
            </div>
            <div className="text-right font-data text-xs text-slate-300">{count}</div>
          </div>
        );
      }) : <div className="text-sm text-slate-400">No trend data in this window yet.</div>}
    </div>
  );
}

export default function FraudDashboard({ data, loading, error, onRefresh }) {
  if (loading) {
    return (
      <div className="flex h-full items-center justify-center px-6 py-10 text-slate-400">
        <div className="flex flex-col items-center gap-3">
          <div className="h-10 w-10 animate-spin rounded-full border-2 border-slate-700 border-t-cyan-400" />
          <div className="text-sm tracking-wide">Loading fraud dashboard...</div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-full items-center justify-center px-6 py-10 text-center text-red-200">
        <div>
          <div className="text-lg font-semibold">Dashboard unavailable</div>
          <div className="mt-2 text-sm text-red-100/80">{error}</div>
          {onRefresh ? (
            <button
              type="button"
              onClick={onRefresh}
              className="mt-4 rounded-md border border-red-700 bg-red-950 px-4 py-2 text-sm font-medium text-red-100"
            >
              Retry
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  const total = Number(data?.total || 0);
  const avgConfidence = Number(data?.avgConfidence || 0);
  const duplicateCount = Number(data?.duplicateCount || 0);
  const manualReviewCount = Number(data?.manualReviewCount || 0);
  const escalatedCount = Number(data?.escalatedCount || 0);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-data text-xs uppercase tracking-[0.3em] text-slate-500">Fraud Intelligence</p>
          <h2 className="mt-1 text-2xl font-semibold text-slate-50">Operational dashboard</h2>
          <div className="mt-2 text-sm text-slate-400">Last {data?.windowDays || 14} days of complaint intelligence.</div>
        </div>
        {onRefresh ? (
          <button
            type="button"
            onClick={onRefresh}
            className="rounded-md border border-slate-700 bg-slate-900 px-4 py-2 text-sm font-medium text-slate-100 transition hover:bg-slate-800"
          >
            Refresh
          </button>
        ) : null}
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <StatCard label="Total complaints" value={total} helper="Processed in the current window" />
        <StatCard label="Avg confidence" value={formatPercent(avgConfidence)} helper="Across loaded records" />
        <StatCard label="Duplicates" value={duplicateCount} helper="Semantic or intel repeats" />
        <StatCard label="Manual review" value={manualReviewCount} helper="Queued for analyst review" />
        <StatCard label="Escalated" value={escalatedCount} helper="Marked as urgent" />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[1.2fr_0.8fr]">
        <section className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 shadow-lg shadow-black/20">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold uppercase tracking-[0.24em] text-slate-200">Trend line</h3>
            <span className="font-data text-[11px] uppercase tracking-[0.24em] text-slate-500">Daily volume</span>
          </div>
          <TrendBars points={data?.dailyTrends || []} />
        </section>

        <RankedList
          title="Status mix"
          items={data?.statusCounts || []}
          emptyText="No status breakdown available yet."
          renderItem={(item) => (
            <div key={item.status} className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/40 px-3 py-2">
              <span className="text-sm text-slate-200">{item.status}</span>
              <span className="rounded-full bg-slate-900 px-2.5 py-1 font-data text-xs text-slate-300">{item.count}</span>
            </div>
          )}
        />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <RankedList
          title="Top categories"
          items={data?.categoryCounts || []}
          emptyText="No category data yet."
          renderItem={(item) => (
            <div key={item.category} className="space-y-2 rounded-lg border border-slate-800 bg-slate-900/40 p-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-slate-200">{item.category}</span>
                <span className="font-data text-xs text-slate-300">{item.count}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                <div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400" style={{ width: `${Math.min(100, Math.max(8, (Number(item.count) || 0) * 12))}%` }} />
              </div>
            </div>
          )}
        />

        <RankedList
          title="Fraud indicators"
          items={data?.topFraudIndicators || []}
          emptyText="No fraud signals yet."
          renderItem={(item) => (
            <div key={item.indicator} className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/40 px-3 py-2">
              <span className="text-sm text-slate-200">{item.indicator}</span>
              <span className="rounded-full bg-slate-900 px-2.5 py-1 font-data text-xs text-slate-300">{item.count}</span>
            </div>
          )}
        />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <RankedList
          title="Semantic matches"
          items={data?.topSemanticMatches || []}
          emptyText="No semantic matches yet."
          renderItem={(item) => (
            <div key={`${item.label}-${item.category}`} className="space-y-2 rounded-lg border border-slate-800 bg-slate-900/40 p-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-slate-200">{item.label}</span>
                <span className="font-data text-xs text-slate-300">{item.count}</span>
              </div>
              <div className="flex flex-wrap gap-2 text-xs text-slate-400">
                <span className="rounded-full border border-slate-700 px-2 py-1">{item.category}</span>
                <span className="rounded-full border border-slate-700 px-2 py-1">Similarity {item.avg_similarity}</span>
                <span className="rounded-full border border-slate-700 px-2 py-1">Duplicates {item.duplicate_count}</span>
              </div>
            </div>
          )}
        />

        <RankedList
          title="Intel clusters"
          items={data?.topIntelClusters || []}
          emptyText="No intel clusters yet."
          renderItem={(item) => (
            <div key={`${item.signal_type}:${item.signal_value}`} className="space-y-2 rounded-lg border border-slate-800 bg-slate-900/40 p-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-slate-200">{item.signal_value}</span>
                <span className="font-data text-xs text-slate-300">{item.complaint_count}</span>
              </div>
              <div className="flex flex-wrap gap-2 text-xs text-slate-400">
                <span className="rounded-full border border-slate-700 px-2 py-1">{item.signal_type}</span>
                <span className="rounded-full border border-slate-700 px-2 py-1">{item.sample_category || 'Uncategorized'}</span>
              </div>
            </div>
          )}
        />
      </div>

      <section className="mt-5 rounded-xl border border-slate-800 bg-slate-950/60 p-4 shadow-lg shadow-black/20">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold uppercase tracking-[0.24em] text-slate-200">Recent high risk items</h3>
          <span className="font-data text-[11px] uppercase tracking-[0.24em] text-slate-500">Sorted by confidence</span>
        </div>
        <div className="overflow-hidden rounded-lg border border-slate-800">
          <div className="grid grid-cols-[1fr_140px_110px_88px] gap-3 border-b border-slate-800 bg-slate-900/60 px-3 py-2 text-[11px] uppercase tracking-[0.22em] text-slate-500">
            <div>Subject</div>
            <div>Category</div>
            <div>Confidence</div>
            <div>Status</div>
          </div>
          <div className="divide-y divide-slate-800">
            {(data?.recentHighRisk || []).length ? data.recentHighRisk.map((item) => (
              <div key={item.id} className="grid grid-cols-[1fr_140px_110px_88px] gap-3 px-3 py-3 text-sm text-slate-200">
                <div className="truncate">
                  <div className="truncate">{item.subject || '(no subject)'}</div>
                  <div className="truncate text-xs text-slate-500">{item.sender || 'Unknown sender'}</div>
                </div>
                <div className="truncate text-slate-300">{item.primary_category || 'Uncategorized'}</div>
                <div className="font-data text-slate-300">{item.confidence || 0}</div>
                <div className="font-data text-slate-400">{item.status || 'NEW'}</div>
              </div>
            )) : (
              <div className="px-3 py-6 text-sm text-slate-400">No high-risk complaints yet.</div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
