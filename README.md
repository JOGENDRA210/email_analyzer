# Cyber Cell Email Intelligence Dashboard

Full-stack dashboard for cyber cell officers to authenticate with Google, Microsoft, or IMAP mailboxes, view Gmail inboxes, filter emails by complaint type, and export findings without storing passwords.

## Features

✅ **Google OAuth Sign-In** - Officer mailbox access through Google OAuth  
✅ **Passport Multi-Provider Auth** - Google, Microsoft OAuth, and custom IMAP login strategies  
✅ **Real-Time Gmail Filtering** - Query Gmail with keywords by complaint type (frozen accounts, fraud, phishing, etc.)  
✅ **Category Detection** - Automatic email categorization based on complaint patterns  
✅ **Keyword Highlighting** - Matched keywords highlighted in email bodies  
✅ **Keyboard Shortcuts** - Power user navigation (j/k for next/prev, space to mark reviewed, e for export, ? for help)  
✅ **Reviewed Emails** - Mark emails as reviewed, persisted to browser localStorage  
✅ **Smooth Animations** - Fade-in, slide-in transitions for better UX  
✅ **CSV & PDF Export** - Export filtered email list as CSV or single emails as PDF  
✅ **Session Security** - Tokens stored in httpOnly cookies only (never in localStorage)  
✅ **Audit Logging** - All actions logged with officer email and timestamp  
✅ **Rate Limiting** - 200 requests per 15 minutes to prevent abuse  
✅ **Dark Theme** - Navy and slate colors optimized for long work sessions  
✅ **Docker Deployment** - Ready for Docker, docker-compose, and Heroku/AWS/DigitalOcean  

## Stack

- **Frontend**: React 19 + Vite 5 + Tailwind CSS
- **Backend**: Node.js 18 + Express 4.21
- **Auth**: Passport.js with Google OAuth, Microsoft OAuth, and custom IMAP strategies
- **Email**: Gmail API (googleapis)
- **Session**: express-session (in-memory or MongoDB)
- **Deployment**: Docker + docker-compose, Heroku, AWS, DigitalOcean

## Quick Start

### Prerequisites
- Node.js 18+
- Google OAuth app with Gmail API access
- Optional Azure app registration for Microsoft login
- Optional IMAP app password for custom mailbox login

### Local Development

