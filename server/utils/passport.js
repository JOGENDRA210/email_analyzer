import passport from 'passport';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import { Strategy as MicrosoftStrategy } from 'passport-microsoft';
import CustomStrategy from 'passport-custom';
import Imap from 'imap';
import { upsertAuthProvider } from './postgres.js';
import { encryptText } from './crypto.js';
import { getGoogleOAuthScopes, hasGoogleOAuthCredentials } from './googleOAuthClient.js';
import { detectProvider, getImapDefaults } from './authFlow.js';

function buildGoogleTokens(accessToken, refreshToken, params = {}) {
  const tokens = {
    access_token: accessToken,
    token_type: params.token_type,
    scope: params.scope,
    id_token: params.id_token
  };

  if (refreshToken) {
    tokens.refresh_token = refreshToken;
  }

  if (params.expires_in) {
    tokens.expiry_date = Date.now() + Number(params.expires_in) * 1000;
  }

  return Object.fromEntries(Object.entries(tokens).filter(([, value]) => value !== undefined && value !== null && value !== ''));
}

function getGoogleProfileEmail(profile = {}) {
  return (
    profile.emails?.[0]?.value ||
    profile._json?.email ||
    profile.id ||
    'signed-in-user'
  );
}

function getMicrosoftProfileEmail(profile = {}) {
  return (
    profile.emails?.[0]?.value ||
    profile._json?.mail ||
    profile._json?.userPrincipalName ||
    profile.id ||
    'signed-in-user'
  );
}

function toBoolean(value, fallback = true) {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }

  if (typeof value === 'boolean') {
    return value;
  }

  return ['1', 'true', 'yes', 'on'].includes(String(value).trim().toLowerCase());
}

function getImapHostCandidates({ email = '', providedHost = '' } = {}) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const domain = normalizedEmail.split('@')[1] || '';
  const candidates = [];

  const addCandidate = (value) => {
    const candidate = String(value || '').trim().toLowerCase();
    if (candidate && !candidates.includes(candidate)) {
      candidates.push(candidate);
    }
  };

  if (String(providedHost || '').trim()) {
    addCandidate(providedHost);

    return candidates;
  }

  if (domain === 'rajpolice.gov.in') {
    addCandidate('imap.rajpolice.gov.in');
    addCandidate('mail.rajpolice.gov.in');
    addCandidate('webmail.rajpolice.gov.in');
    return candidates;
  }

  if (domain === 'rajasthan.gov.in') {
    addCandidate('imap.rajasthan.gov.in');
    addCandidate('mail.rajasthan.gov.in');
    addCandidate('webmail.rajasthan.gov.in');
    return candidates;
  }

  if (domain) {
    addCandidate(`mail.${domain}`);
    addCandidate(`webmail.${domain}`);
    addCandidate(`imap.${domain}`);
  }

  return candidates;
}

function openImapConnection(config) {
  return new Promise((resolve, reject) => {
    const imap = new Imap(config);
    const finish = (error, value) => {
      imap.removeAllListeners('ready');
      imap.removeAllListeners('error');
      if (error) {
        reject(error);
        return;
      }
      resolve(value);
    };

    imap.once('ready', () => finish(null, imap));
    imap.once('error', (error) => finish(error));
    imap.connect();
  });
}

