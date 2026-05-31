// ─────────────────────────────────────────────────────────────────────────────
// KEYWORD ARRAYS
// Rule: every array entry must be a COMPOUND phrase that cannot appear in a
// normal, non-complaint inbox email. Single words like 'otp', 'fraud', 'sim'
// are moved to CATEGORY_WEIGHTS only, with LOW weights (≤4), so they add
// signal without dominating the score.
// ─────────────────────────────────────────────────────────────────────────────

export const frozenAccountKeywords = [
  'account freeze',
  'frozen account',
  'bank freeze',
  'cyber freeze',
  'debit freeze',
  'wallet freeze',
  'account blocked',
  'account restricted',
  'bank account locked',
  'unable to access account',
  'bank hold',
  'account hold',
  'account suspended',
  'khata freeze',
  'bank restriction',
  // Hinglish
  'account freeze ho gaya',
  'bank freeze ho gaya',
  'khata block',
  'bank ne freeze kiya',
  'paiso par hold',
  'debit block ho gaya'
];

export const fraudScamKeywords = [
  'fraud',
  'scam',
  'fake job',
  'fake investment',
  'loan app fraud',
  'cheated',
  'money taken',
  'online scam',
  'fake offer',
  'investment fraud',
  'crypto scam',
  'trading scam',
  'telegram scam',
  'customer care fraud',
  'part time scam',
  'work from home scam',
  'matrimonial fraud',
  'fake profile scam',
  'fraud call',
  'scammer',
  // Hinglish
  'cheating kiya',
  'dhokha diya',
  'paise loot liye',
  'loot liya',
  'fake job offer',
  'paise wapas nahi diye',
  'fraud call aaya',
  'paise kha gaya',
  'cheated ho gaya'
];

export const phishingKeywords = [
  'phishing',
  'fake link',
  'fake website',
  'fake banking link',
  'fake bank link',
  'kyc update',
  'verify account',
  'login page',
  'credential theft',
  'suspicious link',
  'click the link',
  'fake banking page',
  'malicious url',
  'account verification',
  'fake kyc',
  'password stolen',
  'fake login',
  'credential phishing',
  'email verification scam',
  'banking phishing',
  // Hinglish
  'fake link bheja',
  'kyc update karne bola',
  'document verification link',
  'link par click kiya',
  'fake website pe login kiya',
  'link aaya',
  'kyc block ho jayega'
];

export const unauthorizedTransactionKeywords = [
  'money deducted',
  'unauthorized transaction',
  'upi transfer',
  'wallet deduction',
  'debit without permission',
  'unknown transaction',
  'money stolen',
  'credit card misuse',
  'debit card misuse',
  'internet banking fraud',
  'unauthorized payment',
  'upi fraud',
  'bank fraud',
  'cash deducted',
  // Hinglish
  'paise cut gaye',
  'paise deduct ho gaye',
  'apne aap transaction',
  'paise chori ho gaye',
  'bina bataye paise nikale',
  'account se paise ud gaye',
  'unauthorized upi transaction'
];

export const identityTheftKeywords = [
  'identity theft',
  'aadhaar misuse',
  'pan misuse',
  'fake profile',
  'impersonation',
  'fake identity',
  'account opened in my name',
  'fake social media account',
  'stolen identity',
  'my documents misused',
  'kyc misuse',
  'identity misuse',
  'fake account creation',
  'someone using my name',
  // Hinglish
  'fake profile banayi',
  'mera naam misuse kiya',
  'documents galat use kiye',
  'mere naam pe account khola',
  'pan card misuse',
  'aadhaar card misuse',
  'meri photo misuse'
];

export const threateningExtortionKeywords = [
  'threat',
  'blackmail',
  'extortion',
  'ransom',
  'sextortion',
  'threatening call',
  'threatening message',
  'money demand',
  'harassment',
  'video call blackmail',
  'intimidation',
  'threatening email',
  'pay money',
  'morphing threat',
  'private photos leak',
  // Hinglish
  'blackmail kar raha hai',
  'dhamki de raha hai',
  'photo morph karne ki dhamki',
  'paise nahi diye toh',
  'video leak karne ki dhamki',
  'harassment kar rahe hain',
  'gaali galoch'
];

