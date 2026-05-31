import { highlightText } from '../utils/keywordMatcher.js';

export default function EmailViewer({ email, onExportPdf, onMarkReviewed, reviewed, onClose }) {
  if (!email) {
    return (
      <div className="flex h-full items-center justify-center border-l border-slate-800 bg-panel px-6 text-center text-slate-400">
        Select an email to review the full body, export options, and matched keywords.
      </div>
    );
  }

  const highlighted = highlightText(
    email.body || email.bodyText || email.snippet || '',
    (email.matchedKeywords || []).map((item) => (typeof item === 'string' ? item : item.keyword))
  );
  const sender = email.sender || email.from || 'Unknown sender';
  const category = email.category || email.primaryCategory || 'Uncategorized';

  return (
    <section className="flex h-full min-h-0 min-w-0 flex-col border-l border-slate-800 bg-panel">
      <div className="no-print flex items-center justify-between border-b border-slate-800 px-5 py-4">
        <div>
          <p className="font-data text-xs uppercase tracking-[0.3em] text-slate-500">Email Detail</p>
          <h2 className="mt-1 text-lg font-semibold text-slate-100">{email.subject}</h2>
        </div>
        <button type="button" onClick={onClose} className="rounded-md border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-200 transition-colors hover:bg-slate-800 lg:hidden">
          Close
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
        <div className="space-y-4">
          <div className="animate-fadeIn rounded-lg border border-slate-800 bg-slate-950/60 p-4 transition-colors">
            <div className="grid gap-2 text-sm text-slate-300">
              <div><span className="font-data text-slate-500">From:</span> {sender}</div>
              <div><span className="font-data text-slate-500">Date:</span> {new Date(email.date).toLocaleString()}</div>
              <div><span className="font-data text-slate-500">Category:</span> {category}</div>
            </div>
          </div>

          <div className="animate-fadeIn rounded-lg border border-slate-800 bg-slate-950/60 p-4 transition-colors">
            <div className="mb-3 flex flex-wrap gap-2">
              {(email.matchedCategories || []).map((category) => (
                <span key={category} className="rounded-full border border-blue-500/40 bg-blue-500/10 px-3 py-1 font-data text-[11px] uppercase tracking-[0.24em] text-blue-200 transition-all">
                  {category}
                </span>
              ))}
              {reviewed ? (
                <span className="animate-slideIn rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 font-data text-[11px] uppercase tracking-[0.24em] text-emerald-200">
                  ✓ Reviewed
                </span>
              ) : null}
            </div>
            <div className="prose max-w-none prose-invert prose-p:leading-7 prose-pre:bg-slate-900">
              {email.bodyHtml ? (
                <div dangerouslySetInnerHTML={{ __html: email.bodyHtml }} />
              ) : (
                <div className="whitespace-pre-wrap break-words font-data text-sm leading-7 text-slate-200">
                  {highlighted.map((segment, index) => (
                    <span key={`${segment.text}-${index}`} className={segment.match ? 'rounded bg-yellow-400/20 text-yellow-100 transition-colors' : ''}>
                      {segment.text}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="no-print flex flex-wrap gap-3">
            <button
              type="button"
              onClick={onMarkReviewed}
              disabled={reviewed}
              className={`rounded-md border px-4 py-2 text-sm font-medium transition-all ${
                reviewed
                  ? 'border-emerald-700/40 bg-emerald-950/40 text-emerald-200/60 cursor-not-allowed'
                  : 'border-emerald-700 bg-emerald-950 text-emerald-100 hover:bg-emerald-900 active:scale-95'
              }`}
            >
              {reviewed ? '✓ Marked Reviewed' : 'Mark as Reviewed (space)'}
            </button>
            <button
              type="button"
              onClick={() => onExportPdf(email)}
              className="rounded-md border border-blue-700 bg-blue-950 px-4 py-2 text-sm font-medium text-blue-100 transition-all hover:bg-blue-900 active:scale-95"
            >
              Export as PDF
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="rounded-md border border-slate-700 bg-slate-900 px-4 py-2 text-sm font-medium text-slate-100 transition-all hover:bg-slate-800 active:scale-95"
            >
              Print View
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
