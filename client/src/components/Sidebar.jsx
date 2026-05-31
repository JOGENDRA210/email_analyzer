import { categories } from '../utils/keywordMatcher.js';

export default function Sidebar({ activeCategory, onSelectCategory, customSearch, onCustomSearchChange, counts, totalCount }) {
  return (
    <aside className="no-print flex h-full w-full flex-col gap-4 border-r border-slate-800 bg-panel p-4 lg:w-80">
      <div>
        <p className="font-data text-xs uppercase tracking-[0.32em] text-slate-500">Filters</p>
        <h2 className="mt-2 text-lg font-semibold text-slate-100">Complaint Categories</h2>
      </div>
      <button
        type="button"
        onClick={() => onSelectCategory('')}
        className={`flex w-full items-center justify-between rounded-lg border px-3 py-3 text-left transition ${
          activeCategory === ''
            ? 'border-blue-500 bg-blue-500/15 text-slate-50'
            : 'border-slate-800 bg-slate-950/40 text-slate-300 hover:border-slate-600 hover:bg-slate-900/80'
        }`}
      >
        <span>All Emails</span>
        <span className="rounded-full bg-slate-900 px-2.5 py-1 font-data text-xs text-slate-300">{totalCount || 0}</span>
      </button>
      <button
        type="button"
        onClick={() => onSelectCategory('NON_COMPLAINT')}
        className={`flex w-full items-center justify-between rounded-lg border px-3 py-3 text-left transition ${
          activeCategory === 'NON_COMPLAINT'
            ? 'border-amber-500 bg-amber-500/15 text-slate-50'
            : 'border-slate-800 bg-slate-950/40 text-slate-300 hover:border-slate-600 hover:bg-slate-900/80'
        }`}
      >
        <span>Non Complaint</span>
        <span className="rounded-full bg-slate-900 px-2.5 py-1 font-data text-xs text-slate-300">{counts.NON_COMPLAINT || 0}</span>
      </button>
      <div className="space-y-2 overflow-y-auto pr-1">
        {Object.entries(categories).map(([name, config]) => {
          const isActive = activeCategory === name;
          return (
            <button
              key={name}
              type="button"
              onClick={() => onSelectCategory(name)}
              className={`flex w-full items-center justify-between rounded-lg border px-3 py-3 text-left transition ${
                isActive
                  ? 'border-blue-500 bg-blue-500/15 text-slate-50'
                  : 'border-slate-800 bg-slate-950/40 text-slate-300 hover:border-slate-600 hover:bg-slate-900/80'
              }`}
            >
              <span className="flex items-center gap-3">
                <span className={`h-3 w-3 rounded-full border ${config.color.split(' ')[0]}`} />
                <span>{name}</span>
              </span>
              <span className="rounded-full bg-slate-900 px-2.5 py-1 font-data text-xs text-slate-300">{counts[name] || 0}</span>
            </button>
          );
        })}
      </div>
      <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
        <label className="mb-2 block font-data text-xs uppercase tracking-[0.28em] text-slate-500">Custom Search</label>
        <input
          value={customSearch}
          onChange={(event) => onCustomSearchChange(event.target.value)}
          placeholder="Search subject or body"
          className="w-full rounded-md border border-slate-700 bg-slate-900 px-3 py-2 font-data text-sm text-slate-100 outline-none placeholder:text-slate-500 focus:border-blue-500"
        />
      </div>
    </aside>
  );
}
