import { google } from 'googleapis';

function hasServiceAccountCredentials() {
  return Boolean(
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON ||
      (process.env.GOOGLE_SERVICE_ACCOUNT_CLIENT_EMAIL && process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY)
  );
}

function loadServiceAccount() {
  // Accept either a full JSON in env or discrete fields.
  if (process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
    try {
      return JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
    } catch (e) {
      throw new Error('Invalid GOOGLE_SERVICE_ACCOUNT_JSON');
    }
  }

  const clientEmail = process.env.GOOGLE_SERVICE_ACCOUNT_CLIENT_EMAIL;
  let privateKey = process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY;

  if (!clientEmail || !privateKey) {
    throw new Error('Service account credentials not found in environment');
  }

  // Support keys with escaped newlines
  privateKey = privateKey.replace(/\\n/g, '\n');

  return { client_email: clientEmail, private_key: privateKey };
}

export async function createImpersonatedGmail(delegatedUserEmail) {
  if (!delegatedUserEmail) throw new Error('delegatedUserEmail is required');

  const sa = loadServiceAccount();

  const jwtClient = new google.auth.JWT({
    email: sa.client_email,
    key: sa.private_key,
    scopes: [
      'https://www.googleapis.com/auth/gmail.readonly',
      'https://www.googleapis.com/auth/userinfo.email'
    ],
    subject: delegatedUserEmail
  });

  // Authorize to ensure token is available and valid
  await jwtClient.authorize();

  return google.gmail({ version: 'v1', auth: jwtClient });
}

export function canUseWorkspaceDelegation() {
  return hasServiceAccountCredentials();
}

export default { createImpersonatedGmail, canUseWorkspaceDelegation };
