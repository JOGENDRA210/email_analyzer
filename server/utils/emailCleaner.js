function normalizeWhitespace(value = '') {
  return String(value || '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function stripHtmlTags(value = '') {
  return String(value || '')
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\s*\/p\s*>/gi, '\n\n')
    .replace(/<\s*\/div\s*>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"');
}

function removeForwardedChains(text = '') {
  const markers = [
    /^[-_]{2,}\s*original message\s*[-_]{2,}$/im,
    /^[-_]{2,}\s*forwarded message\s*[-_]{2,}$/im,
    /^begin forwarded message$/im,
    /^from:\s.*$/im
  ];

  for (const marker of markers) {
    const match = String(text || '').match(marker);
    if (match && typeof match.index === 'number') {
      return String(text || '').slice(0, match.index).trim();
    }
  }

  return String(text || '');
}

function removeQuotedReplies(text = '') {
  const lines = String(text || '').split('\n');
  const kept = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      kept.push('');
      continue;
    }

    if (
      /^>+/.test(trimmed) ||
      /^on .*wrote:$/i.test(trimmed) ||
      /^from:\s.*$/i.test(trimmed) ||
      /^sent:\s.*$/i.test(trimmed) ||
      /^to:\s.*$/i.test(trimmed) ||
      /^subject:\s.*$/i.test(trimmed)
    ) {
      break;
    }

    kept.push(line);
  }

  return kept.join('\n');
}

function removeTrailingFooterLines(text = '') {
  const lines = String(text || '').split('\n');
  const footerMarkers = [
    /^--\s*$/,
    /^thanks[!,\s]*$/i,
    /^thank you[!,\s]*$/i,
    /^regards[!,\s]*$/i,
    /^best regards[!,\s]*$/i,
    /^warm regards[!,\s]*$/i,
    /^best,?$/i,
    /^sincerely,?$/i,
    /^thanks,?$/i,
    /^sent from my (iphone|ipad|android|phone)$/i,
    /^this email and any attachments are confidential/i,
    /^disclaimer:/i,
    /^the information contained in this email/i,
    /^please do not print this email/i,
    /^if you are not the intended recipient/i,
    /^view this email in your browser/i
  ];

  let footerStart = -1;

  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const trimmed = lines[index].trim();

    const isFooterLine = footerMarkers.some((pattern) => pattern.test(trimmed));
    if (isFooterLine) {
      footerStart = index;
      break;
    }
  }

  if (footerStart === -1) {
    return String(text || '');
  }

  return lines.slice(0, footerStart).join('\n').trimEnd();
}

function removeNewsletterFooters(text = '') {
  const lines = String(text || '').split('\n');
  const footerMarkers = [
    /^manage account$/i,
    /^update preferences$/i,
    /^manage preferences$/i,
    /^email preferences$/i,
    /^preferences$/i,
    /^login$/i,
    /^verify subscription$/i,
    /^unsubscribe$/i,
    /^view in browser$/i
  ];

  let footerStart = -1;
  let footerMatches = 0;

  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const trimmed = lines[index].trim();

    if (!trimmed) {
      continue;
    }

    const isFooterLine = footerMarkers.some((pattern) => pattern.test(trimmed));
    if (isFooterLine) {
      footerMatches += 1;
      footerStart = index;
      continue;
    }

    if (footerMatches > 0) {
      break;
    }
  }

  if (footerMatches < 3 || footerStart === -1) {
    return String(text || '');
  }

  return lines.slice(0, footerStart).join('\n').trimEnd();
}

function removeSignatures(text = '') {
  return removeTrailingFooterLines(text);
}

function removeDisclaimers(text = '') {
  return removeTrailingFooterLines(text);
}

function collapseRepeatedLines(text = '') {
  const lines = String(text || '').split('\n');
  const collapsed = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (collapsed[collapsed.length - 1] !== '') {
        collapsed.push('');
      }
      continue;
    }

    if (collapsed[collapsed.length - 1] === trimmed) {
      continue;
    }

    collapsed.push(trimmed);
  }

  return collapsed.join('\n');
}

export function cleanEmailText({ subject = '', snippet = '', bodyText = '', bodyHtml = '' } = {}) {
  const source = normalizeWhitespace(bodyText || snippet || stripHtmlTags(bodyHtml));
  const withoutForwarded = removeForwardedChains(source);
  const withoutReplies = removeQuotedReplies(withoutForwarded);
  const withoutNewsletterFooters = removeNewsletterFooters(withoutReplies);
  const withoutSignatures = removeSignatures(withoutNewsletterFooters);
  const withoutDisclaimers = removeDisclaimers(withoutSignatures);
  const deduplicated = collapseRepeatedLines(withoutDisclaimers);

  const cleanText = normalizeWhitespace(deduplicated || source || `${subject || ''} ${snippet || ''}`);

  return {
    cleanText,
    rawText: source,
    removedForwardedChains: source !== withoutForwarded,
    removedQuotedReplies: withoutForwarded !== withoutReplies,
    removedNewsletterFooters: withoutReplies !== withoutNewsletterFooters,
    removedSignatures: withoutNewsletterFooters !== withoutSignatures,
    removedDisclaimers: withoutSignatures !== withoutDisclaimers,
    removedRepeatedLines: withoutDisclaimers !== deduplicated
  };
}

export default { cleanEmailText };