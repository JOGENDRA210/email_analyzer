export function authGuard(req, res, next) {
  if (!req.session?.officer) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  return next();
}
