export function extractEntities(text = '') {
  const source = String(text || '');
  const unique = (items) => [...new Set(items.map((item) => String(item).trim()).filter(Boolean))];

  const SHORTENER_DOMAINS = new Set([
    'bit.ly', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'buff.ly', 'rb.gy',
    'rebrand.ly', 'shorturl.at', 'cutt.ly', 'is.gd', 's.id', 'v.gd', 't.ly',
    'lnkd.in', 'qrco.de'
  ]);
  const SUSPICIOUS_TLDS = new Set([
    'zip', 'mov', 'xyz', 'top', 'icu', 'click', 'cam', 'cfd', 'fun', 'live',
    'shop', 'support', 'buzz', 'quest', 'monster', 'online', 'site', 'pro',
    'space', 'life', 'work', 'store'
  ]);

  const normalizeHost = (value = '') => String(value || '').trim().toLowerCase().replace(/^www\./, '');
  const getHostname = (value = '') => {
    const raw = String(value || '').trim().replace(/[)>,.;:'"\]]+$/g, '');
    if (!raw) return '';

    try {
      const candidate = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      return new URL(candidate).hostname.toLowerCase();
    } catch {
      return normalizeHost(raw.split('/')[0]);
    }
  };

  const bankKeywords = ['state bank of india', 'sbi', 'hdfc', 'icici', 'punjab national bank', 'pnb', 'bank of baroda', 'bob', 'axis bank', 'axis', 'yes bank', 'canara bank', 'canara', 'union bank', 'idbi', 'kotak'];
  const officialBankDomains = ['sbi.co.in', 'sbi.co', 'statebank', 'hdfcbank.com', 'icicibank.com', 'axisbank.com', 'kotak.com', 'canarabank.com', 'unionbankofindia.co.in', 'pnbindia.in', 'bankofbaroda.in', 'yesbank.in', 'idbi.co.in'];

  // 1. URLs
  const rawUrls = source.match(/(?:https?:\/\/|www\.)[^\s<>'"()]+/gi) || [];
  const bareDomains = source.match(/(?<!@)\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,24}|xn--[a-z0-9-]{2,24})\b/gi) || [];
  const urls = unique([
    ...rawUrls.map((item) => item.replace(/^[('<"']+|[)>,.;:'"\]]+$/g, '').replace(/^www\./i, 'https://www.')),
    ...bareDomains.map((item) => `https://${item}`)
  ]);

  const bankUrls = unique(
    urls.filter((url) => {
      const lowered = url.toLowerCase();
      return bankKeywords.some((bank) => lowered.includes(bank));
    })
  );

  const suspiciousBankUrls = unique(
    bankUrls.filter((url) => {
      const lowered = url.toLowerCase();
      return !officialBankDomains.some((domain) => lowered.includes(domain));
    })
  );

  const urlShorteners = unique(
    urls.filter((url) => SHORTENER_DOMAINS.has(normalizeHost(getHostname(url))))
  );

  const suspiciousTlds = unique(
    urls.filter((url) => {
      const hostname = normalizeHost(getHostname(url));
      if (!hostname) return false;

      const parts = hostname.split('.');
      const tld = parts[parts.length - 1] || '';
      return SUSPICIOUS_TLDS.has(tld) || hostname.includes('.xn--') || hostname.startsWith('xn--');
    })
  );

  const punycodeDomains = unique(
    urls.filter((url) => normalizeHost(getHostname(url)).includes('xn--'))
  );

  // 2. Emails
  const emails = unique((source.match(/\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/gi) || []));

  // 3. Phone Numbers
  const phoneCandidates = source.match(/(?:\+?\d[\d\s().-]{7,}\d)/g) || [];
  const phones = unique(
    phoneCandidates
      .map((value) => value.replace(/[^\d+]/g, ''))
      .filter((value) => value.replace(/^\+/, '').length >= 10 && value.replace(/^\+/, '').length <= 15)
  );

  // 4. UPI IDs
  const upiRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z]+\b/g;
  const upiHandles = unique(source.match(upiRegex) || []);
  const upiIds = upiHandles;

  // 5. Amounts (e.g. Rs. 1000, INR 500, $200, 15000 Rupees, etc.)
  const amountRegex = /(?:rs\.?|inr|usd|rupees|rupee|\$)\s*(\d+(?:,\d+)*(?:\.\d+)?)/gi;
  const amounts = [];
  let amtMatch;
  while ((amtMatch = amountRegex.exec(source)) !== null) {
    amounts.push(amtMatch[0]);
  }
  // also check suffix like '15000 rs' or '15000 rupees'
  const amountSuffixRegex = /\b\d+(?:,\d+)*(?:\.\d+)?\s*(?:rs|rupees|inr|usd)\b/gi;
  let amtSuffixMatch;
  while ((amtSuffixMatch = amountSuffixRegex.exec(source)) !== null) {
    amounts.push(amtSuffixMatch[0]);
  }
  const uniqueAmounts = unique(amounts);

  // 6. Bank Names (common Indian banks)
  const bankRegex = new RegExp(`\\b(${bankKeywords.map((keyword) => keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'gi');
  const banksMatched = unique(source.match(bankRegex) || []);

  // 7. IFSC
  const ifscRegex = /\b[A-Z]{4}0[A-Z0-9]{6}\b/gi;
  const ifscs = unique(source.match(ifscRegex) || []);

  // 8. Transaction IDs (UPI reference numbers, txn IDs)
  const txnRegex = /\b(?:txn|transaction|ref|reference|utr)\s*(?:no|id)?\s*([a-zA-Z0-9-]{8,22})\b/gi;
  const txns = [];
  let txnMatch;
  while ((txnMatch = txnRegex.exec(source)) !== null) {
    txns.push(txnMatch[0]);
  }
  // also check for standalone 12-digit numbers starting with 3, 4, 5, etc. which are standard UPI ref numbers
  const standAlone12Digit = source.match(/\b[3456789]\d{11}\b/g) || [];
  const transactionIds = unique([...txns, ...standAlone12Digit]);

  // Support for account numbers (retained from postgres.js original function)
  const accountNumbers = unique((source.match(/\b(?:account(?: number)?|a\/c(?: no| number)?|ac no|account no)[^\d]{0,12}(\d{9,18})\b/gi) || []).map((entry) => entry.replace(/.*?(\d{9,18}).*/, '$1')));

  // IPS (retained from postgres.js original function)
  const ips = unique((source.match(/\b(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\b/g) || []));

  return {
    urls,
    bankUrls,
    suspiciousBankUrls,
    urlShorteners,
    suspiciousTlds,
    punycodeDomains,
    emails,
    ips,
    phones,
    upiHandles,
    upiIds,
    accountNumbers,
    amounts: uniqueAmounts,
    banks: banksMatched,
    ifscs,
    transactionIds
  };
}

export default { extractEntities };
