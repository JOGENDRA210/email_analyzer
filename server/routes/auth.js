import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { existsSync } from 'fs';
import crypto from 'crypto';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { auditLog } from '../utils/auditLog.js';
import passport from '../utils/passport.js';
import { getGoogleOAuthScopes, hasGoogleOAuthCredentials } from '../utils/googleOAuthClient.js';
import { detectProvider, getAuthSuggestion, getImapDefaults } from '../utils/authFlow.js';
import { clearSessionAuthState } from '../utils/sessionState.js';
import microsoftAuthRoutes from './auth/microsoftAuth.js';
import imapAuthRoutes from './auth/imapAuth.js';

// Load environment variables in priority order:
// 1. .env (base defaults)
dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)) });
// 2. .env.local (local secrets - NEVER commit to git)
if (existsSync(fileURLToPath(new URL('../.env.local', import.meta.url)))) {
  dotenv.config({ path: fileURLToPath(new URL('../.env.local', import.meta.url)), override: true });
}
// 3. .env.development (dev overrides)
if (existsSync(fileURLToPath(new URL('../.env.development', import.meta.url)))) {
  dotenv.config({ path: fileURLToPath(new URL('../.env.development', import.meta.url)), override: true });
}
// 4. .env.development.local (local dev secrets - NEVER commit to git)
if (existsSync(fileURLToPath(new URL('../.env.development.local', import.meta.url)))) {
  dotenv.config({ path: fileURLToPath(new URL('../.env.development.local', import.meta.url)), override: true });
}

const router = express.Router();

const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  // Skip rate limiting during local development or when requests originate from localhost.
  skip: (req) => {
    try {
      if (process.env.NODE_ENV !== 'production') return true;
      const ip = req.ip || req.connection?.remoteAddress || '';
      return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
    } catch (e) {
      return false;
    }
  },
  message: { error: 'Too many authentication attempts. Please try again later.' }
});

function normalizeEmail(value = '') {
  return String(value || '').trim().toLowerCase();
}

