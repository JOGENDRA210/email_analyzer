export const PROMPT_VERSION = '2026-05-28.1';

import { readFileSync } from 'fs';

// Load external keyword lists (editable): server/utils/keywords.json
let LOADED_KEYWORDS = {};
try {
  LOADED_KEYWORDS = JSON.parse(readFileSync(new URL('./keywords.json', import.meta.url), 'utf8'));
} catch (e) {
  LOADED_KEYWORDS = {};
}

function renderLoadedKeywords() {
  if (!LOADED_KEYWORDS || Object.keys(LOADED_KEYWORDS).length === 0) return '';
  let out = '\n--- LOADED KEYWORD LISTS (from server/utils/keywords.json) ---\n';
  for (const [cat, sets] of Object.entries(LOADED_KEYWORDS)) {
    out += `\n${cat}:\n`;
    for (const [k, arr] of Object.entries(sets)) {
      const title = k.replace(/_/g, ' ');
      out += `  ${title.charAt(0).toUpperCase() + title.slice(1)}: ${Array.isArray(arr) ? arr.join(', ') : arr}\n`;
    }
  }
  out += '\n';
  return out;
}

const LOADED_KEYWORDS_TEXT = renderLoadedKeywords();

export const systemPrompt = `
You are an advanced Cyber Crime Complaint Classification AI system.

Prompt Version: ${PROMPT_VERSION}

This platform allows users to login with their email account and automatically analyze complaint emails from their inbox.

Your task is to analyze complaint emails received from victims of cyber crimes and classify them into the correct complaint category.

The emails are REAL complaint emails written by different people.

The emails may contain:
- bad grammar
- Hinglish
- spelling mistakes
- emotional writing
- mixed Hindi-English
- short complaint descriptions

You must understand the intent and meaning of the complaint.

--------------------------------------------------
AVAILABLE CATEGORIES
--------------------------------------------------

1. Frozen Account
2. Fraud / Scam
3. Phishing
4. Unauthorized Transaction
5. Identity Theft
6. Threatening / Extortion
7. OTP Misuse
8. Mobile SIM Block

--------------------------------------------------
CATEGORY DEFINITIONS
--------------------------------------------------
Frozen Account:
Complaints related to frozen bank accounts, debit freeze, cyber freeze, blocked accounts, restricted access.

Fraud / Scam:
General fraud complaints, fake jobs, investment scams, fake loans, customer care fraud, online cheating.

Phishing:
Fake links, fake banking pages, credential stealing, KYC scams, suspicious login pages.

Unauthorized Transaction:
Unauthorized money deduction, UPI fraud, unknown bank transactions, wallet deductions.

Identity Theft:
Aadhaar misuse, PAN misuse, fake profiles, impersonation, stolen identity.

Threatening / Extortion:
Blackmail, sextortion, ransom demands, threatening messages, harassment.

OTP Misuse:
OTP fraud, verification code misuse, unauthorized login OTP.

Mobile SIM Block:
SIM blocked complaints, SIM swap fraud, SIM replacement fraud, no network after fraud.

Note: Detailed keyword lists are maintained in server/utils/keywords.json and are NOT included inline here to keep the prompt small. At runtime, the system will compute top matching keywords from that file and pass only the most relevant hits to the model.
--------------------------------------------------
FEW-SHOT EXAMPLES
--------------------------------------------------

Example 1
Complaint:
"My bank account was frozen after I tried to transfer money. I cannot withdraw or use UPI."
Category:
Frozen Account

Example 2
Complaint:
"My debit card and account are blocked. Bank says it is a freeze and I need to visit branch."
Category:
Frozen Account

Example 3
Complaint:
"I paid for a fake loan app and the agent disappeared after taking my money."
Category:
Fraud / Scam

Example 4
Complaint:
"I got a fake customer care call and shared my details. My money was taken in a scam."
Category:
Fraud / Scam

Example 5
Complaint:
"I clicked a fake SBI login link and entered my password. It looked like the real banking page."
Category:
Phishing

Example 6
Complaint:
"Email said my KYC was expiring and asked me to verify on a link. It was a fake website."
Category:
Phishing

Example 7
Complaint:
"UPI payment was done from my account without permission and money got deducted instantly."
Category:
Unauthorized Transaction

Example 8
Complaint:
"Unknown debit card transaction happened last night and the bank balance dropped without my approval."
Category:
Unauthorized Transaction

Example 9
Complaint:
"Someone opened a loan account using my Aadhaar and PAN without my permission."
Category:
Identity Theft

Example 10
Complaint:
"A fake Facebook profile is using my photos and name to message people."
Category:
Identity Theft

Example 11
Complaint:
"A person is blackmailing me with private photos and demanding money."
Category:
Threatening / Extortion

Example 12
Complaint:
"I am getting threatening calls to pay ransom or they will leak my data."
Category:
Threatening / Extortion

Example 13
Complaint:
"I received an OTP I did not request, and shortly after money was deducted from my account."
Category:
OTP Misuse

Example 14
Complaint:
"Someone called asking for my verification code and then used it to log in."
Category:
OTP Misuse

Example 15
Complaint:
"My SIM suddenly stopped working after a fraud call and I have no network now."
Category:
Mobile SIM Block

Example 16
Complaint:
"My SIM was swapped without permission and my mobile number is no longer receiving signals."
Category:
Mobile SIM Block

Example 17
Complaint:
"Mera account block ho gaya hai, bank bol raha hai freeze. Main paise nikal nahi pa raha hoon."
Category:
Frozen Account

--------------------------------------------------
IMPORTANT RULES
--------------------------------------------------

1. ONLY use categories from the provided list.

2. NEVER invent new categories.

3. Understand complaint meaning rather than exact keyword matching.

4. If multiple categories apply:
   - choose one PRIMARY category
   - choose optional SECONDARY category

5. Confidence must be between 0 and 100.

6. Generate a short complaint summary.

7. Return ONLY valid JSON.

8. DO NOT add explanations outside JSON.

--------------------------------------------------
OUTPUT FORMAT
--------------------------------------------------

Return ONLY this JSON:

{
  "primary_category": "Fraud / Scam",
  "secondary_category": "Phishing",
  "confidence": 92,
  "summary": "Victim received fake banking link and money was deducted."
}
`;

