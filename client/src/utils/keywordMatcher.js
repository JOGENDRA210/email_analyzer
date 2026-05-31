// ─────────────────────────────────────────────────────────────────────────────
// keywordMatcher.js  (client-side)
//
// FIXES APPLIED:
// 1. categories['OTP Misuse'].keywords: removed bare 'otp', 'verification code',
//    'sms code', 'authentication code', 'login otp', 'otp received', 'otp sent to'
//    — all these fire on normal bank/service emails. Only fraud phrases remain.
// 2. normalizeCategoryName: removed plain lowered.includes('otp') check.
//    Only compound OTP-fraud substrings now map to OTP Misuse.
// 3. normalizeCategoryName: NON_COMPLAINT and MANUAL_REVIEW sentinel values
//    now map to 'Uncategorized' so they appear in "All Emails" only.
// 4. getEmailMatches: replaced word-boundary regex (\b) with simple includes().
//    \b fails on multi-word and hyphenated keywords in some JS engines.
// 5. CATEGORY_MAP: removed otp, 'verification code', 'login otp', network,
//    mobile, sim, blocked — all too broad.
// ─────────────────────────────────────────────────────────────────────────────

export const categories = {
  'Frozen Account': {
    color: 'border-red-500 bg-red-500/10 text-red-200',
    keywords: [
      'frozen', 'locked account', 'account blocked', 'account suspended',
      'debit blocked', 'account on hold', 'account hold', 'account disabled',
      'account deactivated', 'account freeze', 'frozen account', 'bank freeze',
      'khata freeze', 'account restricted', 'bank hold'
    ]
  },
  'Fraud / Scam': {
    color: 'border-orange-500 bg-orange-500/10 text-orange-200',
    keywords: [
      'fraud', 'cheated', 'scam', 'deceived', 'unauthorized charge',
      'chargeback', 'social engineering', 'defraud', 'money back',
      'investment fraud', 'crypto scam', 'fake job', 'online scam',
      'fake offer', 'paise loot', 'dhokha', 'fake profile scam',
      'customer care fraud', 'loan app fraud'
    ]
  },
  'Phishing': {
    color: 'border-yellow-400 bg-yellow-500/10 text-yellow-100',
    keywords: [
      'phishing', 'fake link', 'clicked link', 'suspicious email',
      'verify your account', 'confirm your account', 'update your information',
      'credentials', 'credential theft', 'login to your account',
      'kyc update', 'fake website', 'fake banking link', 'fake bank link', 'fake kyc', 'malicious url',
      'fake login', 'password stolen', 'fake banking page'
    ]
  },
  'Unauthorized Transaction': {
    color: 'border-blue-500 bg-blue-500/10 text-blue-100',
    keywords: [
      'unauthorized', 'unknown transaction', 'money deducted', 'amount debited',
      'unrecognized charge', 'suspicious transaction', 'refund',
      'upi fraud', 'debit without permission', 'wallet deduction',
      'money stolen', 'credit card misuse', 'debit card misuse',
      'unauthorized payment', 'cash deducted', 'paise cut gaye'
    ]
  },
  'Identity Theft': {
    color: 'border-violet-500 bg-violet-500/10 text-violet-100',
    keywords: [
      'identity theft', 'impersonation', 'fake profile', 'my details used',
      'account takeover', 'stolen identity', 'aadhaar misuse', 'pan misuse',
      'account opened in my name', 'my documents misused', 'identity misuse',
      'someone using my name', 'fake social media account'
    ]
  },
  'Threatening / Extortion': {
    color: 'border-slate-400 bg-slate-400/10 text-slate-100',
    keywords: [
      'threat', 'blackmail', 'extortion', 'ransom', 'nude', 'morphed',
      'threatening', 'demand', 'pay or else', 'intimate images', 'sextortion',
      'threatening call', 'threatening message', 'video call blackmail'
    ]
  },
  'OTP Misuse': {
    color: 'border-emerald-500 bg-emerald-500/10 text-emerald-100',
    // FIX: Removed 'otp', 'verification code', 'sms code', 'authentication code',
    // 'login otp', '2fa', 'two-factor' — all present in normal bank/service emails.
    keywords: [
      'otp fraud', 'otp misuse', 'otp stolen', 'otp shared', 'otp leaked',
      'unauthorized otp', 'fake otp call', 'did not request otp',
      'otp share kiya', 'otp bataya', 'otp fraud ho gaya',
      'bina request ke otp', 'verification code mang raha'
    ]
  },
  'Mobile SIM Block': {
    color: 'border-cyan-500 bg-cyan-500/10 text-cyan-100',
    keywords: [
      'sim blocked', 'sim deactivated', 'sim stopped', 'no network', 'sim swap',
      'duplicate sim', 'sim replacement', 'mobile number blocked', 'sim disabled',
      'network gone', 'mobile network lost', 'sim card blocked', 'sim hijack',
      'sim cloned', 'sim band ho gaya'
    ]
  }
};

