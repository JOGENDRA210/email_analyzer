import express from 'express';
import crypto from 'crypto';
import rateLimit from 'express-rate-limit';
import passport from '../../utils/passport.js';
import { auditLog } from '../../utils/auditLog.js';
import { clearSessionAuthState } from '../../utils/sessionState.js';

const router = express.Router();

const microsoftAuthRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many Microsoft login attempts. Please try again later.' }
});

function passportInfoMessage(info, fallback) {
  if (!info) {
    return fallback;
  }

  if (typeof info === 'string') {
    return info;
  }

  return info.message || fallback;
}

router.get('/start', microsoftAuthRateLimit, (req, res, next) => {
  if (!process.env.MS_CLIENT_ID || !process.env.MS_CLIENT_SECRET) {
    return res.status(500).send('Microsoft OAuth credentials are not configured.');
  }

  clearSessionAuthState(req.session);
  const state = crypto.randomBytes(16).toString('hex');
  req.session.microsoftOAuthState = state;
  req.session.oauthReturnTo = process.env.CLIENT_URL || 'http://localhost:3000';
  return req.session.save((error) => {
    if (error) {
      return next(error);
    }

    return passport.authenticate('microsoft', { state })(req, res, next);
  });
});

router.get('/callback', microsoftAuthRateLimit, (req, res, next) => {
  if (!req.session?.microsoftOAuthState || req.session.microsoftOAuthState !== req.query.state) {
    return res.status(400).send('Invalid Microsoft OAuth state.');
  }

  passport.authenticate('microsoft', async (err, user, info) => {
    if (err) return next(err);
    if (!user) return res.status(401).send(passportInfoMessage(info, 'Microsoft authentication failed.'));

    try {
      const email =
        user.profile?.emails?.[0]?.value ||
        user.profile?._json?.mail ||
        user.profile?._json?.userPrincipalName ||
        user.profile?.id ||
        'unknown';

      clearSessionAuthState(req.session);
      req.session.officer = { email, name: user.profile.displayName || email };
      req.session.loginEmail = email;
      req.session.microsoftOAuth = { tokens: { access_token: user.accessToken, refresh_token: user.refreshToken } };
      req.session.microsoftOAuthState = null;

      await auditLog({ officerEmail: email, action: 'microsoft-oauth-login', target: email });

      const redirectTo = req.session.oauthReturnTo || process.env.CLIENT_URL || 'http://localhost:3000';
      req.session.oauthReturnTo = null;
      return res.redirect(`${redirectTo}/?microsoftAuth=success`);
    } catch (e) {
      return next(e);
    }
  })(req, res, next);
});

export default router;