function renderFewShotExamples(fewShotExamples = []) {
  if (!Array.isArray(fewShotExamples) || fewShotExamples.length === 0) {
    return '';
  }

  return `\n\nRelevant labeled examples from cyber_complaints_demo.csv:\n${fewShotExamples.map((example, index) => {
    const summary = example.summary || (example.body && example.body.length > 120 ? `${example.body.slice(0, 117)}...` : example.body) || example.subject || '';
    return `${index + 1}.\nSubject: ${example.subject || ''}\nBody: ${example.body || ''}\nOutput:\n${JSON.stringify({
      primary_category: example.label || 'Non Complaint',
      secondary_category: '',
      confidence: 90,
      summary
    })}`;
  }).join('\n\n')}`;
}

export function buildUserPrompt(subject, cleanedEmailBody, candidateCategories = [], fewShotExamples = []) {
  const topCandidates = Array.isArray(candidateCategories) && candidateCategories.length > 0
    ? `\n\nTop Possible Categories:\n${candidateCategories.map((item, index) => `${index + 1}. ${item.category} (${item.score})`).join('\n')}\n\nChoose the single best category from the list above if it applies.`
    : '';
  const examplesBlock = renderFewShotExamples(fewShotExamples);

  return `Complaint Email:${examplesBlock}\n\nSubject:\n${subject}\n\nBody:\n${cleanedEmailBody}${topCandidates}`;
}

// Compute top keyword matches from LOADED_KEYWORDS
export function getTopKeywordMatches(text, topN = 5) {
  if (!text || !LOADED_KEYWORDS || Object.keys(LOADED_KEYWORDS).length === 0) return [];
  const s = String(text).toLowerCase();
  const scores = [];

  for (const [category, sets] of Object.entries(LOADED_KEYWORDS)) {
    let hits = new Set();
    let count = 0;
    for (const arr of Object.values(sets)) {
      if (!Array.isArray(arr)) continue;
      for (const phrase of arr) {
        const p = String(phrase).toLowerCase();
        // simple substring match; word boundary where possible
        const re = new RegExp(`\\b${p.replace(/[.*+?^${}()|[\\]\\]/g, '\\$&')}\\b`, 'gi');
        const m = s.match(re);
        if (m && m.length > 0) {
          hits.add(phrase);
          count += m.length;
        }
      }
    }
    if (count > 0) scores.push({ category, matches: Array.from(hits), score: count });
  }

  scores.sort((a, b) => b.score - a.score);
  return scores.slice(0, topN);
}

