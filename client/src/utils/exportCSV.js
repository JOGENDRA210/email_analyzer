export function exportEmailsAsCSV(emails, filename = 'filtered-emails.csv') {
  const headers = ['subject', 'sender', 'date', 'body', 'category'];
  const rows = emails.map((email) => [
    email.subject || '',
    email.sender || email.from || '',
    email.date || '',
    (email.body || email.snippet || '').replace(/\s+/g, ' ').trim(),
    email.category || email.primaryCategory || email.matchedCategories?.[0] || 'Uncategorized'
  ]);

  const escapeCell = (value) => `"${String(value).replace(/"/g, '""')}"`;
  const csv = [headers, ...rows].map((row) => row.map(escapeCell).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
