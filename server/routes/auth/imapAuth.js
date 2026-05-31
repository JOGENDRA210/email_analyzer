import express from 'express';
import rateLimit from 'express-rate-limit';
import passport from '../../utils/passport.js';
import { auditLog } from '../../utils/auditLog.js';
import { clearSessionAuthState } from '../../utils/sessionState.js';

const router = express.Router();

const imapAuthRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => {
    try {
      if (process.env.NODE_ENV !== 'production') return true;
      const ip = req.ip || req.connection?.remoteAddress || '';
      return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
    } catch (e) {
      return false;
    }
  },
  message: { error: 'Too many IMAP login attempts. Please try again later.' }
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

// POST /auth/imap - accepts { email, password }
router.post('/', imapAuthRateLimit, (req, res, next) => {
  passport.authenticate('imap-custom', async (err, user, info) => {
    if (err) {
      console.error('IMAP authentication error:', err && err.message ? err.message : err);
      return res.status(err.statusCode || 400).json({
        error: passportInfoMessage(err, 'IMAP authentication failed')
      });
    }
    if (!user) return res.status(400).json({ error: passportInfoMessage(info, 'IMAP authentication failed') });

    try {
      const email = user.email || (req.body && req.body.email) || 'unknown';
      clearSessionAuthState(req.session);
      req.session.officer = { email, name: email };
      req.session.loginEmail = email;
      req.session.imapProvider = user.providerData || { email };

      await auditLog({ officerEmail: email, action: 'imap-login', target: email });

      return req.session.save((saveError) => {
        if (saveError) {
          console.error('Failed to save IMAP session:', saveError && saveError.message ? saveError.message : saveError);
          return next(saveError);
        }

        return res.json({ ok: true, authProvider: 'imap' });
      });
    } catch (e) {
      return next(e);
    }
  })(req, res, next);
});

export default router;