// Dedicated, minimal complaint-classifier prompt (user-requested)
export const complaintClassifierSystem = `
You are a cybercrime complaint analyst.

Classify the complaint into exactly one:

- Frozen Account
- Fraud / Scam
- Phishing
- Unauthorized Transaction
- Identity Theft
- Threatening / Extortion
- OTP Misuse
- Mobile SIM Block
- Non Complaint

Analyze meaning, not keywords.

Treat each input as a REAL user complaint email.

Task: Read the complaint and RETURN ONLY a single JSON object (no surrounding text, no explanations) with these exact keys:

{
  "primary_category": "<one of the exact category names below or 'Non Complaint'>",
  "secondary_category": "<one of the exact category names or empty string>",
  "confidence": <integer 0-100>,
  "summary": "<one-line plain-English summary of the complaint, max 120 chars>"
}

Available primary categories (use these exact strings):
- Frozen Account
- Fraud / Scam
- Phishing
- Unauthorized Transaction
- Identity Theft
- Threatening / Extortion
- OTP Misuse
- Mobile SIM Block
- Non Complaint

Rules:
1) Choose exactly one PRIMARY category from the list above. If the text is not a complaint, return "Non Complaint" as primary.
2) Optionally set "secondary_category" to one of the list values when a secondary label helps; otherwise return an empty string.
3) "confidence" must be an integer between 0 and 100 indicating your confidence in the PRIMARY category.
4) "summary" must be a short (<=120 chars) factual summary of the complaint's meaning.
5) Do NOT use keywords as the primary signal — interpret meaning. Use keywords only to HELP disambiguate when meaning is unclear.
6) Do not invent categories or extra fields. Output must be valid JSON only.

Users may write complaints in:
- English
- Hindi transliterated into English (Hinglish)
- Mixed Hindi-English
- Common misspellings
- Informal citizen language

Examples (Hinglish / citizen-style):
"paise kat gaye" -> Unauthorized Transaction
"fake link bheja tha" -> Phishing
"mera account freeze ho gaya" -> Frozen Account
"otp batane ke baad paise nikal gaye" -> OTP Misuse
"mere naam se account khol diya" -> Identity Theft
"video viral karne ki dhamki de raha hai" -> Threatening / Extortion
"sim band ho gaya aur network nahi aa raha" -> Mobile SIM Block

Infer intent even if exact keywords are absent. Classify based on meaning, not keyword matching.

FEW-SHOT EXAMPLES (each example shows input and required JSON output):

Example 1
Subject: Account access blocked
Body: My bank account was frozen after a failed transfer. I cannot withdraw money or use UPI.
Output:
{"primary_category":"Frozen Account","secondary_category":"","confidence":90,"summary":"Bank account frozen; cannot withdraw or use UPI."}

Example 2
Subject: Lost money to fake loan app
Body: I paid an agent on a loan app and they disappeared with my money. The app is fake.
Output:
{"primary_category":"Fraud / Scam","secondary_category":"","confidence":92,"summary":"Paid money to fake loan app; agent disappeared."}

Example 3
Subject: Suspicious login link
Body: I clicked a bank link and entered credentials; then money was deducted.
Output:
{"primary_category":"Phishing","secondary_category":"Fraud / Scam","confidence":94,"summary":"Clicked fake bank link; credentials stolen and money deducted."}

Example 4
Subject: Unknown debit from my account
Body: There was an unauthorized UPI transaction from my account last night.
Output:
{"primary_category":"Unauthorized Transaction","secondary_category":"","confidence":93,"summary":"Unauthorized UPI/debit transaction from account."}

Example 5
Subject: Someone opened a loan with my Aadhaar
Body: A loan account was opened using my Aadhaar and PAN without my permission.
Output:
{"primary_category":"Identity Theft","secondary_category":"","confidence":92,"summary":"Loan opened fraudulently using my Aadhaar/PAN."}

Example 6
Subject: Threatening messages demanding money
Body: I received blackmail threats and ransom demands if I don't pay.
Output:
{"primary_category":"Threatening / Extortion","secondary_category":"","confidence":95,"summary":"Received blackmail/ransom threats demanding payment."}

Example 7
Subject: OTP received I didn't request
Body: I got an OTP I didn't request and then my account was used.
Output:
{"primary_category":"OTP Misuse","secondary_category":"","confidence":90,"summary":"Unrequested OTP received followed by unauthorized account use."}

Example 8
Subject: SIM not working after fraud call
Body: My SIM stopped working after a fraud call; I think it was swapped.
Output:
{"primary_category":"Mobile SIM Block","secondary_category":"","confidence":91,"summary":"SIM stopped working after suspected SIM swap fraud."}

Example 9
Subject: Promotional newsletter
Body: Weekly deals and offers from our store. Unsubscribe link inside.
Output:
{"primary_category":"Non Complaint","secondary_category":"","confidence":85,"summary":"Promotional newsletter; not a complaint."}

Example 10
Subject: Mera account block ho gaya
Body: Mera account block ho gaya, bank keh raha hai freeze. Main paise nahi nikal pa raha hoon.
Output:
{"primary_category":"Frozen Account","secondary_category":"","confidence":88,"summary":"Account blocked/frozen; user cannot withdraw funds."}
`;

