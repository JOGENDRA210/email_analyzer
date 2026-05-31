import { createGmailProvider } from './gmailProvider.js';
import { createMicrosoftProvider } from './microsoftProvider.js';
import { createImapProvider } from './imapProvider.js';

export function getEmailProvider(session = {}) {
  if (session?.googleOAuth?.tokens) {
    return createGmailProvider(session);
  }

  if (session?.microsoftOAuth?.tokens) {
    return createMicrosoftProvider(session);
  }

  if (session?.imapProvider) {
    return createImapProvider(session);
  }

  return createGmailProvider(session);
}

export default { getEmailProvider };