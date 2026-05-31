function formatAuthProvider(authProvider) {
  switch (authProvider) {
    case 'google-oauth':
      return 'Google';
    case 'microsoft-oauth':
      return 'Microsoft';
    case 'imap':
      return 'IMAP';
    default:
      return 'Signed in';
  }
}

export default function Header({ officer, onLogout, totalLoaded, activeFilter, isDemo = false, authProvider = '' }) {
  const authLabel = formatAuthProvider(authProvider);

  return (
    <header className="no-print border-b border-slate-800 bg-navy/95 px-6 py-4 backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-data text-xs uppercase tracking-[0.32em] text-blue-300">Cyber Cell Operations</p>
          <h1 className="mt-1 text-2xl font-semibold text-slate-100">CyberCell Inbox Intelligence</h1>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <div className="text-sm font-medium text-slate-200">{officer?.name || 'Officer'}</div>
            <div className="font-data text-xs text-slate-400">{officer?.email || `${authLabel} session`}</div>
          </div>
          {officer?.photo ? (
            <img src={officer.photo} alt={officer.name} className="h-11 w-11 rounded-full border border-slate-700 object-cover" />
          ) : (
            <div className="flex h-11 w-11 items-center justify-center rounded-full border border-slate-700 bg-slate-800 text-sm font-semibold text-slate-200">OC</div>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="rounded-md border border-red-700 bg-red-950 px-4 py-2 text-sm font-medium text-red-200 transition hover:bg-red-900"
          >
            Logout
          </button>
        </div>
      </div>
      {isDemo ? (
        <div className="mt-3">
          <span className="rounded-full border border-amber-700 bg-amber-950/80 px-3 py-1 text-xs font-medium text-amber-200">Demo Mode</span>
        </div>
      ) : null}
      <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-slate-400">
        <span className="rounded-full border border-slate-700 bg-panelSoft px-3 py-1 font-data">Loaded: {totalLoaded}</span>
        <span className="rounded-full border border-slate-700 bg-panelSoft px-3 py-1">Active filter: {activeFilter || 'None'}</span>
      </div>
    </header>
  );
}