function isValidEmailAddress(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

function isAllowedWorkspaceEmail(email) {
  const normalizedEmail = normalizeEmail(email);
  const allowedDomain = normalizeEmail(process.env.GOOGLE_WORKSPACE_DOMAIN || 'cybercell.gov.in');

  if (!normalizedEmail || !allowedDomain) {
    return false;
  }

  return normalizedEmail.endsWith(`@${allowedDomain}`);
}

function validateWorkspaceLogin({ email, accessCode }) {
  const normalizedEmail = normalizeEmail(email);
  const configuredCode = String(process.env.WORKSPACE_LOGIN_CODE || '').trim();
  const isDevelopment = process.env.NODE_ENV === 'development';

  if (!isValidEmailAddress(normalizedEmail)) {
    return { ok: false, error: 'Enter a valid email address.' };
  }

  if (!isDevelopment && !isAllowedWorkspaceEmail(normalizedEmail)) {
    return { ok: false, error: 'Use an approved Google Workspace email address.' };
  }

  if (configuredCode && String(accessCode || '').trim() !== configuredCode) {
    return { ok: false, error: 'Invalid access code.' };
  }

  return { ok: true, email: normalizedEmail };
}

function passportInfoMessage(info, fallback) {
  if (!info) {
    return fallback;
  }

  if (typeof info === 'string') {
    return info;
  }

  return info.message || fallback;
}

function isGoogleOAuthClientError(error) {
  const message = String(error?.message || error?.oauthError?.message || '').toLowerCase();
  const bodyMessage = String(error?.oauthError?.data || '').toLowerCase();
  return message.includes('client secret is invalid') || message.includes('invalid_client') || bodyMessage.includes('invalid_client');
}

function sessionAuthProvider(session = {}) {
  if (session.googleOAuth) {
    return 'google-oauth';
  }

  if (session.microsoftOAuth) {
    return 'microsoft-oauth';
  }

  if (session.imapProvider) {
    return 'imap';
  }

  return 'unknown';
}

router.get('/provider', (req, res) => {
  const email = String(req.query.email || req.body?.email || '').trim();
  const provider = detectProvider(email);
  const suggestion = getAuthSuggestion(email);

  return res.json({
    email,
    provider,
    suggestion,
    imapDefaults: provider === 'imap' ? getImapDefaults(email) : null
  });
});

router.get('/google/start', authRateLimit, (req, res, next) => {
  if (!hasGoogleOAuthCredentials()) {
    return res.status(500).send('Google OAuth credentials are not configured.');
  }
  clearSessionAuthState(req.session);
  const state = crypto.randomBytes(16).toString('hex');
  req.session.oauthState = state;
  // Temporary debug log: show state/session before redirect
  console.log('DEBUG /auth/google/start — state:', state, 'sessionID:', req.sessionID, 'cookie header:', req.headers.cookie);
  req.session.oauthReturnTo = process.env.CLIENT_URL || 'http://localhost:3000';
  req.session.save((error) => {
    if (error) {
      return next(error);
    }

    return passport.authenticate('google', {
      scope: getGoogleOAuthScopes(),
      accessType: 'offline',
      prompt: 'consent',
      state
    })(req, res, next);
  });
});

router.get('/google/callback', authRateLimit, (req, res, next) => {
  const state = req.query.state;

  // Temporary debug log: show callback state and session info
  console.log('DEBUG /auth/google/callback — query.state:', state, 'sessionID:', req.sessionID, 'session.oauthState:', req.session?.oauthState, 'cookie header:', req.headers.cookie);

  if (!req.session?.oauthState || req.session.oauthState !== state) {
    return res.status(400).send('Invalid Google OAuth state.');
  }

  return passport.authenticate('google', async (err, user, info) => {
    if (err) {
      // Log the underlying OAuth error details to help debugging (do NOT leak secrets to clients)
      try {
        console.error('Google OAuth exchange error:', err && err.message ? err.message : err);
        // If passport/google returned oauthError details, show a short snippet in the server log
        if (err.oauthError && err.oauthError.data) {
          console.error('Google OAuth token error response:', String(err.oauthError.data).slice(0, 1024));
        }
      } catch (logErr) {
        console.error('Failed to log Google OAuth error details', logErr && logErr.message ? logErr.message : logErr);
      }

      if (isGoogleOAuthClientError(err)) {
        return res.status(502).send(
          'Google sign-in is misconfigured: check GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, and GOOGLE_OAUTH_REDIRECT_URI in server/.env.local.'
        );
      }

      return next(err);
    }
    if (!user) return res.status(401).send(passportInfoMessage(info, 'Google authentication failed.'));

    try {
      const profile = user.profile || {};
      const email = profile.emails?.[0]?.value || profile._json?.email || profile.id || 'signed-in-user';
      const redirectTo = req.session.oauthReturnTo || process.env.CLIENT_URL || 'http://localhost:3000';

      clearSessionAuthState(req.session);
      req.session.googleOAuth = { tokens: user.tokens };
      req.session.officer = {
        email,
        name: profile.displayName || profile._json?.name || email,
        photo: profile.photos?.[0]?.value || profile._json?.picture || ''
      };
      req.session.loginEmail = email;
      req.session.oauthState = null;

      await auditLog({ officerEmail: email, action: 'google-oauth-login', target: email });
      req.session.oauthReturnTo = null;
      return res.redirect(`${redirectTo}/?googleAuth=success`);
    } catch (error) {
      return next(error);
    }
  })(req, res, next);
});

router.post('/workspace-login', async (req, res) => {
  return res.status(410).json({ error: 'Google Workspace login is disabled. Use Google Sign-In instead.' });
});

router.post('/logout', async (req, res, next) => {
  try {
    const officerEmail = req.session?.officer?.email || 'unknown';

    await auditLog({ officerEmail, action: 'logout' });

    try {
      if (req.session) {
        clearSessionAuthState(req.session);
        req.session.save(() => {
          res.clearCookie('connect.sid');
          res.json({ ok: true });
        });
      } else {
        res.clearCookie('connect.sid');
        res.json({ ok: true });
      }
    } catch (e) {
      console.warn('Safe logout failed, falling back to clear cookie:', e && e.message ? e.message : e);
      res.clearCookie('connect.sid');
        const redirectTo = req.session.oauthReturnTo || process.env.CLIENT_URL || 'http://localhost:3000';
      res.json({ ok: true });
    }
  } catch (error) {
    next(error);
  }
});

router.get('/me', (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!req.session?.officer) {
    return res.json({ authenticated: false, officer: null });
  }

  return res.json({
    authenticated: true,
    officer: req.session.officer,
    authProvider: sessionAuthProvider(req.session)
  });
});

// Google OAuth login replaces delegated impersonation in this build.
router.post('/impersonate', async (req, res, next) => {
  return res.status(410).json({ error: 'Impersonation is disabled. Use Google OAuth sign-in.' });
});

// mount additional auth routes
router.use('/microsoft', microsoftAuthRoutes);
router.use('/imap', imapAuthRoutes);

// Receive client-side error reports (temporary diagnostic endpoint)
router.post('/log-error', (req, res) => {
  try {
    const payload = req.body || {};
    const officer = req.session?.officer?.email || 'unknown';
    console.error('Client error report from', officer, JSON.stringify(payload, null, 2));
  } catch (e) {
    console.error('Failed to log client error', e && e.message ? e.message : e);
  }
  res.json({ ok: true });
});

export default router;