1. **Create Google OAuth Credentials**
   - Go to [console.cloud.google.com](https://console.cloud.google.com)
   - Create a new project
   - Enable the **Gmail API**
   - Configure the OAuth consent screen
   - Create an OAuth client ID for a web application
   - Add this redirect URI: `http://localhost:5000/auth/google/callback`

2. **Optional: Create Microsoft OAuth Credentials**
   - In Azure Portal, create an app registration
   - Add this web redirect URI: `http://localhost:5000/auth/microsoft/callback`
   - Add Microsoft Graph delegated permissions: `User.Read`, `Mail.Read`, and `offline_access`
   - Create a client secret and keep the value for `MS_CLIENT_SECRET`

3. **Configure Environment**
   ```bash
   cp server/.env.example server/.env
   ```
   Edit `server/.env`:
   ```
   PORT=5000
   CLIENT_URL=http://localhost:3000
   SESSION_SECRET=dev-secret-key
   AUTH_ENCRYPTION_KEY=dev-auth-encryption-key-change-me-32-characters
   AUDIT_LOG_PATH=./logs/audit.log
   ```

   To load your inbox, also set these Google OAuth values:
   ```
   GOOGLE_OAUTH_CLIENT_ID=...
   GOOGLE_OAUTH_CLIENT_SECRET=...
   GOOGLE_OAUTH_REDIRECT_URI=http://localhost:5000/auth/google/callback
   ```

   For Microsoft sign-in, also set:
   ```
   MS_CLIENT_ID=...
   MS_CLIENT_SECRET=...
   MS_REDIRECT_URI=http://localhost:5000/auth/microsoft/callback
   ```

   Before starting the classifier, pull the model used by the app:
   ```bash
   ollama pull qwen2.5:7b
   ```

   For IMAP sign-in, the client posts `{ email, password, host, port, tls }` to `/auth/imap`. Use app passwords where the mail provider supports them.

4. **Install & Run**
   ```bash
   npm install
   npm run dev
   ```
   - Client: http://localhost:3000
   - Server: http://localhost:5000
   - Classification worker: starts automatically and feeds queued emails into Ollama

## Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `j` | Next email |
| `k` | Previous email |
| `space` | Mark as reviewed |
| `e` | Export filtered list as CSV |
| `?` | Show help |

## Email Categories

Emails are automatically categorized by keywords:

- **Frozen Account** - Account blocks, freezes, restrictions
- **Fraud/Scam** - Unauthorized transactions, money loss
- **Phishing** - Fake links, credential harvesting
- **Unauthorized Transaction** - Fraudulent charges, transfers
- **Identity Theft** - Personal info misuse, account takeover
- **Threatening/Extortion** - Threats, blackmail, ransom
- **OTP Misuse** - One-time password abuse, SIM swap

## Docker Deployment

### Docker Compose (Development/Staging)

```bash
docker-compose up --build
```

Access at http://localhost (client on port 80, server on port 5000)

### Docker Build

```bash
# Build images
docker build -t cybercell-server:latest ./server
docker build -t cybercell-client:latest ./client

# Run
docker run -e PORT=5000 -p 5000:5000 cybercell-server:latest
docker run -p 80:80 cybercell-client:latest
```

## Production Deployment

See [DEPLOYMENT.md](./DEPLOYMENT.md) for comprehensive deployment guides:

- **Heroku** - Push to deploy with environment variables
- **AWS ECS** - ECR images, ALB, RDS for session persistence
- **DigitalOcean App Platform** - Connect GitHub, auto-deploy
- **Self-Hosted** - Docker Compose on VPS, nginx reverse proxy

## Configuration

### Environment Variables

**Development** (`.env.development`):
```
NODE_ENV=development
PORT=5000
CLIENT_URL=http://localhost:3000
SESSION_SECRET=dev-secret-key-change-in-production
AUTH_ENCRYPTION_KEY=dev-auth-encryption-key-change-me-32-characters
GOOGLE_OAUTH_CLIENT_ID=<google-client-id>
GOOGLE_OAUTH_CLIENT_SECRET=<google-client-secret>
GOOGLE_OAUTH_REDIRECT_URI=http://localhost:5000/auth/google/callback
MS_CLIENT_ID=<azure-client-id>
MS_CLIENT_SECRET=<azure-client-secret>
MS_REDIRECT_URI=http://localhost:5000/auth/microsoft/callback
```

**Production** (`.env.production` or hosting provider):
```
NODE_ENV=production
PORT=5000
CLIENT_URL=https://your-domain.com
HTTPS_ONLY=true
SESSION_SECRET=<generated-32-byte-hex>
AUTH_ENCRYPTION_KEY=<generated-32-byte-hex>
DATABASE_URL=postgresql://postgres:your_password@localhost:5432/postgres
MONGODB_URI=<optional-for-session-persistence>
GOOGLE_OAUTH_CLIENT_ID=<google-client-id>
GOOGLE_OAUTH_CLIENT_SECRET=<google-client-secret>
GOOGLE_OAUTH_REDIRECT_URI=https://your-api-domain.com/auth/google/callback
MS_CLIENT_ID=<azure-client-id>
MS_CLIENT_SECRET=<azure-client-secret>
MS_REDIRECT_URI=https://your-api-domain.com/auth/microsoft/callback
```

Full reference in `.env.example`.

### Persistence

**Complaints and workflow data**: Postgres via `DATABASE_URL` or `SUPABASE_DATABASE_URL`  
This can be your own Postgres server or a Supabase Postgres connection string.
**Sessions (optional)**: MongoDB Atlas
```bash
MONGODB_URI=mongodb+srv://user:pass@cluster.mongodb.net/cybercell
```

### Google Workspace Access

Mailbox access now runs through Google OAuth for the signed-in user. Set the OAuth client values above and sign in through the app to connect the inbox.

### Multi-Provider Authentication (Passport.js)

The server initializes Passport after the Express session middleware and configures:

- Google OAuth2 with `passport-google-oauth20`
- Microsoft OAuth2 with `passport-microsoft`
- IMAP providers such as Yahoo or custom mail hosts with a `passport-custom` IMAP validator

Microsoft OAuth routes:

- `GET /auth/microsoft/start`
- `GET /auth/microsoft/callback`

Environment variables required for Microsoft OAuth:

```
MS_CLIENT_ID=your-azure-app-client-id
MS_CLIENT_SECRET=your-azure-app-client-secret
MS_REDIRECT_URI=http://localhost:5000/auth/microsoft/callback
```

IMAP login route:

- `POST /auth/imap` with `{ "email": "...", "password": "...", "host": "imap.example.com", "port": 993, "tls": true }`

The server validates the IMAP connection before creating the session. IMAP passwords are encrypted before persistence using `AUTH_ENCRYPTION_KEY`, so set that value in every environment where IMAP login is enabled.

Database table `auth_providers` is created automatically and stores provider tokens and metadata. Do not store raw passwords in production — use app passwords and set `AUTH_ENCRYPTION_KEY` to a strong secret.


## Security Features

✓ **Provider Sessions** - OAuth tokens and IMAP metadata stay server-side  
✓ **httpOnly Cookies** - Session token cannot be accessed via JavaScript  
✓ **CORS Locked** - API only accessible from CLIENT_URL  
✓ **Rate Limiting** - 200 requests per 15 minutes  
✓ **Helmet.js** - Security headers (X-Frame-Options, CSP, etc.)  
✓ **HTTPS Redirect** - Enforced in production  
✓ **Audit Logging** - All actions logged by officer email + timestamp  

## API Endpoints

### Authentication
- `GET /auth/me` - Check auth status
- `GET /auth/google/start` - Start Google OAuth
- `GET /auth/google/callback` - Google OAuth callback
- `GET /auth/microsoft/start` - Start Microsoft OAuth
- `GET /auth/microsoft/callback` - Microsoft OAuth callback
- `POST /auth/imap` - Validate IMAP credentials and create a session
- `POST /auth/logout` - Logout

### Emails
- `GET /api/emails?limit=25&category=Fraud&searchTerm=bank` - List emails (filtered by Gmail query)
- `GET /api/emails/:id` - Get full email details

## Testing & Validation

See [E2E_VALIDATION.md](./E2E_VALIDATION.md) for:
- Workspace login testing
- Keyboard shortcuts validation
- Email filtering & display
- Export features
- Security checks
- Docker deployment verification

### Complaint CSV Evaluation

If you have a labeled complaint CSV such as [cyber_complaints_demo.csv](./cyber_complaints_demo.csv), you can benchmark the current keyword baseline against the CSV-backed Ollama few-shot prompt:

```bash
cd server
npm run eval:complaints
```

The script writes a JSON report to `server/logs/complaint-eval-report.json` with overall accuracy, per-label accuracy, and the baseline-vs-Ollama delta.

### Train/Test Split Benchmark

To run a supervised 70/30 train-test evaluation on the labeled complaint CSV and report accuracy plus precision:

```bash
cd server
npm run train:test:complaints
```

This writes `server/logs/complaint-train-test-report.json` and prints the accuracy, macro precision, and weighted precision to the terminal.

## Troubleshooting

### "Gmail API has not been used in project"
→ Enable Gmail API in Google Cloud Console

### "Google sign-in fails"
→ Confirm `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, and `GOOGLE_OAUTH_REDIRECT_URI` are set correctly.
→ Verify the OAuth consent screen and redirect URI are configured in Google Cloud Console.

### "Quota exceeded for quota metric 'Queries'"
→ Reduce batch size or implement exponential backoff (currently 25 msgs/request)

### "Connection refused" on localhost:5000
→ Port 5000 in use; try `PORT=5001 npm run dev`

### "502 Bad Gateway" in Docker
→ Check server container health: `docker-compose logs server`

## Architecture

```
cybercell-inbox-intelligence/
├── client/                    # React + Vite frontend
│   ├── src/
│   │   ├── components/       # React components (Header, Sidebar, EmailList, EmailViewer)
│   │   ├── utils/            # Keyword matching, CSV export, utilities
│   │   └── App.jsx           # Main app component
│   ├── Dockerfile            # Multi-stage Nginx build
│   └── nginx.conf            # Production Nginx config
├── server/                    # Node.js + Express backend
│   ├── routes/
│   │   ├── auth.js          # Google, Microsoft, and IMAP auth
│   │   ├── auth/            # Provider-specific Passport routes
│   │   └── emails.js        # Gmail API proxy
│   ├── utils/
│   │   ├── gmailClient.js   # Gmail API wrapper
│   │   ├── keywords.js      # Complaint categories
│   │   └── auditLog.js      # Logging
│   ├── middleware/
│   │   └── authGuard.js     # Protect routes
│   ├── Dockerfile            # Node.js production image
│   ├── .env.example          # Environment template
│   ├── .env.development      # Dev config
│   └── .env.production       # Prod config
├── docker-compose.yml        # Docker Compose for development
├── DEPLOYMENT.md             # Deployment guides (Heroku, AWS, DO)
├── E2E_VALIDATION.md         # E2E test plan (37 test cases)
└── README.md                 # This file
```

## Performance

- **Gmail API**: 25 msgs/request batch size (respects per-user per-minute quota)
- **Sequential Loading**: Messages fetched sequentially (not parallel) to prevent quota errors
- **Pagination**: Infinite scroll with Load More button
- **Compression**: Gzip enabled, CSS ~4KB, JS ~200KB (gzipped)
- **Caching**: Static assets cached 1 year, HTML cache-busted

## Limitations & Future Work

**Current Limitations**:
- Session stored in-memory (use MongoDB in production)
- No email threading (replies appear as separate emails)
- No batch operations (multi-select, bulk export)
- All Google accounts authorized (consider adding allowlist for production)

**Planned Features**:
- [ ] MongoDB session persistence
- [ ] Email threading/reply grouping
- [ ] Batch multi-select and bulk export
- [ ] Advanced filters (date range, sender, size)
- [ ] Email notifications for new phishing attempts
- [ ] Admin dashboard for officer management
- [ ] WCAG 2.1 AA accessibility audit
- [ ] Analytics dashboard for cybercriminal trends

## Contributing

Contributions welcome! Please:
1. Create a branch: `git checkout -b feature/my-feature`
2. Make changes and test locally
3. Submit a pull request with description

## License

Police Cyber Cell - Internal Use Only

## Support

- 📧 Issues: Check [E2E_VALIDATION.md](./E2E_VALIDATION.md) troubleshooting
- 📚 Deploy: See [DEPLOYMENT.md](./DEPLOYMENT.md)
- 🔐 Security: Report via security@[your-domain].gov

---

**Version**: 1.0.0  
**Last Updated**: 2026-05-19  
**Status**: ✓ Production Ready