export function initPassport(app) {
  app.use(passport.initialize());
  app.use(passport.session());

  passport.serializeUser((user, done) => {
    done(null, user);
  });

  passport.deserializeUser((obj, done) => {
    done(null, obj);
  });

  if (hasGoogleOAuthCredentials()) {
    passport.use(
      new GoogleStrategy(
        {
          clientID: process.env.GOOGLE_OAUTH_CLIENT_ID,
          clientSecret: process.env.GOOGLE_OAUTH_CLIENT_SECRET,
          callbackURL: process.env.GOOGLE_OAUTH_REDIRECT_URI,
          scope: getGoogleOAuthScopes()
        },
        async (accessToken, refreshToken, params, profile, done) => {
          try {
            const email = getGoogleProfileEmail(profile);
            const tokens = buildGoogleTokens(accessToken, refreshToken, params);
            const providerData = { id: profile.id, raw: profile._json || profile };

            await upsertAuthProvider({
              userId: null,
              provider: 'google',
              email,
              accessToken,
              refreshToken,
              providerType: 'oauth',
              providerData
            });

            return done(null, { profile, tokens });
          } catch (error) {
            return done(error);
          }
        }
      )
    );
  }

  // Microsoft strategy
  try {
    if (process.env.MS_CLIENT_ID && process.env.MS_CLIENT_SECRET) {
      passport.use(
        new MicrosoftStrategy(
          {
            clientID: process.env.MS_CLIENT_ID,
            clientSecret: process.env.MS_CLIENT_SECRET,
            callbackURL: process.env.MS_REDIRECT_URI || '/auth/microsoft/callback',
            scope: ['user.read', 'mail.read', 'offline_access']
          },
          async (accessToken, refreshToken, profile, done) => {
            try {
              const email = getMicrosoftProfileEmail(profile);
              const provider = 'microsoft';
              const providerType = 'oauth';
              const providerData = { id: profile.id, raw: profile._json || profile };

              await upsertAuthProvider({ userId: null, provider, email, accessToken, refreshToken, providerType, providerData });

              return done(null, { profile, accessToken, refreshToken });
            } catch (e) {
              return done(e);
            }
          }
        )
      );
    }
  } catch (e) {
    console.warn('Failed to initialize Microsoft passport strategy:', e && e.message ? e.message : e);
  }

  // IMAP custom strategy: accept credentials from form and validate by opening an IMAP connection
  passport.use(
    'imap-custom',
    new CustomStrategy(async (req, done) => {
      try {
        const { email, password, host: providedHost, port: providedPort, tls: providedTls } = req.body || {};
        if (!email || !password) {
          return done(null, false, { message: 'Missing IMAP credentials' });
        }

        const providerConfig = detectProvider(email);
        const imapDefaults = getImapDefaults(email);
        const hostCandidates = getImapHostCandidates({ email, providedHost: providedHost || imapDefaults.host || '' });
        const port = Number(providedPort || imapDefaults.port || 993) || 993;
        const tls = toBoolean(providedTls, imapDefaults.tls);

        console.log('IMAP LOGIN', {
          email,
          hasPassword: Boolean(password),
          hostCandidates,
          port,
          tls,
          detectedProvider: providerConfig
        });

        if (providerConfig === 'unknown' && hostCandidates.length === 0) {
          return done(null, false, { message: 'Advanced IMAP settings are required for this email provider.' });
        }

        let lastError = null;

        for (const host of hostCandidates) {
          try {
            const imapConfig = {
              user: email,
              password,
              host,
              port,
              tls,
              tlsOptions: {
                servername: host,
                rejectUnauthorized: process.env.NODE_ENV === 'production'
              }
            };

            const imap = await openImapConnection(imapConfig);

            try {
              imap.end();
            } catch (endError) {
              console.warn('Failed to close IMAP connection cleanly:', endError && endError.message ? endError.message : endError);
            }

            const provider = 'imap';
            const providerType = 'imap';
            const providerData = {
              host,
              port,
              tls,
              detectedProvider: providerConfig,
              encryptedPassword: encryptText(password)
            };

            try {
              await upsertAuthProvider({ userId: null, provider, email, accessToken: null, refreshToken: null, providerType, providerData });
            } catch (storeError) {
              console.warn('Failed to persist IMAP provider; continuing with session fallback:', storeError && storeError.message ? storeError.message : storeError);
            }

            return done(null, { email, provider, providerData });
          } catch (error) {
            lastError = error;
            console.error('IMAP ERROR', {
              email,
              host,
              port,
              tls,
              message: error && error.message ? error.message : error,
              code: error && error.code ? error.code : undefined,
              command: error && error.command ? error.command : undefined
            });
          }
        }

        return done(null, false, {
          message: String(lastError && lastError.message ? lastError.message : 'IMAP authentication failed')
        });
      } catch (err) {
        return done(err);
      }
    })
  );
}

export default passport;
