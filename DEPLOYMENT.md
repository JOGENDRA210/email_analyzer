# CyberCell Inbox Intelligence - Deployment Guide

## Quick Start (Docker)

### Prerequisites
- Docker & Docker Compose installed
- Google OAuth credentials for a web application

### Local Docker Deployment

```bash
# 1. Clone/enter the project
cd cybercell-inbox-intelligence

# 2. Create .env file with your credentials
cp server/.env.example server/.env
# Edit server/.env with your OAuth and database settings

# 2b. Pull the Ollama model used by the classifier
ollama pull qwen2.5:7b

# 3. Build and run
docker-compose up --build

# Access at http://localhost
```

---

## Production Deployment

### Option 1: Heroku Deployment

**Prerequisites:**
- Heroku CLI installed
- GitHub account (for CD pipeline)

**Steps:**

```bash
# 1. Create Heroku app
heroku create cybercell-inbox-intelligence
heroku stack:set container

# 5. Set environment variables
heroku config:set NODE_ENV=production
heroku config:set CLIENT_URL=https://cybercell-inbox-intelligence.herokuapp.com
heroku config:set SESSION_SECRET=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
heroku config:set GOOGLE_OAUTH_CLIENT_ID=your-oauth-client-id.apps.googleusercontent.com
heroku config:set GOOGLE_OAUTH_CLIENT_SECRET=your-oauth-client-secret
heroku config:set GOOGLE_OAUTH_REDIRECT_URI=https://your-app.com/auth/google/callback

# 3. Deploy
git push heroku main

# 4. View logs
heroku logs --tail
```

### Option 2: AWS ECS + ALB

**Prerequisites:**
- AWS account with ECS, ECR, ALB access
- AWS CLI configured

**Steps:**

```bash
# 1. Create ECR repositories
aws ecr create-repository --repository-name cybercell-server
aws ecr create-repository --repository-name cybercell-client

# 2. Build and push images
aws ecr get-login-password --region us-east-1 | docker login --username AWS --password-stdin <account-id>.dkr.ecr.us-east-1.amazonaws.com

docker build -t cybercell-server:latest ./server
docker tag cybercell-server:latest <account-id>.dkr.ecr.us-east-1.amazonaws.com/cybercell-server:latest
docker push <account-id>.dkr.ecr.us-east-1.amazonaws.com/cybercell-server:latest

docker build -t cybercell-client:latest ./client
docker tag cybercell-client:latest <account-id>.dkr.ecr.us-east-1.amazonaws.com/cybercell-client:latest
docker push <account-id>.dkr.ecr.us-east-1.amazonaws.com/cybercell-client:latest

# 3. Create ECS cluster, task definitions, and services (via AWS Console or CloudFormation)
# 4. Configure Application Load Balancer
# 5. Set up RDS for MongoDB session persistence (optional)
```

### Option 3: DigitalOcean App Platform

**Steps:**

```bash
# 1. Connect GitHub repository to DigitalOcean App Platform
# 2. Create app from docker-compose.yml
# 3. Set environment variables in App Platform dashboard
# 4. Deploy
```

---

## Security Hardening Checklist

