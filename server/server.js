// ⚠️ MUST be the first import — loads all .env files before any other module reads process.env
import './loadEnv.js';

import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import session from 'express-session';
import pgSession from 'connect-pg-simple';
import { initPassport } from './utils/passport.js';
import rateLimit from 'express-rate-limit';
import MongoStore from 'connect-mongo';
import authRoutes from './routes/auth.js';
import complaintRoutes from './routes/complaints.js';
import emailRoutes from './routes/emails.js';
import { connection as redisConnection } from './queues/classificationQueue.js';
import { ensureDatabase, pingDatabase } from './utils/postgres.js';

function maskConnectionString(value = '') {
  return String(value || '').replace(/:\/\/([^:]+):([^@]+)@/, '://$1:***@');
}

if (process.env.DEBUG === 'true') {
  console.log('DEBUG DATABASE_URL:', maskConnectionString(process.env.DATABASE_URL));
}

const app = express();
const port = Number(process.env.PORT || 5000);
const clientUrl = process.env.CLIENT_URL || 'http://localhost:3000';
const PgSession = pgSession(session);

function isGoogleOAuthSecretError(error) {
  const message = String(error?.message || error?.oauthError?.message || '').toLowerCase();
  const body = String(error?.oauthError?.data || '').toLowerCase();
  return message.includes('the provided client secret is invalid') || message.includes('invalid_client') || body.includes('invalid_client');
}

process.on('uncaughtException', (error) => {
  if (isGoogleOAuthSecretError(error)) {
    console.warn('Google OAuth is misconfigured: fix GOOGLE_OAUTH_CLIENT_SECRET in server/.env.local to enable Google sign-in.');
    return;
  }

  console.error(error.stack || error.message || error);
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  if (isGoogleOAuthSecretError(reason)) {
    console.warn('Google OAuth is misconfigured: fix GOOGLE_OAUTH_CLIENT_SECRET in server/.env.local to enable Google sign-in.');
    return;
  }

  console.error(reason && reason.stack ? reason.stack : reason);
  process.exit(1);
});

const sessionStore = process.env.MONGODB_URI
  ? MongoStore.create({ mongoUrl: process.env.MONGODB_URI, collectionName: 'sessions' })
  : (process.env.SUPABASE_DATABASE_URL || process.env.DATABASE_URL || process.env.POSTGRES_URL)
    ? new PgSession({
        conObject: {
          connectionString: process.env.SUPABASE_DATABASE_URL || process.env.DATABASE_URL || process.env.POSTGRES_URL,
          ssl: process.env.PGSSLMODE === 'require' ? { rejectUnauthorized: false } : false
        },
        tableName: 'sessions',
        createTableIfMissing: true
      })
    : undefined;

app.set('trust proxy', 1);
app.use((req, res, next) => {
  if (process.env.NODE_ENV === 'production' && req.headers['x-forwarded-proto'] !== 'https') {
    return res.redirect(`https://${req.headers.host}${req.originalUrl}`);
  }

  return next();
});
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '1mb' }));
app.use(
  cors({
    origin: clientUrl,
    credentials: true
  })
);
app.use(
  rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 200,
    standardHeaders: true,
    legacyHeaders: false,
    // skip health checks so monitoring systems aren't rate-limited
    skip: (req) => {
      try {
        return req.path === '/' || req.path === '/health' || req.originalUrl?.startsWith('/health');
      } catch (e) {
        return false;
      }
    }
  })
);
app.use(
  session({
    secret: process.env.SESSION_SECRET || 'replace-me',
    resave: false,
    saveUninitialized: false,
    store: sessionStore,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production'
    }
  })
);

// initialize passport after session middleware
initPassport(app);

app.get('/', (req, res) => {
  res.json({
    ok: true,
    service: 'Cyber Cell server',
    message: 'Server is running. Use /health to check Ollama, Postgres, and Redis.',
    clientUrl,
    healthUrl: '/health'
  });
});

app.get('/health', async (req, res) => {
  const results = {
    ok: true,
    services: {
      ollama: { ok: false },
      postgres: { ok: false },
      redis: { ok: false }
    }
  };

  // Check Ollama
  try {
    // Normalize OLLAMA_URL: if the env includes an /api/ path (eg. /api/generate),
    // strip that so we can reliably append `/api/tags` for the health probe.
    const rawOllama = process.env.OLLAMA_URL || 'http://127.0.0.1:11434';
    const ollamaBase = String(rawOllama).replace(/\/api\/.+$/, '').replace(/\/$/, '');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    const resp = await fetch(`${ollamaBase}/api/tags`, {
      method: 'GET',
      signal: controller.signal
    });
    clearTimeout(timeout);
    if (resp.ok) {
      results.services.ollama.ok = true;
    } else {
      results.services.ollama.ok = false;
      results.services.ollama.status = resp.status;
    }
  } catch (e) {
    results.services.ollama.ok = false;
    results.services.ollama.error = e && e.message ? e.message : String(e);
  }

  // Check Redis
  try {
    if (redisConnection) {
      const pong = await redisConnection.ping();
      results.services.redis.ok = pong === 'PONG' || pong === 'pong';
    }
  } catch (e) {
    results.services.redis.ok = false;
    results.services.redis.error = e && e.message ? e.message : String(e);
  }

  // Check Postgres
  try {
    results.services.postgres.ok = await pingDatabase();
  } catch (e) {
    results.services.postgres.ok = false;
    results.services.postgres.error = e && e.message ? e.message : String(e);
  }

  results.ok = results.services.ollama.ok && results.services.redis.ok && results.services.postgres.ok;
  return res.status(200).json(results);
});
app.use('/auth', authRoutes);
app.use('/api/emails', emailRoutes);
app.use('/api/complaints', complaintRoutes);

app.use((error, req, res, next) => {
  const statusCode = error.response?.status || error.statusCode || error.status || 500;
  const message =
    error.response?.data?.error?.message ||
    error.response?.data?.error ||
    error.message ||
    'Internal server error';

  console.error(error.stack || error.message || error);
  res.status(statusCode).json({ error: message });
});

try {
  await ensureDatabase();
  app.listen(port, () => {
    console.log(`Cyber Cell server running on port ${port}`);
  });
} catch (error) {
  console.warn('Postgres unavailable at startup, continuing without database:', error && error.message ? error.message : error);
  app.listen(port, () => {
    console.log(`Cyber Cell server running on port ${port}`);
  });
}
