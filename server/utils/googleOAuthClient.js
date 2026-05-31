import { google } from 'googleapis';

const DEFAULT_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'openid',
  'email',
  'profile'
];

function getRequiredEnv(name) {
  const value = String(process.env[name] || '').trim();
  if (!value) {
    throw new Error(`Missing ${name}`);
  }
  return value;
}

export function hasGoogleOAuthCredentials() {
  return Boolean(
    // Allow disabling Google OAuth entirely for local development by setting
    // DISABLE_GOOGLE_OAUTH=true in the environment.
    process.env.DISABLE_GOOGLE_OAUTH !== 'true' &&
      process.env.GOOGLE_OAUTH_CLIENT_ID &&
      process.env.GOOGLE_OAUTH_CLIENT_SECRET &&
      process.env.GOOGLE_OAUTH_REDIRECT_URI
  );
}

export function createOAuthClient() {
  return new google.auth.OAuth2(
    getRequiredEnv('GOOGLE_OAUTH_CLIENT_ID'),
    getRequiredEnv('GOOGLE_OAUTH_CLIENT_SECRET'),
    getRequiredEnv('GOOGLE_OAUTH_REDIRECT_URI')
  );
}

export function getGoogleOAuthScopes() {
  const configuredScopes = String(process.env.GOOGLE_OAUTH_SCOPES || '').trim();
  if (!configuredScopes) {
    return DEFAULT_SCOPES;
  }

  return configuredScopes
    .split(/[\s,]+/)
    .map((scope) => scope.trim())
    .filter(Boolean);
}

export function buildGoogleAuthUrl(state) {
  const client = createOAuthClient();
  return client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: true,
    scope: getGoogleOAuthScopes(),
    state
  });
}

export async function exchangeGoogleOAuthCode(code) {
  const client = createOAuthClient();
  const { tokens } = await client.getToken(code);
  client.setCredentials(tokens);
  return { client, tokens };
}

export function createOAuthClientFromTokens(tokens = {}) {
  const client = createOAuthClient();
  client.setCredentials(tokens);
  return client;
}

export function createOAuthGmailClient(tokens = {}) {
  const auth = createOAuthClientFromTokens(tokens);
  return google.gmail({ version: 'v1', auth });
}

export async function fetchGoogleUserProfile(oauthClient) {
  const oauth2 = google.oauth2({ version: 'v2', auth: oauthClient });
  const response = await oauth2.userinfo.get();
  return response.data || {};
}

export default {
  hasGoogleOAuthCredentials,
  buildGoogleAuthUrl,
  exchangeGoogleOAuthCode,
  createOAuthClientFromTokens,
  createOAuthGmailClient,
  fetchGoogleUserProfile
};