- [ ] Set `HTTPS_ONLY=true` in production
- [ ] Generate a strong SESSION_SECRET: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
- [ ] Configure Google Workspace service account + Domain-Wide Delegation
- [ ] Enable firewall rules (only allow HTTPS port 443)
- [ ] Use managed SSL certificate (Let's Encrypt or AWS ACM)
- [ ] Enable CORS only for your domain
- [ ] Configure rate limiting (included, tune RATE_LIMIT_MAX_REQUESTS if needed)
- [ ] Set up log aggregation (CloudWatch, DataDog, etc.)
- [ ] Enable database encryption (if using MongoDB Atlas)
- [ ] Regularly update dependencies: `npm audit fix`

---

## Session Persistence (MongoDB)

Complaint storage: Postgres via `DATABASE_URL`

Default session storage: In-memory (lost on restart)

**For Production:** Use MongoDB Atlas for persistent sessions

```bash
# 1. Create MongoDB Atlas cluster
# 2. Get connection string: mongodb+srv://user:pass@cluster.mongodb.net/dbname

# 3. Set environment variable
heroku config:set MONGODB_URI=mongodb+srv://user:pass@cluster.mongodb.net/cybercell

# 4. Sessions automatically persist to MongoDB
```

### Google OAuth Inbox Access

Use this for mailbox access from the signed-in Google account:

```bash
GOOGLE_OAUTH_CLIENT_ID=your-oauth-client-id.apps.googleusercontent.com
GOOGLE_OAUTH_CLIENT_SECRET=your-oauth-client-secret
GOOGLE_OAUTH_REDIRECT_URI=http://localhost:5000/auth/google/callback
```

Required Google Cloud steps:

1. Create a Google Cloud project.
2. Enable the Gmail API.
3. Configure the OAuth consent screen.
4. Create a web application OAuth client.
5. Add the redirect URI used by the app.

With those settings in place, the app can access the signed-in user's inbox after Google consent.

---

## Monitoring & Maintenance

### Health Checks
- Server health check: `GET /` returns 200
- Kubernetes: Built-in health checks configured in Dockerfile

### Logs
- Audit logs: `logs/audit.log` (mount as volume in Docker)
- Application logs: Container stdout (Docker Compose logs, Heroku logs, etc.)
- Access logs: Nginx logs in client container

### Scaling
- Horizontal: Run multiple server instances behind load balancer
- Vertical: Increase container memory/CPU in hosting provider settings
- Gmail API: Current implementation handles ~25 msgs/request; adjust for more users

### Backup
- Audit logs: Back up periodically to S3/GCS
- Session data: Stored in session storage only (no backup needed)
- User data: Not persisted (emails fetched live from Gmail)

---

## Troubleshooting

### "Gmail API has not been used in project"
- Solution: Enable Gmail API in Google Cloud Console

### Google sign-in fails
- Ensure `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, and `GOOGLE_OAUTH_REDIRECT_URI` are set correctly.
- Verify the OAuth consent screen and redirect URI are configured in Google Cloud Console.

### "Quota exceeded"
- Reduce batch size or add exponential backoff
- Current settings: 25 msgs/request, sequential loading

### Nginx 502 Bad Gateway
- Check if server container is running and healthy
- Verify `docker-compose.yml` network configuration
- Check server logs: `docker-compose logs server`

### "Connection refused" on localhost:5000
- Port already in use: `lsof -i :5000` and kill process
- Or change PORT env variable to 5001

---

## Environment Variables Reference

| Variable | Development | Production | Required |
|----------|---|---|---|
| `NODE_ENV` | `development` | `production` | ✓ |
| `PORT` | 5000 | 5000 | ✓ |
| `CLIENT_URL` | `http://localhost:3000` | `https://yourdomain.com` | ✓ |
| `SESSION_SECRET` | any string | generated (32 bytes) | ✓ |
| `AUDIT_LOG_PATH` | `./logs/audit.log` | `/app/logs/audit.log` | ✓ |
| `DATABASE_URL` | `postgresql://...` | `postgresql://...` | ✓ |
| `MONGODB_URI` | - | `mongodb+srv://...` | ✗ (optional) |
| `HTTPS_ONLY` | false | true | ✗ |
| `RATE_LIMIT_MAX_REQUESTS` | 200 | 200 | ✗ |

---

## Docker Deployment Reference

### Build Images Locally
```bash
docker build -t cybercell-server:latest ./server
docker build -t cybercell-client:latest ./client
```

### Run Individual Containers
```bash
# Server only
docker run -e PORT=5000 -e NODE_ENV=production -p 5000:5000 cybercell-server:latest

# Client only
docker run -p 80:80 cybercell-client:latest
```

### Docker Compose Commands
```bash
# Start all services
docker-compose up

# Build and start
docker-compose up --build

# Start in background
docker-compose up -d

# Stop services
docker-compose down

# View logs
docker-compose logs -f

# View specific service logs
docker-compose logs -f server
docker-compose logs -f client
```

---

## Support

For issues or questions:
1. Check logs: `docker-compose logs`
2. Review [README.md](README.md) for setup instructions
3. Check Google Cloud Console OAuth configuration
4. Verify Gmail API is enabled on your project

---

*Last Updated: 2026-05-19*
*Version: 1.0.0*
