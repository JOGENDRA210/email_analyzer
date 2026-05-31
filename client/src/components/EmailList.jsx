import { formatDistanceToNow } from 'date-fns';
import { categories } from '../utils/keywordMatcher.js';

function getBorderClass(category) {
  if (categories[category]) {
    return categories[category].color.split(' ')[0].replace('border-', 'border-l-4 border-l-');
  }
  return 'border-l-4 border-l-slate-600';
}

export default function EmailList({ emails, selectedEmailId, onSelectEmail, loadingMore, onLoadMore, hasMore, activeSearch, reviewedEmails }) {
  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-navy">
      <div className="no-print flex items-center justify-between border-b border-slate-800 px-5 py-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">Inbox</h2>
          <p className="font-data text-xs text-slate-500">Filtered by current category and search</p>
        </div>
        <button
          type="button"
          onClick={onLoadMore}
          disabled={!hasMore || loadingMore}
          className="rounded-md border border-slate-700 bg-panelSoft px-4 py-2 text-sm text-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span className="inline-flex items-center gap-2">
            {loadingMore ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-slate-500 border-t-slate-100" /> : null}
            <span>{loadingMore ? 'Loading more...' : hasMore ? 'Load more mails' : 'No more messages'}</span>
          </span>
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
        {emails.length === 0 ? (
          <div className="flex h-full items-center justify-center px-4 text-center text-slate-400">
            <div className="max-w-sm space-y-2">
              <p className="text-base font-medium text-slate-200">No mails loaded yet</p>
              <p className="text-sm leading-6 text-slate-500">
                {activeSearch ? 'Try clearing the search box or loading more mails.' : 'Load more mails from the button above if the inbox is only partially loaded.'}
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {emails.map((email) => {
            const isSelected = selectedEmailId === email.id;
            const isReviewed = reviewedEmails?.has(email.id);
            const age = email.date ? formatDistanceToNow(new Date(email.date), { addSuffix: true }) : '';
            const category = email.category || email.primaryCategory || 'Uncategorized';
            const sender = email.sender || email.from || 'Unknown sender';
            const preview = email.body || email.snippet || '';
            const matchTags = email.matchedCategories?.length ? email.matchedCategories : [category];

            return (
              <button
                key={email.id}
                type="button"
                onClick={() => onSelectEmail(email.id)}
                className={`group w-full rounded-lg border bg-slate-950/70 p-4 text-left transition-all duration-200 ${
                  isSelected ? 'border-blue-500 shadow-[0_0_0_1px_rgba(37,99,235,0.35)]' : 'border-slate-800 hover:border-slate-600 hover:bg-slate-900/50'
                } ${isReviewed ? 'opacity-60' : ''} ${getBorderClass(category)}`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className={`truncate text-base font-semibold ${isReviewed ? 'text-slate-400 line-through' : 'text-slate-100'}`}>{email.subject}</h3>
                      {isReviewed && <span className="rounded-full bg-green-900/30 px-2 py-0.5 font-data text-[10px] uppercase tracking-[0.2em] text-green-300">✓ Reviewed</span>}
                      {matchTags.slice(0, 3).map((tag) => (
                        <span key={tag} className="rounded-full border border-slate-700 bg-slate-900 px-2 py-0.5 font-data text-[10px] uppercase tracking-[0.2em] text-slate-300">
                          {tag}
                        </span>
                      ))}
                    </div>
                    <p className="mt-1 truncate font-data text-sm text-slate-400">From: {sender}</p>
                    <p className={`mt-2 line-clamp-2 leading-6 break-words ${isReviewed ? 'text-slate-500' : 'text-slate-300'}`}>{preview}</p>
                  </div>
                  <div className="text-right font-data text-xs text-slate-500">
                    <div>{age}</div>
                    {activeSearch ? <div className="mt-1 text-blue-300">Search active</div> : null}
                  </div>
                </div>
              </button>
            );
          })}
          </div>
        )}
      </div>
    </div>
  );
}
