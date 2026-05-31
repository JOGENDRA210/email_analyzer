import { useEffect, useMemo, useRef, useState } from 'react';
import { detectProvider, getAuthSuggestion, getImapDefaults, getImapHostCandidates } from '../utils/authFlow.js';

function getMailHint(email) {
  const suggestion = getAuthSuggestion(email);
  return suggestion.helper;
}

export default function LoginPanel({ onGoogleLogin, onMicrosoftLogin, onImapLogin, onAuthenticated, error }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [imapHost, setImapHost] = useState('');
  const [imapPort, setImapPort] = useState('993');
  const [imapTls, setImapTls] = useState(true);
  const [loading, setLoading] = useState(false);
  const [localError, setLocalError] = useState('');
  const previousEmailRef = useRef('');
  const manualImapHostRef = useRef(false);

  const provider = useMemo(() => detectProvider(email), [email]);
  const suggestion = useMemo(() => getAuthSuggestion(email), [email]);
  const imapHostOptions = useMemo(() => getImapHostCandidates(email), [email]);
  const advancedImapVisible = provider === 'unknown' && Boolean(email.trim());
  const hint = getMailHint(email);

  useEffect(() => {
    if (!advancedImapVisible) {
      return;
    }

    const defaults = getImapDefaults(email);
    const emailDomain = String(email || '').trim().toLowerCase().split('@')[1] || '';
    const emailChanged = previousEmailRef.current !== email;
    const genericHost = emailDomain ? [`imap.${emailDomain}`, `webmail.${emailDomain}`, `mail.${emailDomain}`] : [];
    const shouldReplaceCurrentHost = genericHost.includes(String(imapHost || '').trim().toLowerCase()) && defaults.host && String(imapHost || '').trim().toLowerCase() !== defaults.host.toLowerCase();

    if (emailChanged || shouldReplaceCurrentHost) {
      previousEmailRef.current = email;
      manualImapHostRef.current = false;
      setImapHost(defaults.host || '');
    } else if (!manualImapHostRef.current) {
      setImapHost((current) => current || defaults.host || '');
    }

    setImapPort((current) => current || String(defaults.port || 993));
    setImapTls((current) => current ?? Boolean(defaults.tls));
  }, [advancedImapVisible, email, imapHost]);

  async function handleContinue() {
    setLocalError('');

    if (!email.trim()) {
      setLocalError('Enter an email address first.');
      return;
    }

    if (provider === 'google') {
      onGoogleLogin();
      return;
    }

    if (provider === 'microsoft') {
      onMicrosoftLogin();
      return;
    }

    setLocalError('');
    if (provider === 'imap' || advancedImapVisible) {
      if (!password.trim()) {
        setLocalError('Enter your mailbox password or app password.');
        return;
      }

      if (advancedImapVisible && !imapHost.trim()) {
        setLocalError('Enter your IMAP host.');
        return;
      }

      setLoading(true);
      try {
        await onImapLogin({
          email: email.trim(),
          password,
          ...(advancedImapVisible ? {
            host: imapHost.trim(),
            port: Number(imapPort) || 993,
            tls: Boolean(imapTls)
          } : {})
        });
        await onAuthenticated();
      } catch (submitError) {
        setLocalError(submitError?.message || 'IMAP sign-in failed.');
      } finally {
        setLoading(false);
      }
    }
  }

  return (
    <div className="relative flex min-h-full items-center justify-center overflow-hidden bg-[radial-gradient(circle_at_top,_rgba(56,189,248,0.14),_transparent_34%),linear-gradient(180deg,#08111f_0%,#0f1729_45%,#0c1421_100%)] px-6 py-10 text-slate-100">
      <div className="absolute inset-0 opacity-40 [background-image:linear-gradient(rgba(148,163,184,0.08)_1px,transparent_1px),linear-gradient(90deg,rgba(148,163,184,0.08)_1px,transparent_1px)] [background-size:32px_32px]" />
      <div className="relative grid w-full max-w-6xl gap-8 lg:grid-cols-[1.05fr_0.95fr]">
        <section className="flex flex-col justify-center gap-6 text-left">
          <div className="inline-flex w-fit items-center gap-2 rounded-full border border-sky-500/20 bg-sky-500/10 px-4 py-2 text-xs uppercase tracking-[0.35em] text-sky-200">
            Secure Entry
          </div>
          <div className="max-w-2xl space-y-4">
            <h1 className="text-4xl font-semibold tracking-tight text-white sm:text-5xl">CyberCell Inbox Intelligence</h1>
            <p className="max-w-xl text-base leading-7 text-slate-300 sm:text-lg">
              Enter your email once, then the app routes you to the right sign-in method: Google OAuth for Gmail, Microsoft OAuth for Outlook, or IMAP for everything else.
            </p>
          </div>
          <div className="grid gap-3 text-sm text-slate-300 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4">
              <div className="font-medium text-white">Google</div>
              <div className="mt-2 leading-6 text-slate-400">OAuth2 + Gmail API + secure token storage.</div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4">
              <div className="font-medium text-white">Microsoft</div>
              <div className="mt-2 leading-6 text-slate-400">OAuth + Microsoft Graph for Outlook inbox access.</div>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-4">
              <div className="font-medium text-white">IMAP</div>
              <div className="mt-2 leading-6 text-slate-400">Works for Yahoo, Zoho, iCloud, and enterprise mail.</div>
            </div>
          </div>
        </section>

        <section className="rounded-[28px] border border-slate-800 bg-slate-950/85 p-6 shadow-2xl shadow-black/35 backdrop-blur-xl sm:p-8">
          <div className="space-y-2 text-left">
            <p className="font-data text-xs uppercase tracking-[0.35em] text-sky-300">Sign In</p>
            <h2 className="text-2xl font-semibold text-white">Choose the right provider automatically</h2>
            <p className="text-sm leading-6 text-slate-400">Type an address or use a provider shortcut. Gmail and Outlook are routed through OAuth; everything else falls back to IMAP.</p>
          </div>

          <form onSubmit={(event) => { event.preventDefault(); handleContinue(); }} className="mt-6 space-y-4 text-left">
            <div className="space-y-2">
              <label className="font-data text-xs uppercase tracking-[0.3em] text-slate-500">Email Address</label>
              <input
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setLocalError('');
                }}
                placeholder="someone@company.com"
                className="w-full rounded-2xl border border-slate-700 bg-slate-900/80 px-4 py-3 text-slate-100 outline-none transition placeholder:text-slate-500 focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20"
              />
              <p className="text-xs leading-6 text-slate-500">{hint}</p>
            </div>

            <button
              type="submit"
              className="inline-flex w-full items-center justify-center rounded-2xl border border-sky-500/30 bg-sky-500 px-5 py-3.5 font-semibold text-white transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {suggestion.label}
            </button>
          </form>

          <div className="my-6 flex items-center gap-4 text-slate-600">
            <div className="h-px flex-1 bg-slate-800" />
            <span className="font-data text-xs uppercase tracking-[0.35em]">Or</span>
            <div className="h-px flex-1 bg-slate-800" />
          </div>

          <div className="space-y-3">
            <button
              type="button"
              onClick={onGoogleLogin}
              className={`inline-flex w-full items-center justify-center rounded-2xl border px-5 py-3 font-semibold transition ${provider === 'google' ? 'border-blue-400 bg-blue-500/15 text-blue-100' : 'border-slate-700 bg-slate-900/80 text-slate-100 hover:border-slate-500'}`}
            >
              Continue with Google
            </button>
            <button
              type="button"
              onClick={onMicrosoftLogin}
              className={`inline-flex w-full items-center justify-center rounded-2xl border px-5 py-3 font-semibold transition ${provider === 'microsoft' ? 'border-cyan-400 bg-cyan-500/15 text-cyan-100' : 'border-slate-700 bg-slate-900/80 text-slate-100 hover:border-slate-500'}`}
            >
              Continue with Microsoft
            </button>
          </div>

          {provider === 'imap' ? (
            <form onSubmit={(event) => { event.preventDefault(); handleContinue(); }} className="mt-6 space-y-4 rounded-2xl border border-slate-800 bg-slate-950/70 p-5 text-left">
              <div>
                <h3 className="text-sm font-semibold uppercase tracking-[0.24em] text-slate-300">Direct Email Login</h3>
                <p className="mt-2 text-sm leading-6 text-slate-400">Use your email and password. The app will auto-detect IMAP host, port, and TLS settings for your domain.</p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="space-y-2 sm:col-span-2">
                  <span className="font-data text-xs uppercase tracking-[0.24em] text-slate-500">Email</span>
                  <input value={email} onChange={(event) => setEmail(event.target.value)} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-slate-100 outline-none focus:border-sky-500" />
                </label>
                <label className="space-y-2 sm:col-span-2">
                  <span className="font-data text-xs uppercase tracking-[0.24em] text-slate-500">Password / App Password</span>
                  <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-slate-100 outline-none focus:border-sky-500" />
                </label>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="inline-flex w-full items-center justify-center rounded-2xl border border-emerald-500/30 bg-emerald-500 px-5 py-3 font-semibold text-white transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {loading ? 'Signing in...' : 'Sign in with IMAP'}
              </button>
            </form>
          ) : null}

          {advancedImapVisible ? (
            <form onSubmit={(event) => { event.preventDefault(); handleContinue(); }} className="mt-6 space-y-4 rounded-2xl border border-amber-500/25 bg-amber-500/8 p-5 text-left">
              <div>
                <h3 className="text-sm font-semibold uppercase tracking-[0.24em] text-amber-200">Advanced IMAP Settings</h3>
                <p className="mt-2 text-sm leading-6 text-slate-400">Provider detection did not recognize this domain. Enter your IMAP server details manually to continue.</p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="space-y-2 sm:col-span-2">
                  <span className="font-data text-xs uppercase tracking-[0.24em] text-slate-500">IMAP Host</span>
                  <input list="imap-host-options" value={imapHost} onChange={(event) => { manualImapHostRef.current = true; setImapHost(event.target.value); }} placeholder="imap.example.com" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-slate-100 outline-none focus:border-amber-400" />
                  {imapHostOptions.length > 0 ? (
                    <>
                      <datalist id="imap-host-options">
                        {imapHostOptions.map((host) => (
                          <option key={host} value={host} />
                        ))}
                      </datalist>
                      <p className="text-xs leading-6 text-amber-200/80">
                        Try: {imapHostOptions.join(' or ')}
                      </p>
                    </>
                  ) : null}
                </label>
                <label className="space-y-2">
                  <span className="font-data text-xs uppercase tracking-[0.24em] text-slate-500">Port</span>
                  <input value={imapPort} onChange={(event) => setImapPort(event.target.value)} inputMode="numeric" placeholder="993" className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-slate-100 outline-none focus:border-amber-400" />
                </label>
                <label className="flex items-center gap-3 rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-sm text-slate-300">
                  <input type="checkbox" checked={imapTls} onChange={(event) => setImapTls(event.target.checked)} className="h-4 w-4 rounded border-slate-500 bg-slate-800 text-amber-400 focus:ring-amber-400" />
                  Use TLS
                </label>
                <label className="space-y-2 sm:col-span-2">
                  <span className="font-data text-xs uppercase tracking-[0.24em] text-slate-500">Password / App Password</span>
                  <input
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="Enter your IMAP password"
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 px-4 py-3 text-slate-100 outline-none focus:border-amber-400"
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="inline-flex w-full items-center justify-center rounded-2xl border border-amber-500/30 bg-amber-500 px-5 py-3 font-semibold text-white transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-70"
              >
                {loading ? 'Signing in...' : 'Sign in with Advanced IMAP'}
              </button>
            </form>
          ) : null}

          {(localError || error) ? <p className="mt-4 rounded-xl border border-red-900/60 bg-red-950/50 px-4 py-3 text-sm text-red-200">{localError || error}</p> : null}
        </section>
      </div>
    </div>
  );
}
