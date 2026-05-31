import express from 'express';
import { authGuard } from '../middleware/authGuard.js';
import { auditLog } from '../utils/auditLog.js';
import { getComplaintStats, getFraudDashboardAnalytics, listComplaintIntelligence, listComplaints, updateComplaintStatus } from '../utils/postgres.js';

const router = express.Router();

router.get('/', authGuard, async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    const complaints = await listComplaints({
      officerEmail: req.session.officer.email,
      status: req.query.status,
      category: req.query.category,
      searchTerm: req.query.searchTerm,
      limit: Number(req.query.limit || 100)
    });

    await auditLog({
      officerEmail: req.session.officer.email,
      action: 'complaints:list'
    });

    res.json({ complaints });
  } catch (error) {
    next(error);
  }
});

router.get('/stats', authGuard, async (req, res, next) => {
  try {
    const stats = await getComplaintStats({ officerEmail: req.session.officer.email });
    res.json(stats);
  } catch (error) {
    next(error);
  }
});

router.get('/dashboard', authGuard, async (req, res, next) => {
  try {
    res.set('Cache-Control', 'no-store');
    const analytics = await getFraudDashboardAnalytics({
      officerEmail: req.session.officer.email,
      days: Number(req.query.days || 14),
      limit: Number(req.query.limit || 8)
    });

    await auditLog({
      officerEmail: req.session.officer.email,
      action: 'complaints:dashboard'
    });

    res.json(analytics);
  } catch (error) {
    next(error);
  }
});

// Dev-only test route to fetch dashboard analytics without auth. ONLY enabled when not in production.
router.get('/dashboard/dev-test', async (req, res, next) => {
  try {
    if (process.env.NODE_ENV === 'production') {
      return res.status(403).json({ error: 'Not allowed in production' });
    }

    const analytics = await getFraudDashboardAnalytics({
      officerEmail: req.query.officerEmail || 'dev-test@example.com',
      days: Number(req.query.days || 14),
      limit: Number(req.query.limit || 8)
    });

    res.json(analytics);
  } catch (error) {
    next(error);
  }
});

router.get('/intel', authGuard, async (req, res, next) => {
  try {
    const signals = await listComplaintIntelligence({
      officerEmail: req.session.officer.email,
      limit: Number(req.query.limit || 50)
    });

    res.json({ clusters: signals });
  } catch (error) {
    next(error);
  }
});

router.patch('/:id/status', authGuard, async (req, res, next) => {
  try {
    const { status, reviewNotes } = req.body || {};
    const updated = await updateComplaintStatus({
      officerEmail: req.session.officer.email,
      complaintId: Number(req.params.id),
      status,
      reviewNotes,
      reviewedBy: req.session.officer.email
    });

    if (!updated) {
      return res.status(404).json({ error: 'Complaint not found.' });
    }

    await auditLog({
      officerEmail: req.session.officer.email,
      action: `complaints:update:${updated.id}`
    });

    res.json({ complaint: updated });
  } catch (error) {
    next(error);
  }
});

export default router;