export function clearSessionAuthState(session) {
  if (!session) {
    return;
  }

  session.officer = null;
  session.loginEmail = null;
  session.gmailInboxCache = null;
  session.googleOAuth = null;
  session.microsoftOAuth = null;
  session.imapProvider = null;
  session.oauthState = null;
  session.microsoftOAuthState = null;
  session.oauthReturnTo = null;
  session.passport = null;
}

export default { clearSessionAuthState };