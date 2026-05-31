import { useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import { jsPDF } from 'jspdf';
import Header from './components/Header.jsx';
import Sidebar from './components/Sidebar.jsx';
import EmailList from './components/EmailList.jsx';
import EmailViewer from './components/EmailViewer.jsx';
import FraudDashboard from './components/FraudDashboard.jsx';
import LoginPanel from './components/LoginPanel.jsx';
import { categories, normalizeCategoryName } from './utils/keywordMatcher.js';
import { exportEmailsAsCSV } from './utils/exportCSV.js';

const apiOrigin = String(import.meta.env.VITE_API_URL || '').trim().replace(/\/$/, '');

function buildApiUrl(path) {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return apiOrigin ? `${apiOrigin}${normalizedPath}` : normalizedPath;
}

const api = axios.create({
  baseURL: apiOrigin || '',
  withCredentials: true
});

function isGmailScopeError(error) {
  const code = error.response?.data?.code;
  const message = String(error.response?.data?.error || error.message || '').toLowerCase();
  return code === 'GMAIL_SCOPE_REQUIRED' || message.includes('insufficient authentication scopes') || message.includes('gmail permission is missing');
}

function sanitizeText(value = '') {
  return String(value).toLowerCase();
}

function normalizePrimaryCategory(email) {
  return normalizeCategoryName(email.category || email.primaryCategory || 'Uncategorized');
}

function filterEmails(emails, activeCategory, customSearch) {
  const query = sanitizeText(customSearch).trim();
  const normalizedActiveCategory = activeCategory ? normalizeCategoryName(activeCategory) : '';
  return emails.filter((email) => {
    const primaryCategory = normalizePrimaryCategory(email);
    const categoryMatch = !normalizedActiveCategory || primaryCategory === normalizedActiveCategory;
    const searchMatch = !query || sanitizeText(`${email.subject || ''} ${email.sender || email.from || ''} ${email.snippet || ''} ${email.body || email.bodyText || ''}`).includes(query);
    return categoryMatch && searchMatch;
  }).map((email) => ({
    ...email,
    matchedCategories: [normalizePrimaryCategory(email)],
    category: normalizePrimaryCategory(email),
    primaryCategory: normalizePrimaryCategory(email)
  }));
}

export default function App() {
  const [officer, setOfficer] = useState(null);
  const [viewMode, setViewMode] = useState('inbox');
  const [emails, setEmails] = useState([]);
  const [pageToken, setPageToken] = useState(null);
  const [selectedEmailId, setSelectedEmailId] = useState(null);
  const [selectedEmail, setSelectedEmail] = useState(null);
  const [activeCategory, setActiveCategory] = useState('');
  const [customSearch, setCustomSearch] = useState('');
  const [dashboardData, setDashboardData] = useState(null);
  const [loadingDashboard, setLoadingDashboard] = useState(false);
  const [dashboardError, setDashboardError] = useState('');
  const [dashboardRefreshKey, setDashboardRefreshKey] = useState(0);
  const [reviewedEmails, setReviewedEmails] = useState(() => {
    const stored = localStorage.getItem('reviewedEmails');
    return stored ? new Set(JSON.parse(stored)) : new Set();
  });
  const [loading, setLoading] = useState(true);
  const [loadingFilter, setLoadingFilter] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [inboxNotice, setInboxNotice] = useState('');
  const [authProvider, setAuthProvider] = useState('');
  const sentinelRef = useRef(null);
  const autoLoadEnabledRef = useRef(false);
  const pendingControllersRef = useRef(new Set());
  const classificationCacheRef = useRef(new Map());

  function clearPreviousInbox() {
    autoLoadEnabledRef.current = false;
    classificationCacheRef.current.clear();

    try {
      pendingControllersRef.current.forEach((controller) => controller.abort());
    } catch (error) {
      // ignore abort errors during session transitions
    }

    pendingControllersRef.current.clear();

    setEmails([]);
    setPageToken(null);
    setSelectedEmail(null);
    setSelectedEmailId(null);
    setInboxNotice('');
    setIsDemoMode(false);
    setLoading(true);
    setLoadingFilter(false);
    setReviewedEmails(new Set());
    setViewMode('inbox');
    setDashboardData(null);
    setDashboardError('');
    setDashboardRefreshKey(0);
  }

  function clearFilters() {
    setActiveCategory('');
    setCustomSearch('');
  }

  function clearClassificationCache() {
    classificationCacheRef.current.clear();
  }

  function resetSessionState() {
    clearPreviousInbox();
    clearFilters();
    clearClassificationCache();
  }

  function handleMissingGmailScope() {
    resetSessionState();
    setIsAuthenticated(false);
    setOfficer(null);
    setError('Google inbox access is missing. Sign in again with Google.');
  }

  function handleGoogleLogin() {
    resetSessionState();
    window.location.href = buildApiUrl('/auth/google/start');
  }

  function handleMicrosoftLogin() {
    resetSessionState();
    window.location.href = buildApiUrl('/auth/microsoft/start');
  }

  async function handleImapLogin(credentials) {
    resetSessionState();
    const response = await sendApi({
      url: '/auth/imap',
      method: 'post',
      data: credentials
    });

    return response.data;
  }

  function handleSelectCategory(category) {
    setActiveCategory(category);
  }

  function handleSelectView(mode) {
    setViewMode(mode);
  }

  async function sendApi(requestConfig) {
    const controller = new AbortController();
    pendingControllersRef.current.add(controller);
    try {
      const response = await api.request({ signal: controller.signal, ...requestConfig });
      return response;
    } finally {
      pendingControllersRef.current.delete(controller);
    }
  }

  async function loadMoreEmails() {
    if (!pageToken || loadingMore) {
      return;
    }

    setLoadingMore(true);
    try {
      const response = await sendApi({
        url: '/api/emails',
        method: 'get',
        params: { limit: 50, pageToken }
      });
      setEmails((current) => [...current, ...(response.data.emails || [])]);
      setIsDemoMode(Boolean(response.data.source === 'demo'));
      setInboxNotice(response.data.warning || '');
      setPageToken(response.data.nextPageToken || null);
    } catch (loadMoreError) {
      if (isGmailScopeError(loadMoreError)) {
        await sendApi({ url: '/auth/logout', method: 'post' }).catch(() => {});
        handleMissingGmailScope();
        return;
      }
      const message = loadMoreError.response?.data?.error || 'Failed to load more emails.';
      setError(message);
    } finally {
      setLoadingMore(false);
    }
  }

  // Persist reviewed emails to localStorage
  useEffect(() => {
    localStorage.setItem('reviewedEmails', JSON.stringify([...reviewedEmails]));
  }, [reviewedEmails]);

  async function refreshSession() {
    const response = await sendApi({ url: '/auth/me', method: 'get' });
    resetSessionState();
    setIsAuthenticated(response.data.authenticated);
    setOfficer(response.data.officer);
    setAuthProvider(response.data.authProvider || '');

    if (response.data.authenticated) {
      setError('');
    }

    return response.data;
  }

  useEffect(() => {
    let mounted = true;

    async function loadSession() {
      try {
        const response = await refreshSession();
        if (!mounted) {
          return;
        }
      } catch (sessionError) {
        if (mounted) {
          setError('Unable to check session state.');
        }
      }
    }

    loadSession();
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      return undefined;
    }

    let mounted = true;
    const isInitialLoad = emails.length === 0;
    setLoading(isInitialLoad);
    setLoadingFilter(!isInitialLoad);

    async function loadEmails() {
      try {
        const response = await sendApi({
          url: '/api/emails',
          method: 'get',
          params: { limit: 50 }
        });
        if (!mounted) {
          return;
        }
        const nextEmails = response.data.emails || [];
        setEmails(nextEmails);
        setPageToken(response.data.nextPageToken || null);
        setIsDemoMode(Boolean(response.data.source === 'demo'));
        setInboxNotice(response.data.warning || '');
        setSelectedEmailId(null);
        setSelectedEmail(null);
        autoLoadEnabledRef.current = true;
      } catch (loadError) {
        if (mounted) {
          if (isGmailScopeError(loadError)) {
            await sendApi({ url: '/auth/logout', method: 'post' }).catch(() => {});
            handleMissingGmailScope();
            return;
          }
          setError(loadError.response?.data?.error || 'Failed to load inbox.');
        }
      } finally {
        if (mounted) {
          setLoading(false);
          setLoadingFilter(false);
        }
      }
    }

    loadEmails();
    return () => {
      mounted = false;
    };
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated || viewMode !== 'dashboard') {
      return undefined;
    }

    let mounted = true;

    async function loadDashboard() {
      setLoadingDashboard(true);
      setDashboardError('');

      try {
        const response = await sendApi({
          url: '/api/complaints/dashboard',
          method: 'get',
          params: { days: 14, limit: 8 }
        });

        if (mounted) {
          setDashboardData(response.data);
        }
      } catch (dashboardLoadError) {
        if (mounted) {
          setDashboardError(dashboardLoadError.response?.data?.error || 'Failed to load fraud dashboard.');
        }
      } finally {
        if (mounted) {
          setLoadingDashboard(false);
        }
      }
    }

    loadDashboard();
    return () => {
      mounted = false;
    };
  }, [isAuthenticated, viewMode, dashboardRefreshKey]);

  useEffect(() => {
    if (!selectedEmailId) {
      setSelectedEmail(null);
      return;
    }

    let mounted = true;

    async function loadEmailDetails() {
      try {
        const response = await sendApi({ url: `/api/emails/${selectedEmailId}`, method: 'get' });
        if (mounted) {
          setSelectedEmail({
            ...response.data,
            matchedCategories: [normalizePrimaryCategory(response.data)],
            category: normalizePrimaryCategory(response.data),
            primaryCategory: normalizePrimaryCategory(response.data)
          });
        }
      } catch (detailError) {
        if (mounted) {
          if (isGmailScopeError(detailError)) {
            await sendApi({ url: '/auth/logout', method: 'post' }).catch(() => {});
            handleMissingGmailScope();
            return;
          }
          setError(detailError.response?.data?.error || 'Failed to load email details.');
        }
      }
    }

    loadEmailDetails();
    return () => {
      mounted = false;
    };
  }, [selectedEmailId, customSearch]);

  const filteredEmails = useMemo(() => filterEmails(emails, activeCategory, customSearch), [emails, activeCategory, customSearch]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      async ([entry]) => {
        if (!entry.isIntersecting || !autoLoadEnabledRef.current) {
          return;
        }

        await loadMoreEmails();
      },
      { rootMargin: '200px' }
    );

    if (sentinelRef.current) {
      observer.observe(sentinelRef.current);
    }

    return () => observer.disconnect();
  }, [pageToken, loadingMore]);

  const selectedFilteredEmail = selectedEmail || filteredEmails.find((email) => email.id === selectedEmailId);
  const categoryCounts = useMemo(() => {
    return Object.fromEntries(
      [...new Set(emails.map((email) => normalizePrimaryCategory(email)))].map((category) => [category, emails.filter((email) => normalizePrimaryCategory(email) === category).length])
    );
  }, [emails]);

  async function handleLogout() {
    resetSessionState();
    setIsAuthenticated(false);
    setOfficer(null);
    setError('');

    try {
      await sendApi({ url: '/auth/logout', method: 'post' });
    } catch (err) {
      // ignore logout errors - proceed to clear client state and redirect anyway
    }

    window.location.href = '/';
  }

  function handleExportPdf(email) {
    const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
    const margin = 40;
    let cursorY = margin;

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(16);
    pdf.text('CyberCell Inbox Intelligence', margin, cursorY);
    cursorY += 28;

    pdf.setFontSize(12);
    pdf.setFont('helvetica', 'normal');
    pdf.text(`Subject: ${email.subject || ''}`, margin, cursorY);
    cursorY += 18;
    pdf.text(`From: ${email.sender || email.from || ''}`, margin, cursorY);
    cursorY += 18;
    pdf.text(`Date: ${new Date(email.date).toLocaleString()}`, margin, cursorY);
    cursorY += 24;

    const lines = pdf.splitTextToSize(email.body || email.bodyText || email.snippet || '', 500);
    pdf.text(lines, margin, cursorY);
    pdf.save(`cybercell-email-${email.id}.pdf`);
  }

  function handleMarkReviewed() {
    if (!selectedEmailId) {
      return;
    }

    setReviewedEmails((current) => new Set([...current, selectedEmailId]));
  }

  function handleExportCSV() {
    exportEmailsAsCSV(filteredEmails);
  }

  if (!isAuthenticated) {
    return <LoginPanel onGoogleLogin={handleGoogleLogin} onMicrosoftLogin={handleMicrosoftLogin} onImapLogin={handleImapLogin} onAuthenticated={refreshSession} error={error} />;
  }

  return (
    <div className="flex min-h-full flex-col bg-navy text-slate-100">
      <Header officer={officer} onLogout={handleLogout} totalLoaded={emails.length} activeFilter={activeCategory || 'All Emails'} isDemo={isDemoMode} authProvider={authProvider} />
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <Sidebar
          activeCategory={activeCategory}
          onSelectCategory={handleSelectCategory}
          customSearch={customSearch}
          onCustomSearchChange={setCustomSearch}
          counts={categoryCounts}
          totalCount={emails.length}
        />
        <main className="flex min-h-0 flex-1 flex-col">
          <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
            <div>
              <p className="font-data text-xs uppercase tracking-[0.3em] text-slate-500">Operational Summary</p>
              <div className="mt-1 text-sm text-slate-300">{viewMode === 'dashboard' ? 'Fraud intelligence overview for the active account' : `${filteredEmails.length} filtered emails from ${emails.length} loaded messages`}</div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleSelectView('inbox')}
                className={`rounded-md border px-4 py-2 text-sm font-medium transition ${viewMode === 'inbox' ? 'border-blue-500 bg-blue-500/15 text-blue-100' : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'}`}
              >
                Inbox
              </button>
              <button
                type="button"
                onClick={() => handleSelectView('dashboard')}
                className={`rounded-md border px-4 py-2 text-sm font-medium transition ${viewMode === 'dashboard' ? 'border-cyan-500 bg-cyan-500/15 text-cyan-100' : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'}`}
              >
                Fraud Dashboard
              </button>
              {viewMode === 'inbox' ? (
                <button
                  type="button"
                  onClick={handleExportCSV}
                  className="rounded-md border border-blue-700 bg-blue-950 px-4 py-2 text-sm font-medium text-blue-100"
                >
                  Export Filtered Emails as CSV
                </button>
              ) : null}
              {viewMode === 'dashboard' ? (
                <button
                  type="button"
                  onClick={() => setDashboardRefreshKey((current) => current + 1)}
                  className="rounded-md border border-cyan-700 bg-cyan-950 px-4 py-2 text-sm font-medium text-cyan-100"
                >
                  Refresh View
                </button>
              ) : null}
            </div>
          </div>
          {inboxNotice ? (
            <div className="border-b border-amber-900/50 bg-amber-950/40 px-5 py-3 text-sm text-amber-100">
              {inboxNotice}
            </div>
          ) : null}
          {viewMode === 'dashboard' ? (
            <FraudDashboard data={dashboardData} loading={loadingDashboard} error={dashboardError} onRefresh={() => handleSelectView('dashboard')} />
          ) : (
            <div className="relative grid min-h-0 flex-1 lg:grid-cols-[1fr_1fr]">
              <div className="min-h-0 min-w-0 border-r border-slate-800">
                {loading ? (
                  <div className="flex h-full items-center justify-center text-slate-400">
                    <div className="flex flex-col items-center gap-3">
                      <div className="h-10 w-10 animate-spin rounded-full border-2 border-slate-700 border-t-blue-500" />
                      <div className="text-sm tracking-wide">Loading mails...</div>
                    </div>
                  </div>
                ) : (
                  <EmailList
                    emails={filteredEmails}
                    selectedEmailId={selectedEmailId}
                    onSelectEmail={setSelectedEmailId}
                    loadingMore={loadingMore}
                    onLoadMore={loadMoreEmails}
                    hasMore={Boolean(pageToken)}
                    activeSearch={customSearch}
                    reviewedEmails={reviewedEmails}
                  />
                )}
                <div ref={sentinelRef} className="h-1" />
              </div>
              <EmailViewer
                email={selectedFilteredEmail}
                onExportPdf={handleExportPdf}
                onMarkReviewed={handleMarkReviewed}
                reviewed={selectedEmailId ? reviewedEmails.has(selectedEmailId) : false}
                onClose={() => {
                  setSelectedEmailId(null);
                  setSelectedEmail(null);
                }}
              />
              {loadingFilter ? (
                <div className="pointer-events-none absolute inset-x-0 top-0 z-30 flex justify-center bg-transparent px-6 pt-4">
                  <div className="rounded-full border border-blue-500/30 bg-slate-950/80 px-4 py-2 text-sm text-blue-200 shadow-lg shadow-black/30 backdrop-blur">
                    Updating filter...
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </main>
      </div>
      {error ? <div className="no-print border-t border-red-900 bg-red-950 px-5 py-3 text-sm text-red-200">{error}</div> : null}
    </div>
  );
}