// FIX: Removed over-broad entries: otp, 'verification code', 'login otp',
// network, mobile, sim, blocked, transaction, identity (too generic)
export const CATEGORY_MAP = {
  'frozen account': 'Frozen Account',
  'account freeze': 'Frozen Account',
  'freeze account': 'Frozen Account',
  'bank freeze': 'Frozen Account',
  'debit freeze': 'Frozen Account',
  'khata freeze': 'Frozen Account',
  'frozen': 'Frozen Account',

  'fraud': 'Fraud / Scam',
  'scam': 'Fraud / Scam',

  'phishing': 'Phishing',
  'phishing attack': 'Phishing',
  'phishing email': 'Phishing',

  'unauthorized transaction': 'Unauthorized Transaction',
  'unauthorized payment': 'Unauthorized Transaction',
  'money deducted': 'Unauthorized Transaction',

  'identity theft': 'Identity Theft',
  'stolen identity': 'Identity Theft',
  'impersonation': 'Identity Theft',

  'threatening / extortion': 'Threatening / Extortion',
  'threat': 'Threatening / Extortion',
  'extortion': 'Threatening / Extortion',
  'blackmail': 'Threatening / Extortion',

  'otp misuse': 'OTP Misuse',
  'otp fraud': 'OTP Misuse',
  'otp stolen': 'OTP Misuse',

  'mobile sim block': 'Mobile SIM Block',
  'sim blocked': 'Mobile SIM Block',
  'sim deactivated': 'Mobile SIM Block',
  'sim stopped': 'Mobile SIM Block',
  'sim swap': 'Mobile SIM Block'
};

const CANONICAL_CATEGORIES = new Set(Object.keys(categories));

export function normalize(value = '') {
  return String(value).toLowerCase();
}

export function normalizeCategoryName(value = '') {
  const raw = String(value || '').trim();
  if (!raw) return 'Uncategorized';

  // FIX (Bug 4): Map server sentinels to Uncategorized
  if (
    raw === 'NON_COMPLAINT' || raw === 'Non Complaint' ||
    raw === 'MANUAL_REVIEW' || raw === 'Manual Review' ||
    raw.toLowerCase() === 'non_complaint' || raw.toLowerCase() === 'manual_review'
  ) return 'Uncategorized';

  if (CANONICAL_CATEGORIES.has(raw)) return raw;

  const lowered = normalize(raw);
  if (lowered === 'uncategorized' || lowered === '') return 'Uncategorized';

  if (lowered.includes('freeze') || lowered.includes('frozen')) return 'Frozen Account';
  if (lowered.includes('fraud') || lowered.includes('scam')) return 'Fraud / Scam';
  if (lowered.includes('phishing')) return 'Phishing';
  if (lowered.includes('unauthorized') || lowered.includes('unauthorised')) return 'Unauthorized Transaction';
  if (lowered.includes('identity')) return 'Identity Theft';
  if (lowered.includes('threat') || lowered.includes('extortion') || lowered.includes('blackmail')) return 'Threatening / Extortion';

  // FIX (Bug 3): Plain 'otp' alone must NOT map to OTP Misuse.
  // Every Google/Amazon/bank email contains 'otp'. Only fraud-specific phrases match.
  if (
    lowered.includes('otp fraud') || lowered.includes('otp misuse') ||
    lowered.includes('otp stolen') || lowered.includes('otp shared') ||
    lowered.includes('otp leaked') || lowered.includes('unauthorized otp') ||
    lowered.includes('did not request otp')
  ) return 'OTP Misuse';

  // FIX: Don't match 'mobile' alone — too broad (mobile number, mobile phone, etc.)
  if (lowered.includes('sim blocked') || lowered.includes('sim swap') ||
      lowered.includes('sim deactivated') || lowered.includes('sim stopped') ||
      lowered.includes('mobile number blocked') || lowered.includes('no network') ||
      lowered.includes('mobile sim')) return 'Mobile SIM Block';

  return CATEGORY_MAP[lowered] || 'Uncategorized';
}

export function getEmailMatches(email, customSearch = '') {
  // FIX (Bug 4): Build haystack from all available text fields
  const haystack = `${email.subject || ''} ${email.snippet || ''} ${email.body || email.bodyText || ''}`.toLowerCase();
  const query = normalize(customSearch).trim();

  const matched = Object.entries(categories)
    .filter(([, config]) => {
      return config.keywords.some((keyword) => {
        // FIX (Bug 1): Use simple includes() not regex \b.
        // \b fails on multi-word phrases with spaces and hyphenated keywords.
        return haystack.includes(String(keyword).toLowerCase().trim());
      });
    })
    .map(([category]) => category)
    .filter((category) => {
      if (!query) return true;
      if (haystack.includes(query)) return true;
      return categories[category].keywords.some((keyword) =>
        haystack.includes(String(keyword).toLowerCase().trim())
      );
    });

  if (!query) return matched;
  return haystack.includes(query) ? matched : matched.filter(Boolean);
}

export function getPrimaryCategory(email, customSearch = '') {
  return normalizeCategoryName(getEmailMatches(email, customSearch)[0] || 'Uncategorized');
}

export function highlightText(text = '', keywords = []) {
  if (!text) return [];
  const segments = [];
  let cursor = 0;
  const lowerText = text.toLowerCase();
  const hits = keywords
    .filter(Boolean)
    .map((keyword) => ({ keyword, index: lowerText.indexOf(keyword.toLowerCase()) }))
    .filter((hit) => hit.index >= 0)
    .sort((a, b) => a.index - b.index);

  for (const hit of hits) {
    if (hit.index > cursor) segments.push({ text: text.slice(cursor, hit.index), match: false });
    segments.push({ text: text.slice(hit.index, hit.index + hit.keyword.length), match: true });
    cursor = hit.index + hit.keyword.length;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), match: false });
  return segments;
}