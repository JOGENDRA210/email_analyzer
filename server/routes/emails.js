import express from 'express';
import { authGuard } from '../middleware/authGuard.js';
import { auditLog } from '../utils/auditLog.js';
import { normalizeGmailError } from '../utils/gmailClient.js';
import { getEmailProvider } from '../providers/index.js';

const router = express.Router();

router.get('/', authGuard, async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    const limit = Number(req.query.limit || 25);
    const pageToken = req.query.pageToken || undefined;
    const category = req.query.category || undefined;
    const searchTerm = req.query.searchTerm || undefined;
    const provider = getEmailProvider(req.session);
    const response = await provider.fetchEmails({ limit, pageToken, category, searchTerm });
    await auditLog({
      officerEmail: req.session.officer.email,
      action: 'emails:list'
    });
    res.json(response);
  } catch (error) {
    const gmailError = normalizeGmailError(error);
    if (gmailError.isScopeError) {
      try {
        if (req.session) {
          req.session.officer = null;
          req.session.googleOAuth = null;
          // save cleared session, ignore callback
          req.session.save(() => {});
        }
      } catch (e) {
        console.warn('Failed to clear session safely:', e && e.message ? e.message : e);
      }
      res.clearCookie('connect.sid');
      return res.status(401).json({
        error: 'Gmail permission is missing. Please sign in again and grant Gmail access.',
        code: 'GMAIL_SCOPE_REQUIRED'
      });
    }

    next(Object.assign(new Error(gmailError.message), { statusCode: gmailError.status }));
  }
});

router.get('/:id', authGuard, async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    const provider = getEmailProvider(req.session);
    const email = await provider.fetchEmail(req.params.id);
    await auditLog({
      officerEmail: req.session.officer.email,
      action: 'emails:view'
    });
    res.json(email);
  } catch (error) {
    const gmailError = normalizeGmailError(error);
    if (gmailError.isScopeError) {
      try {
        if (req.session && typeof req.session.destroy === 'function') {
          req.session.destroy(() => {});
        }
      } catch (e) {
        console.warn('Failed to logout safely:', e && e.message ? e.message : e);
      }
      res.clearCookie('connect.sid');
      return res.status(401).json({
        error: 'Gmail permission is missing. Please sign in again and grant Gmail access.',
        code: 'GMAIL_SCOPE_REQUIRED'
      });
    }

    next(Object.assign(new Error(gmailError.message), { statusCode: gmailError.status }));
  }
});

export default router;
