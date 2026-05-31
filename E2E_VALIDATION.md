# E2E Validation Checklist

## Pre-Flight Checks ✓
- [x] Build passes: `npm run build` completes with 0 errors
- [x] Dev server starts: `npm run dev` launches both client (3000) and server (5000)
- [x] No TypeScript/ESLint errors detected
- [x] Docker files created (Dockerfile, docker-compose.yml)
- [x] Environment configs in place (.env.development, .env.production)
- [x] Deployment guide available (DEPLOYMENT.md)

---

## OAuth Flow Testing

### Setup
1. Start dev server: `npm run dev`
2. Open http://localhost:3000 in browser

### Test Cases

#### TC-1: Initial Load (Unauthenticated)
- [ ] Login page displays: "CyberCell Inbox Intelligence"
- [ ] "Sign in with Google" button visible
- [ ] No errors in console

#### TC-2: OAuth Sign In
- [ ] Click "Sign in with Google"
- [ ] Redirected to Google consent screen
- [ ] Accept permissions (gmail.readonly, userinfo.email, profile)
- [ ] Redirected back to app
- [ ] Officer info displayed (name, email, photo) in header
- [ ] Inbox loads automatically

#### TC-3: Session Persistence
- [ ] After login, refresh page (F5)
- [ ] Still authenticated (no redirect to login)
- [ ] Officer info still visible

#### TC-4: Logout
- [ ] Click officer name/logout button
- [ ] Redirected to OAuth consent screen
- [ ] Session cleared
- [ ] Login page displays again

---

## Email Filtering & Display

### Setup
- Ensure logged in and inbox loaded

### Test Cases

#### TC-5: Category Filtering
- [ ] Click "Frozen Account" category button
- [ ] Inbox re-queries with frozen account keywords
- [ ] Shows count of matching emails
- [ ] Select first email, verify it contains category keywords

#### TC-6: Custom Search
- [ ] Type in search box (e.g., "bank account")
- [ ] Inbox re-filters to matching emails
- [ ] Combine with category filter (should narrow results)
- [ ] Clear search, verify all category emails return

#### TC-7: Email Display
- [ ] Click email in list
- [ ] Right panel shows full email details
- [ ] From, Date, Category headers visible
- [ ] Full email body displayed (HTML or plain text)
- [ ] Keywords highlighted in yellow

#### TC-8: Category Tags
- [ ] Email shows matched categories as badges
- [ ] First 3 categories visible (truncated if >3)
- [ ] Border color on email card matches primary category

---

## Keyboard Shortcuts

### Test Cases

#### TC-9: Navigation (j/k)
- [ ] Select first email
- [ ] Press 'j' → moves to next email
- [ ] Press 'k' → moves to previous email
- [ ] At last email, 'j' does nothing (boundary)
- [ ] At first email, 'k' does nothing (boundary)

#### TC-10: Mark as Reviewed (space)
- [ ] Select an email
- [ ] Press 'space'
- [ ] "Reviewed" badge appears in email list (green, strikethrough)
- [ ] "Reviewed" badge appears in detail panel
- [ ] Button changes to "✓ Marked Reviewed" (disabled)

#### TC-11: Export (e)
- [ ] Press 'e'
- [ ] CSV file downloads (cybercell-export-*.csv)
- [ ] File contains headers: subject, from, date, snippet, category

#### TC-12: Help (?)
- [ ] Press '?'
- [ ] Help dialog shows all shortcuts

---

## Reviewed Emails & Persistence

### Test Cases

#### TC-13: Mark Multiple as Reviewed
- [ ] Mark 3 emails as reviewed (space or button)
- [ ] All show green "✓ Reviewed" badges
- [ ] Refresh page (F5)
- [ ] Reviewed badges still present (localStorage persisted)

#### TC-14: Reviewed State Across Filters
- [ ] Mark email as reviewed
- [ ] Change category filter
- [ ] Return to original category
- [ ] Email still shows "✓ Reviewed" badge

#### TC-15: Reviewed Badge Styling
- [ ] Reviewed emails appear slightly faded (opacity-60)
- [ ] Subject text appears grayed out and struck-through
- [ ] List still clickable and selectable

---

## Export Features

### Test Cases

#### TC-16: CSV Export
- [ ] Filter to a category (e.g., 5 emails)
- [ ] Click "Export Filtered Emails as CSV"
- [ ] CSV file downloads
- [ ] Open CSV: rows match filtered emails
- [ ] Headers: subject, from, date, snippet, category

#### TC-17: PDF Export (Single Email)
- [ ] Select an email
- [ ] Click "Export as PDF"
- [ ] PDF downloads (cybercell-email-*.pdf)
- [ ] PDF contains:
  - [ ] CyberCell header
  - [ ] Subject, From, Date
  - [ ] Full email body
  - [ ] Proper formatting (no HTML tags visible)

#### TC-18: Print View
- [ ] Select an email
- [ ] Click "Print View" or Ctrl+P
- [ ] Print preview shows clean layout
- [ ] Sidebar hidden (no-print class)
- [ ] Header hidden (no-print class)

---

## UI/UX Polish

### Test Cases

#### TC-19: Animations
- [ ] Open detail panel → see fadeIn animation on email details
- [ ] Mark as reviewed → see slideIn animation on "✓ Reviewed" badge
- [ ] Hover buttons → smooth color transitions
- [ ] Click buttons → scale-95 active state

