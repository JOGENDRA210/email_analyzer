import { getFullEmail, listInboxMessages } from '../utils/gmailClient.js';

export function createGmailProvider(session) {
  return {
    name: 'gmail',
    async fetchEmails(options = {}) {
      return listInboxMessages(session, options);
    },
    async fetchEmail(messageId) {
      return getFullEmail(session, messageId);
    }
  };
}

export default { createGmailProvider };