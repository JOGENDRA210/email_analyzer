const GOOGLE_DOMAINS = new Set(['gmail.com', 'googlemail.com']);
const MICROSOFT_DOMAINS = new Set(['outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'office.com']);

export const IMAP_PROVIDERS = {
  'rajpolice.gov.in': 'mail.rajasthan.gov.in',
  'rajasthan.gov.in': 'mail.rajasthan.gov.in',
  'yahoo.com': 'imap.mail.yahoo.com',
  'zoho.com': 'imap.zoho.com',
  'outlook.com': 'outlook.office365.com',
  'hotmail.com': 'outlook.office365.com',
  'live.com': 'outlook.office365.com',
  'msn.com': 'outlook.office365.com',
  'icloud.com': 'imap.mail.me.com'
};

function normalizeEmail(email = '') {
  return String(email || '').trim().toLowerCase();
}

function getEmailDomain(email = '') {
  const normalized = normalizeEmail(email);
  return normalized.split('@')[1] || '';
}

export function getImapHostCandidates(email = '') {
  const domain = getEmailDomain(email);
  const candidates = [];

  const addCandidate = (value) => {
    const candidate = String(value || '').trim().toLowerCase();
    if (candidate && !candidates.includes(candidate)) {
      candidates.push(candidate);
    }
  };

  if (!domain) {
    return candidates;
  }

  if (domain === 'rajpolice.gov.in' || domain === 'rajasthan.gov.in') {
    addCandidate('mail.rajasthan.gov.in');
    addCandidate('imap.rajasthan.gov.in');
    return candidates;
  }

  if (Object.prototype.hasOwnProperty.call(IMAP_PROVIDERS, domain)) {
    addCandidate(IMAP_PROVIDERS[domain]);
  } else {
    addCandidate(`imap.${domain}`);
  }

  return candidates;
}

export function detectProvider(email = '') {
  const domain = getEmailDomain(email);

  if (!domain) {
    return 'unknown';
  }

  if (GOOGLE_DOMAINS.has(domain) || domain.includes('gmail')) {
    return 'google';
  }

  if (MICROSOFT_DOMAINS.has(domain) || domain.includes('outlook') || domain.includes('hotmail') || domain.includes('live')) {
    return 'microsoft';
  }

  if (Object.prototype.hasOwnProperty.call(IMAP_PROVIDERS, domain)) {
    return 'imap';
  }

  return 'unknown';
}

export function getImapDefaults(email = '') {
  const host = getImapHostCandidates(email)[0] || '';

  return {
    host,
    port: 993,
    tls: true
  };
}

export function getAuthSuggestion(email = '') {
  const provider = detectProvider(email);

  if (provider === 'google') {
    return {
      provider,
      label: 'Continue with Google',
      helper: 'Gmail users should sign in with Google OAuth for secure inbox access.'
    };
  }

  if (provider === 'microsoft') {
    return {
      provider,
      label: 'Continue with Microsoft',
      helper: 'Outlook and Microsoft 365 users should sign in with Microsoft OAuth.'
    };
  }

  if (provider === 'imap') {
    const defaults = getImapDefaults(email);
    return {
      provider,
      label: 'Continue',
      helper: 'We will auto-detect IMAP host, port, and TLS from your email domain. Enter only email and password.',
      defaults
    };
  }

  return {
    provider,
    label: 'Continue',
    helper: 'We could not confidently detect your mail provider. Use Advanced IMAP Settings to enter the server details manually.'
  };
}