#### TC-20: Dark Mode Colors
- [ ] Navy background (#0f1623): visible and consistent
- [ ] Panel backgrounds: subtle gradients visible
- [ ] Blue accents (#2563eb): appear in selected state
- [ ] Text contrast: all text readable (WCAG AA compliant)

#### TC-21: Responsive Design
- [ ] Desktop (>1024px):
  - [ ] Sidebar left, email list center, detail panel right
  - [ ] All three panels visible
- [ ] Tablet (768-1024px):
  - [ ] Layout adjusts
  - [ ] Email detail overlays or sidebar collapses
- [ ] Mobile (<768px):
  - [ ] Hamburger menu or stacked layout
  - [ ] Close button on detail panel
  - [ ] List still scrollable

#### TC-22: Error Handling
- [ ] Disconnect internet → see error message
- [ ] Invalid OAuth state → error message displays
- [ ] Gmail API error → actual error shown (not generic)

---

## Performance & Limits

### Test Cases

#### TC-23: Pagination
- [ ] Load initial batch (25 emails)
- [ ] Scroll to bottom
- [ ] "Load More" button appears
- [ ] Click or auto-scroll
- [ ] New emails append to list
- [ ] No duplicates

#### TC-24: Quota Management
- [ ] Rapid category switching (5+ times in 5 sec)
- [ ] App remains responsive
- [ ] No "quota exceeded" errors
- [ ] Each query completes within 2-3 seconds

#### TC-25: Large Email Body
- [ ] Select email with large body (>100KB)
- [ ] Loads and displays without lag
- [ ] Keyword highlighting works
- [ ] Scrolling is smooth

---

## Audit Logging

### Test Cases

#### TC-26: Audit Log File
- [ ] Login → check server logs/audit.log
- [ ] Should contain JSON line: `{"action":"login","email":"officer@example.com","timestamp":"..."}`
- [ ] View emails → audit log entry recorded
- [ ] Logout → audit log entry recorded

#### TC-27: Audit Log Location
- [ ] Development: `./logs/audit.log` relative to server
- [ ] Docker: `/app/logs/audit.log` (mounted as volume)
- [ ] Entries are JSON lines (one per line)

---

## Docker Deployment Validation

### Test Cases

#### TC-28: Build Docker Images
```bash
docker build -t cybercell-server:test ./server
docker build -t cybercell-client:test ./client
```
- [ ] Both build successfully (exit code 0)
- [ ] No build errors

#### TC-29: Run with Docker Compose
```bash
docker-compose up --build
```
- [ ] Server container starts (port 5000)
- [ ] Client container starts (port 80 + 3000)
- [ ] Both containers pass health checks
- [ ] App accessible at http://localhost
- [ ] OAuth flow works in Docker
- [ ] Gmail API calls work

#### TC-30: Docker Logs
```bash
docker-compose logs
```
- [ ] No FATAL errors
- [ ] Server listening message appears
- [ ] Client server started message appears

---

## Security Validation

### Test Cases

#### TC-31: Session Security
- [ ] Tokens stored only in httpOnly cookies (not localStorage)
- [ ] Open DevTools → Application → Cookies
- [ ] Should see `connect.sid` (session cookie)
- [ ] Should NOT see `accessToken` or `refreshToken`

#### TC-32: CORS
- [ ] Dev: Requests to /api/* proxied correctly
- [ ] No CORS errors in console

#### TC-33: Rate Limiting
- [ ] Send 200+ requests in 15 minutes
- [ ] 200th+ request blocked (429 Too Many Requests)
- [ ] Error message clear

#### TC-34: HTTPS Redirect (Production Only)
- [ ] In production, `http://` requests redirect to `https://`
- [ ] Secure flag set on cookies

---

## Browser Compatibility

### Test Cases

#### TC-35: Chrome/Edge (Chromium)
- [ ] All features work
- [ ] No console errors

#### TC-36: Firefox
- [ ] All features work
- [ ] No console errors
- [ ] Keyboard shortcuts work

#### TC-37: Safari
- [ ] OAuth flow completes
- [ ] Email display renders correctly
- [ ] Keyboard shortcuts work

---

## Final Sign-Off

### Manual Testing
- [ ] All 37 test cases passed
- [ ] No critical bugs found
- [ ] All console warnings are non-critical

### Automated Testing (Optional for Future)
- [ ] Unit tests for keyword matcher
- [ ] Integration tests for Gmail API proxy
- [ ] E2E tests with Cypress/Playwright

### Deployment Readiness
- [ ] Production env vars documented
- [ ] Docker images built and pushed to registry (if applicable)
- [ ] Deployment guide reviewed
- [ ] Rollback plan in place

---

## Sign-Off

**Tested By:** _______________  
**Date:** _______________  
**Build Version:** 1.0.0  
**Status:** ✓ Ready for Production / ✗ Hold for Review  

---

## Known Limitations

1. **Gmail API Quota**: Per-user per-minute limit; batch size set to 25 to prevent throttling
2. **Session Duration**: Default 24 hours; configurable via express-session
3. **Email Threading**: Not implemented; replies appear as separate emails
4. **Batch Operations**: Multi-select not yet implemented
5. **Database**: Sessions stored in-memory; use MongoDB in production for persistence
6. **User Management**: No admin dashboard; all Google users can access (unless restricted at OAuth level)

---

## Next Phase Enhancements

- [ ] Implement MongoDB session persistence
- [ ] Add email threading (group replies)
- [ ] Add batch operations (multi-select, bulk export)
- [ ] Advanced filters (date range, sender, size)
- [ ] Email notifications for new phishing attempts
- [ ] Dark mode toggle (currently hardcoded)
- [ ] Accessibility audit (WCAG 2.1 AA)
- [ ] Performance optimization (code splitting)
- [ ] Analytics dashboard for cybercriminal trends

---

*Test Plan Created: 2026-05-19*  
*Version: 1.0*
