export function decodeBase64Url(data = '') {
  if (!data) {
    return '';
  }

  const normalized = String(data).replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(normalized, 'base64').toString('utf8');
}

export function extractHeaders(headers = []) {
  return headers.reduce((accumulator, header) => {
    const name = String(header?.name || '').trim().toLowerCase();
    if (name) {
      accumulator[name] = header.value;
    }
    return accumulator;
  }, {});
}

export function findBodyPart(payload) {
  if (!payload) {
    return null;
  }

  if (payload.body?.data) {
    return payload;
  }

  const parts = payload.parts || [];
  for (const part of parts) {
    const found = findBodyPart(part);
    if (found) {
      return found;
    }
  }

  return null;
}

export function normalizeMatchedKeywords(matchedKeywords = []) {
  return [
    ...new Set(
      (Array.isArray(matchedKeywords) ? matchedKeywords : [])
        .map((item) => (typeof item === 'string' ? item : item?.keyword))
        .map((item) => String(item || '').trim())
        .filter(Boolean)
    )
  ];
}

export function normalizeCategoryList(categories = [], normalizeCategory) {
  return [
    ...new Set(
      (Array.isArray(categories) ? categories : [])
        .map((category) => normalizeCategory(category))
        .filter((category) => category !== 'Uncategorized')
    )
  ];
}

export function toFinalEmailObject(email = {}, normalizeCategory) {
  const body = email.body ?? email.bodyText ?? email.snippet ?? '';
  const sender = email.sender ?? email.from ?? 'Unknown sender';
  const category = normalizeCategory(email.category || email.primaryCategory || email.matchedCategories?.[0]);
  const secondaryCategory = email.secondaryCategory ? normalizeCategory(email.secondaryCategory) : '';
  const confidenceRaw = email.confidence ?? email.classificationConfidence ?? 0;
  const confidence = Number.isFinite(Number(confidenceRaw)) ? Math.max(0, Math.min(100, Number(confidenceRaw))) : 0;
  const summary = email.summary ?? email.ollamaSummary ?? '';
  const matchedKeywords = normalizeMatchedKeywords(email.matchedKeywords);
  const matchedCategories = normalizeCategoryList([category, secondaryCategory, ...(email.matchedCategories || [])], normalizeCategory);

  return {
    id: email.id,
    subject: email.subject || '(no subject)',
    body,
    sender,
    category,
    secondaryCategory: secondaryCategory === 'Uncategorized' ? '' : secondaryCategory,
    confidence,
    summary,
    matchedKeywords,
    threadId: email.threadId,
    from: sender,
    date: email.date,
    snippet: email.snippet ?? body,
    bodyHtml: email.bodyHtml || '',
    bodyText: body,
    matchedCategories,
    primaryCategory: category,
    classificationConfidence: confidence,
    needsManualReview: Boolean(email.needsManualReview),
    ollamaSummary: summary,
    classificationPending: Boolean(email.classificationPending)
  };
}

export function filterEmailsByQuery(emails = [], { category, searchTerm, normalizeCategory }) {
  const activeCategory = category ? normalizeCategory(category).toLowerCase() : '';
  const query = String(searchTerm || '').trim().toLowerCase();

  return emails.filter((email) => {
    const categoryValues = [email.category, email.primaryCategory, ...(email.matchedCategories || [])]
      .map((value) => String(value || '').trim().toLowerCase())
      .filter(Boolean);
    const categoryMatch = !activeCategory || categoryValues.includes(activeCategory);
    const searchTarget = `${email.subject || ''} ${email.sender || email.from || ''} ${email.snippet || ''} ${email.body || email.bodyText || ''}`.toLowerCase();
    const searchMatch = !query || searchTarget.includes(query);
    return categoryMatch && searchMatch;
  });
}

export function stripHtml(value = '') {
  return String(value || '').replace(/<[^>]*>/g, ' ');
}

export default {
  decodeBase64Url,
  extractHeaders,
  findBodyPart,
  normalizeMatchedKeywords,
  normalizeCategoryList,
  toFinalEmailObject,
  filterEmailsByQuery,
  stripHtml
};