export const otpMisuseKeywords = [
  // FIX: Removed bare 'otp' — it matches every bank/service email.
  // Only fraud-specific compound phrases remain here.
  'otp fraud',
  'otp misuse',
  'otp stolen',
  'otp shared',
  'otp leaked',
  'unauthorized otp',
  'fake otp call',
  'did not request otp',
  'shared otp',
  // Hinglish — only fraud-specific
  'otp share kiya',
  'otp bataya',
  'verification code mang raha',
  'otp fraud ho gaya',
  'bina request ke otp'
];

export const mobileSimBlockKeywords = [
  'sim blocked',
  'sim deactivated',
  'sim stopped',
  'no network',
  'sim swap',
  'duplicate sim',
  'sim replacement',
  'mobile number blocked',
  'sim disabled',
  'network gone',
  'sim card blocked',
  'sim hijack',
  'unauthorized sim issue',
  'sim not working',
  'fake sim replacement',
  'sim cloned',
  'mobile network lost',
  // Hinglish
  'sim band ho gaya',
  'sim deactivated ho gaya',
  'network nahi aa raha',
  'sim swap kiya',
  'cloned sim card',
  'sim replacement karwa liya',
  'mobile number block'
];

export const CATEGORY_KEYWORDS = {
  'Frozen Account': frozenAccountKeywords,
  'Fraud / Scam': fraudScamKeywords,
  'Phishing': phishingKeywords,
  'Unauthorized Transaction': unauthorizedTransactionKeywords,
  'Identity Theft': identityTheftKeywords,
  'Threatening / Extortion': threateningExtortionKeywords,
  'OTP Misuse': otpMisuseKeywords,
  'Mobile SIM Block': mobileSimBlockKeywords
};