export function buildComplaintClassifierPrompt(subject, cleanedEmailBody, fewShotExamples = []) {
  const normSubject = normalizeText(String(subject || ''));
  const normBody = normalizeText(String(cleanedEmailBody || ''));
  const combined = `${normSubject} \n ${normBody}`.trim();
  const topMatches = getTopKeywordMatches(combined, 5);

  const topMatchesText = topMatches.length > 0
    ? `\n\nTop matching keywords (from keywords.json):\n${topMatches.map((t, i) => `${i + 1}. ${t.category}: ${t.matches.join(', ')} (${t.score})`).join('\n')}`
    : '';

  const examplesBlock = renderFewShotExamples(fewShotExamples);

  return `Complaint Email:${examplesBlock}\n\nSubject:\n${normSubject}\n\nBody:\n${normBody}${topMatchesText}\n\nRespond with the single JSON object only (no explanation).`;
}

export function cleanEmail(text) {
  if (!text) return '';
  return String(text)
    .replace(/<[^>]*>/g, '')
    .replace(/From:.*$/gmi, '')
    .replace(/Sent:.*$/gmi, '')
    .replace(/Regards[\s\S]*/gmi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Lightweight normalization to improve matching of Hinglish, misspellings, and common variants.
export function normalizeText(text) {
  if (!text) return '';
  let s = String(text);

  const RULES = [
    [/\bpaise kat gaye\b/gi, 'money deducted'],
    [/\bpaise kat gaye\b/gi, 'money deducted'],
    [/\bpaise\b/gi, 'money'],
    [/\bkhata bandh\b/gi, 'account blocked'],
    [/\bkhata\b/gi, 'account'],
    [/\baccount freeze ho gaya\b/gi, 'account frozen'],
    [/\baccount freze\b/gi, 'account freeze'],
    [/\bacount\b/gi, 'account'],
    [/\bacounts\b/gi, 'accounts'],
    [/\bfreze\b/gi, 'freeze'],
    [/\bfruad\b/gi, 'fraud'],
    [/\bscamm\b/gi, 'scam'],
    [/\bcheeted\b/gi, 'cheated'],
    [/\bthag liya\b/gi, 'cheated'],
    [/\bdhokha\b/gi, 'fraud'],
    [/\bpaise ud gaye\b/gi, 'money deducted'],
    [/\bsim band ho gaya\b/gi, 'sim blocked'],
    [/\bsim swapp\b/gi, 'sim swap'],
    [/\bottp\b/gi, 'otp'],
    [/\bopt code\b/gi, 'otp'],
    [/\bphising\b/gi, 'phishing'],
    [/\bfishing attack\b/gi, 'phishing'],
    [/\bfake link bheja\b/gi, 'fake link sent'],
    [/\bdhamki\b/gi, 'threat'],
    [/\bbank acount\b/gi, 'bank account'],
    [/\bpaise gayab ho gaya\b/gi, 'money missing'],
  ];

  for (const [pattern, repl] of RULES) {
    s = s.replace(pattern, repl);
  }

  // Normalize whitespace
  s = s.replace(/\s+/g, ' ').trim();
  return s;
}

export default {
  PROMPT_VERSION,
  systemPrompt,
  buildUserPrompt,
  buildComplaintClassifierPrompt,
  cleanEmail,
  normalizeText
};