export const CATEGORY_WEIGHTS = {
  'Frozen Account': {
    'account freeze': 14,
    'frozen account': 16,
    'bank freeze': 13,
    'cyber freeze': 13,
    'debit freeze': 12,
    'wallet freeze': 12,
    'account blocked': 11,
    'account restricted': 11,
    'bank account locked': 12,
    'unable to access account': 10,
    'bank hold': 10,
    'account hold': 10,
    'account suspended': 11,
    'khata freeze': 12,
    'bank restriction': 11,
    // Hinglish
    'account freeze ho gaya': 14,
    'bank freeze ho gaya': 13,
    'khata block': 11,
    'bank ne freeze kiya': 13,
    'paiso par hold': 10,
    'debit block ho gaya': 12
  },
  'Fraud / Scam': {
    'fraud': 8,
    'scam': 8,
    'fake job': 14,
    'fake investment': 15,
    'loan app fraud': 16,
    'cheated': 10,
    'money taken': 12,
    'online scam': 14,
    'fake offer': 12,
    'investment fraud': 16,
    'crypto scam': 15,
    'trading scam': 15,
    'telegram scam': 14,
    'customer care fraud': 16,
    'part time scam': 15,
    'work from home scam': 14,
    'matrimonial fraud': 16,
    'fake profile scam': 14,
    'fraud call': 13,
    'scammer': 12,
    // Hinglish
    'cheating kiya': 12,
    'dhokha diya': 13,
    'paise loot liye': 14,
    'loot liya': 11,
    'fake job offer': 14,
    'paise wapas nahi diye': 12,
    'fraud call aaya': 13,
    'paise kha gaya': 12,
    'cheated ho gaya': 12
  },
  'Phishing': {
    'phishing': 14,
    'fake link': 15,
    'fake website': 15,
    'fake banking link': 16,
    'fake bank link': 15,
    'kyc update': 12,
    'verify account': 10,
    'login page': 8,
    'credential theft': 16,
    'suspicious link': 13,
    'click the link': 8,
    'fake banking page': 16,
    'malicious url': 16,
    'account verification': 8,
    'fake kyc': 14,
    'password stolen': 15,
    'fake login': 14,
    'credential phishing': 16,
    'email verification scam': 14,
    'banking phishing': 16,
    // Hinglish
    'fake link bheja': 15,
    'kyc update karne bola': 13,
    'document verification link': 12,
    'link par click kiya': 13,
    'fake website pe login kiya': 15,
    'link aaya': 8,
    'kyc block ho jayega': 14
  },
  'Unauthorized Transaction': {
    'money deducted': 14,
    'unauthorized transaction': 16,
    'upi transfer': 10,
    'wallet deduction': 13,
    'debit without permission': 16,
    'unknown transaction': 14,
    'money stolen': 15,
    'credit card misuse': 15,
    'debit card misuse': 15,
    'internet banking fraud': 16,
    'unauthorized payment': 15,
    'upi fraud': 15,
    'bank fraud': 13,
    'cash deducted': 12,
    // Hinglish
    'paise cut gaye': 13,
    'paise deduct ho gaye': 14,
    'apne aap transaction': 13,
    'paise chori ho gaye': 14,
    'bina bataye paise nikale': 15,
    'account se paise ud gaye': 14,
    'unauthorized upi transaction': 16
  },
  'Identity Theft': {
    'identity theft': 16,
    'aadhaar misuse': 15,
    'pan misuse': 15,
    'fake profile': 12,
    'impersonation': 13,
    'fake identity': 14,
    'account opened in my name': 16,
    'fake social media account': 14,
    'stolen identity': 15,
    'my documents misused': 15,
    'kyc misuse': 13,
    'identity misuse': 14,
    'fake account creation': 13,
    'someone using my name': 14,
    // Hinglish
    'fake profile banayi': 13,
    'mera naam misuse kiya': 15,
    'documents galat use kiye': 14,
    'mere naam pe account khola': 15,
    'pan card misuse': 15,
    'aadhaar card misuse': 15,
    'meri photo misuse': 13
  },
  'Threatening / Extortion': {
    'threat': 10,
    'blackmail': 15,
    'extortion': 15,
    'ransom': 14,
    'sextortion': 16,
    'threatening call': 15,
    'threatening message': 15,
    'money demand': 12,
    'harassment': 11,
    'video call blackmail': 16,
    'intimidation': 12,
    'threatening email': 15,
    'pay money': 10,
    'morphing threat': 16,
    'private photos leak': 16,
    // Hinglish
    'blackmail kar raha hai': 16,
    'dhamki de raha hai': 15,
    'photo morph karne ki dhamki': 16,
    'paise nahi diye toh': 14,
    'video leak karne ki dhamki': 16,
    'harassment kar rahe hain': 13,
    'gaali galoch': 10
  },
  'OTP Misuse': {
    // FIX: Bare 'otp' weight reduced to 3 — it's present in every bank/service
    // notification. Only fraud-specific compound phrases get high weights.
    'otp': 3,
    'otp fraud': 15,
    'otp misuse': 16,
    'otp stolen': 15,
    'otp shared': 14,
    'otp leaked': 15,
    'unauthorized otp': 16,
    'fake otp call': 14,
    'did not request otp': 16,
    'shared otp': 13,
    // Hinglish
    'otp share kiya': 14,
    'otp bataya': 13,
    'verification code mang raha': 13,
    'otp fraud ho gaya': 15,
    'bina request ke otp': 15
  },
  'Mobile SIM Block': {
    'sim blocked': 14,
    'sim deactivated': 14,
    'sim stopped': 13,
    'no network': 10,
    'sim swap': 15,
    'duplicate sim': 14,
    'sim replacement': 12,
    'mobile number blocked': 14,
    'sim disabled': 13,
    'network gone': 11,
    'sim card blocked': 14,
    'sim hijack': 16,
    'unauthorized sim issue': 15,
    'sim not working': 10,
    'fake sim replacement': 15,
    'sim cloned': 15,
    'mobile network lost': 13,
    // Hinglish
    'sim band ho gaya': 14,
    'sim deactivated ho gaya': 14,
    'network nahi aa raha': 10,
    'sim swap kiya': 14,
    'cloned sim card': 15,
    'sim replacement karwa liya': 14,
    'mobile number block': 13
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// normalizeCategory  (server-side)
// FIX: NON_COMPLAINT and MANUAL_REVIEW are internal sentinel values — they must
// map to 'Uncategorized' so the frontend counts them in "All Emails" and never
// shows them as a separate filter bucket.
// FIX: Plain 'otp' removed; only fraud-specific substrings map to OTP Misuse.
// ─────────────────────────────────────────────────────────────────────────────
export function normalizeCategory(raw) {
  if (!raw) return 'Uncategorized';

  const text = String(raw).toLowerCase().trim();

  // Internal sentinels → Uncategorized
  if (text === 'non_complaint' || text === 'non complaint' || text === 'noncomplaint') {
    return 'Uncategorized';
  }
  if (text === 'manual_review' || text === 'manual review' || text === 'manualreview') {
    return 'Uncategorized';
  }
  if (text === 'uncategorized' || text === '') {
    return 'Uncategorized';
  }

  // Canonical exact matches first
  const canonical = [
    'Frozen Account', 'Fraud / Scam', 'Phishing',
    'Unauthorized Transaction', 'Identity Theft',
    'Threatening / Extortion', 'OTP Misuse', 'Mobile SIM Block'
  ];
  const match = canonical.find((c) => c.toLowerCase() === text);
  if (match) return match;

  // Substring fuzzy matches
  if (text.includes('freeze') || text.includes('frozen') || text.includes('blocked account')) return 'Frozen Account';
  if (text.includes('fraud') || text.includes('scam')) return 'Fraud / Scam';
  if (text.includes('phishing')) return 'Phishing';
  if (text.includes('unauthorized') || text.includes('unauthorised')) return 'Unauthorized Transaction';
  if (text.includes('identity')) return 'Identity Theft';
  if (text.includes('threat') || text.includes('extortion') || text.includes('blackmail')) return 'Threatening / Extortion';
  // FIX: Only map to OTP Misuse when a fraud-specific phrase is present — not bare 'otp'
  if (
    text.includes('otp fraud') || text.includes('otp misuse') || text.includes('otp stolen') ||
    text.includes('otp shared') || text.includes('otp leaked') || text.includes('unauthorized otp')
  ) return 'OTP Misuse';
  if (text.includes('sim') || text.includes('mobile number')) return 'Mobile SIM Block';

  return 'Uncategorized';
}

export function normalizeText(value = '') {
  return String(value).toLowerCase();
}

export function matchCategories(email, searchTerm = '') {
  const haystack = normalizeText(`${email.subject || ''} ${email.snippet || ''} ${email.bodyText || ''}`);
  const activeMatches = Object.entries(CATEGORY_KEYWORDS)
    .filter(([, keywords]) => keywords.some((keyword) => haystack.includes(keyword)))
    .map(([category]) => category);

  const query = normalizeText(searchTerm).trim();
  if (!query) {
    return activeMatches;
  }

  const matchingBySearch = Object.entries(CATEGORY_KEYWORDS)
    .filter(([, keywords]) => {
      const weightedKeywords = CATEGORY_WEIGHTS[Object.keys(CATEGORY_KEYWORDS).find((k) => CATEGORY_KEYWORDS[k] === keywords)] || {};
      return keywords.some((keyword) => haystack.includes(keyword)) &&
        (haystack.includes(query) || Object.keys(weightedKeywords).some((kw) => haystack.includes(kw)));
    })
    .map(([category]) => category);

  return matchingBySearch.length > 0 ? matchingBySearch : activeMatches;
}

// Return a list of matched keyword hits: { category, keyword }
export function collectKeywordHits({ subject = '', snippet = '', bodyText = '' } = {}, _searchTerm = '') {
  const haystack = normalizeText(`${subject || ''} ${snippet || ''} ${bodyText || ''}`);
  const hits = [];

  for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    for (const keyword of keywords) {
      if (haystack.includes(keyword)) {
        hits.push({ category, keyword });
      }
    }
  }

  return hits;
}

// Score categories using CATEGORY_WEIGHTS and return top N ranked candidates
export function getRankedCategoryScores(text = '', topN = 3) {
  const haystack = normalizeText(String(text || ''));
  const scores = [];

  for (const [category, weights] of Object.entries(CATEGORY_WEIGHTS)) {
    let score = 0;
    for (const [kw, w] of Object.entries(weights)) {
      if (haystack.includes(kw)) {
        score += Number(w) || 0;
      }
    }
    if (score > 0) scores.push({ category, score });
  }

  return scores.sort((a, b) => b.score - a.score || a.category.localeCompare(b.category)).slice(0, topN);
}