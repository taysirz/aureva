'use strict';

// AURÉVA account identity layer. Account sessions are opaque random credentials;
// only SHA-256 hashes are stored in PostgreSQL. Passwords use Node's scrypt KDF.
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const scrypt = promisify(crypto.scrypt);
const ProgressSummary = require('./progress-summary');
const ResearchPolicy = require('./research-policy');

const SESSION_DAYS = 30;
const VERIFY_HOURS = 24;
const RESET_MINUTES = 60;
const SCRYPT = Object.freeze({ N: 32768, r: 8, p: 1, keyLength: 64, maxmem: 128 * 1024 * 1024 });
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

function accountError(message, status = 400) {
  const error = new Error(message);
  error.status = status;
  return error;
}
function normalizeEmail(value) {
  const email = String(value || '').trim().toLowerCase();
  if (email.length > 254 || !EMAIL_RE.test(email)) throw accountError('Enter a valid email address.');
  return email;
}
function validatePassword(value) {
  const password = String(value || '');
  if (password.length < 10) throw accountError('Use a password with at least 10 characters.');
  if (password.length > 128) throw accountError('Your password must be 128 characters or fewer.');
  return password;
}
function randomToken(bytes = 32) { return crypto.randomBytes(bytes).toString('base64url'); }
function hashToken(token) { return crypto.createHash('sha256').update(String(token || '')).digest('hex'); }
function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}
function mergeProgressSummaries(leftRaw, rightRaw, { sumDaily = false } = {}) {
  const left = ProgressSummary.sanitizeProgressSummary(leftRaw);
  const right = ProgressSummary.sanitizeProgressSummary(rightRaw);
  const a = left.storage.aurevaState, b = right.storage.aurevaState;
  const max = (x, y) => Math.max(Number(x) || 0, Number(y) || 0);
  const mergeMap = (x = {}, y = {}, limit = 100000) => Object.fromEntries([...new Set([...Object.keys(x || {}), ...Object.keys(y || {})])].map(key => [key, sumDaily ? Math.min(limit, (Number(x?.[key]) || 0) + (Number(y?.[key]) || 0)) : max(x?.[key], y?.[key])]));
  const mergeRecords = (x = [], y = [], limit = 300) => {
    const byKey = new Map();
    for (const item of [...(x || []), ...(y || [])]) byKey.set(canonicalJson(item), item);
    return [...byKey.values()].sort((u, v) => String(u.endedAt || u.createdAt || u.startedAt || '').localeCompare(String(v.endedAt || v.createdAt || v.startedAt || ''))).slice(-limit);
  };
  const planted = [a.plant.plantedAt, b.plant.plantedAt].filter(Boolean).sort()[0] || null;
  return ProgressSummary.sanitizeProgressSummary({
    format: ProgressSummary.FORMAT, scope: 'progress-summary-only', exportedAt: new Date().toISOString(), includedStorageKeys: ['aurevaState'],
    storage: { aurevaState: {
      plant: {
        growthPoints: max(a.plant.growthPoints, b.plant.growthPoints), health: max(a.plant.health, b.plant.health),
        growthDays: max(a.plant.growthDays, b.plant.growthDays), plantedAt: planted,
        qualifiedDates: [...new Set([...(a.plant.qualifiedDates || []), ...(b.plant.qualifiedDates || [])])].sort().slice(-90),
        milestones: [...new Set([...(a.plant.milestones || []), ...(b.plant.milestones || [])])].sort((x, y) => x - y).slice(-20)
      },
      lifeGrowth: { activityLog: mergeRecords(a.lifeGrowth.activityLog, b.lifeGrowth.activityLog, 240) },
      digitalAwareness: { focusSessions: mergeRecords(a.digitalAwareness.focusSessions, b.digitalAwareness.focusSessions, 180) },
      browsing: {
        dailyMinutesByCategory: mergeMap(a.browsing.dailyMinutesByCategory, b.browsing.dailyMinutesByCategory, 1440),
        dailyActiveMinutes: mergeMap(a.browsing.dailyActiveMinutes, b.browsing.dailyActiveMinutes, 1440),
        dailyNetPoints: mergeMap(a.browsing.dailyNetPoints, b.browsing.dailyNetPoints, 100000),
        dailyBrowserPoints: mergeMap(a.browsing.dailyBrowserPoints, b.browsing.dailyBrowserPoints, 100000),
        pointEvents: mergeRecords(a.browsing.pointEvents, b.browsing.pointEvents, 300)
      }
    } }
  });
}
function safeEqualHex(left, right) {
  const a = Buffer.from(String(left || ''), 'hex');
  const b = Buffer.from(String(right || ''), 'hex');
  return a.length === b.length && a.length > 0 && crypto.timingSafeEqual(a, b);
}
function escapeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[char]);
}
async function hashPassword(password) {
  const safePassword = validatePassword(password);
  const salt = crypto.randomBytes(16);
  const derived = await scrypt(safePassword, salt, SCRYPT.keyLength, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64url')}$${Buffer.from(derived).toString('base64url')}`;
}
async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const n = Number(parts[1]), r = Number(parts[2]), p = Number(parts[3]);
  if (n !== SCRYPT.N || r !== SCRYPT.r || p !== SCRYPT.p) return false;
  let salt, expected;
  try { salt = Buffer.from(parts[4], 'base64url'); expected = Buffer.from(parts[5], 'base64url'); }
  catch { return false; }
  if (salt.length !== 16 || expected.length !== SCRYPT.keyLength) return false;
  let actual;
  try { actual = Buffer.from(await scrypt(String(password || ''), salt, SCRYPT.keyLength, SCRYPT)); }
  catch { return false; }
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function createAccountService({ poolProvider, mailer = null, publicBaseUrl = '', researchHashSecret = '', researchEncryptionSecret = '', researchEnabled = false } = {}) {
  const pool = () => typeof poolProvider === 'function' ? poolProvider() : poolProvider;
  const baseUrl = String(publicBaseUrl || '').trim().replace(/\/$/, '');
  const researchSecret = String(researchHashSecret || '').trim();
  const researchEncryption = String(researchEncryptionSecret || '').trim();
  const secretIsReady = value => Buffer.byteLength(value, 'utf8') >= 48 && !/(REPLACE_WITH|CHANGE_ME|YOUR_SECRET|local-development-only)/i.test(value);
  const researchSecretReady = () => secretIsReady(researchSecret) && secretIsReady(researchEncryption);
  const researchAvailable = () => researchEnabled === true && researchSecretReady();
  const researchHash = (kind, value) => crypto.createHmac('sha256', researchSecret).update(`${kind}:${value}`).digest('hex');
  const researchEncryptionKey = () => crypto.createHash('sha256').update(`aureva-domain-encryption:${researchEncryption}`).digest();
  function encryptResearchDomain(domain) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', researchEncryptionKey(), iv);
    const encrypted = Buffer.concat([cipher.update(String(domain), 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
  }
  function decryptResearchDomain(value) {
    const raw = Buffer.from(String(value || ''), 'base64url');
    if (raw.length < 29) return '';
    const decipher = crypto.createDecipheriv('aes-256-gcm', researchEncryptionKey(), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
  }
  const accountReady = () => {
    if (!pool()) throw accountError('AURÉVA accounts require the PostgreSQL service. Please try again later.', 503);
    return pool();
  };
  const ensureMail = () => {
    let validBase = false;
    try { const parsed = new URL(baseUrl); validBase = ['https:', 'http:'].includes(parsed.protocol) && !parsed.username && !parsed.password && !parsed.search && !parsed.hash; } catch {}
    if (!mailer || !validBase) throw accountError('Account email delivery is not configured yet. The service owner must configure the email service and public account URL.', 503);
  };

  async function pruneResearchData() {
    const db = accountReady();
    const rows = await db.query("DELETE FROM aureva_research_domain_daily WHERE local_date < CURRENT_DATE - INTERVAL '30 days'");
    const receipts = await db.query("DELETE FROM aureva_research_event_receipts WHERE received_at < NOW() - INTERVAL '35 days'");
    return { deletedContributions: rows.rowCount || 0, deletedReceipts: receipts.rowCount || 0 };
  }

  async function init() {
    const db = accountReady();
    await db.query(`
      CREATE TABLE IF NOT EXISTS aureva_accounts (
        account_id UUID PRIMARY KEY,
        email TEXT NOT NULL,
        email_normalized TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        display_name TEXT NOT NULL DEFAULT '',
        email_verified_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS aureva_account_sessions (
        session_id UUID PRIMARY KEY,
        account_id UUID NOT NULL REFERENCES aureva_accounts(account_id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        device_label TEXT NOT NULL DEFAULT 'AURÉVA device',
        user_agent TEXT NOT NULL DEFAULT '',
        ip_hash TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL,
        revoked_at TIMESTAMPTZ
      );
      CREATE INDEX IF NOT EXISTS aureva_account_sessions_account_idx ON aureva_account_sessions(account_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS aureva_account_sessions_expiry_idx ON aureva_account_sessions(expires_at) WHERE revoked_at IS NULL;
      CREATE TABLE IF NOT EXISTS aureva_account_tokens (
        token_id UUID PRIMARY KEY,
        account_id UUID NOT NULL REFERENCES aureva_accounts(account_id) ON DELETE CASCADE,
        purpose TEXT NOT NULL CHECK (purpose IN ('verify_email','reset_password')),
        token_hash TEXT NOT NULL UNIQUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL,
        consumed_at TIMESTAMPTZ
      );
      CREATE INDEX IF NOT EXISTS aureva_account_tokens_account_idx ON aureva_account_tokens(account_id, purpose, created_at DESC);
      CREATE TABLE IF NOT EXISTS aureva_account_devices (
        install_id TEXT PRIMARY KEY REFERENCES aureva_installations(install_id) ON DELETE CASCADE,
        account_id UUID NOT NULL REFERENCES aureva_accounts(account_id) ON DELETE CASCADE,
        device_label TEXT NOT NULL DEFAULT 'AURÉVA device',
        linked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS aureva_account_devices_account_idx ON aureva_account_devices(account_id, linked_at DESC);
      CREATE TABLE IF NOT EXISTS aureva_deleted_account_installations (
        install_id TEXT PRIMARY KEY,
        deleted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS aureva_account_rate_limits (
        bucket_hash TEXT PRIMARY KEY,
        window_started_at TIMESTAMPTZ NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS aureva_account_rate_limits_window_idx ON aureva_account_rate_limits(window_started_at);
      CREATE TABLE IF NOT EXISTS aureva_account_progress (
        account_id UUID PRIMARY KEY REFERENCES aureva_accounts(account_id) ON DELETE CASCADE,
        progress_format TEXT NOT NULL,
        progress_data JSONB NOT NULL,
        revision BIGINT NOT NULL DEFAULT 1,
        updated_by_install TEXT,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS aureva_account_progress_updated_idx ON aureva_account_progress(updated_at DESC);
      CREATE TABLE IF NOT EXISTS aureva_account_progress_devices (
        account_id UUID NOT NULL REFERENCES aureva_accounts(account_id) ON DELETE CASCADE,
        install_id TEXT NOT NULL,
        progress_data JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY(account_id, install_id)
      );
      CREATE INDEX IF NOT EXISTS aureva_account_progress_devices_updated_idx ON aureva_account_progress_devices(account_id, updated_at DESC);
      CREATE TABLE IF NOT EXISTS aureva_account_research_preferences (
        account_id UUID PRIMARY KEY REFERENCES aureva_accounts(account_id) ON DELETE CASCADE,
        enabled BOOLEAN NOT NULL DEFAULT FALSE,
        policy_version INTEGER NOT NULL DEFAULT 1,
        adult_attested BOOLEAN NOT NULL DEFAULT FALSE,
        age_band TEXT,
        accepted_at TIMESTAMPTZ,
        withdrawn_at TIMESTAMPTZ,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      ALTER TABLE aureva_account_research_preferences ADD COLUMN IF NOT EXISTS adult_attested BOOLEAN NOT NULL DEFAULT FALSE;
      ALTER TABLE aureva_account_research_preferences ADD COLUMN IF NOT EXISTS age_band TEXT;
      CREATE TABLE IF NOT EXISTS aureva_research_domain_daily (
        contributor_key TEXT NOT NULL,
        device_key TEXT NOT NULL,
        local_date DATE NOT NULL,
        domain_hash TEXT NOT NULL,
        domain_ciphertext TEXT NOT NULL,
        category TEXT NOT NULL CHECK (category IN ('productive','distracting','unclassified')),
        purpose TEXT NOT NULL DEFAULT 'general' CHECK (purpose IN ('education','reference','work_creation','social_community','entertainment','search','news_information','shopping','general')),
        age_band TEXT NOT NULL CHECK (age_band IN ('18-24','25-34','35-44','45-54','55+')),
        seconds INTEGER NOT NULL DEFAULT 0 CHECK (seconds BETWEEN 0 AND 86400),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY(contributor_key, device_key, local_date, domain_hash, category, purpose)
      );
      ALTER TABLE aureva_research_domain_daily ADD COLUMN IF NOT EXISTS purpose TEXT NOT NULL DEFAULT 'general';
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conrelid = 'aureva_research_domain_daily'::regclass
            AND contype = 'p'
            AND pg_get_constraintdef(oid) ILIKE '%purpose%'
        ) THEN
          ALTER TABLE aureva_research_domain_daily DROP CONSTRAINT IF EXISTS aureva_research_domain_daily_pkey;
          ALTER TABLE aureva_research_domain_daily
            ADD CONSTRAINT aureva_research_domain_daily_pkey
            PRIMARY KEY(contributor_key,device_key,local_date,domain_hash,category,purpose);
        END IF;
      END $$;
      CREATE INDEX IF NOT EXISTS aureva_research_domain_report_idx ON aureva_research_domain_daily(local_date DESC, domain_hash, category, purpose, age_band);
      CREATE INDEX IF NOT EXISTS aureva_research_domain_contributor_idx ON aureva_research_domain_daily(contributor_key, local_date DESC);
      CREATE TABLE IF NOT EXISTS aureva_research_event_receipts (
        event_id UUID PRIMARY KEY,
        contributor_key TEXT NOT NULL,
        received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS aureva_research_receipts_retention_idx ON aureva_research_event_receipts(received_at);
    `);
    // Enforce retention at service startup as well as during uploads/report requests.
    await pruneResearchData();
    return true;
  }

  let rateLimitCalls = 0;
  async function rateLimit(db, scope, identifier, maximum, windowMs) {
    rateLimitCalls += 1;
    if (rateLimitCalls % 500 === 0) {
      await Promise.all([
        db.query("DELETE FROM aureva_account_rate_limits WHERE window_started_at < NOW() - INTERVAL '2 days'"),
        db.query("DELETE FROM aureva_account_tokens WHERE expires_at < NOW() - INTERVAL '7 days' OR consumed_at < NOW() - INTERVAL '7 days'"),
        db.query("DELETE FROM aureva_account_sessions WHERE expires_at < NOW() - INTERVAL '30 days' OR revoked_at < NOW() - INTERVAL '90 days'")
      ]);
    }
    const bucketHash = hashToken(`${scope}:${identifier}`).slice(0, 64);
    const result = await db.query(`
      INSERT INTO aureva_account_rate_limits(bucket_hash, window_started_at, attempts)
      VALUES($1, NOW(), 1)
      ON CONFLICT(bucket_hash) DO UPDATE SET
        attempts = CASE WHEN aureva_account_rate_limits.window_started_at < NOW() - ($2 * INTERVAL '1 millisecond') THEN 1 ELSE aureva_account_rate_limits.attempts + 1 END,
        window_started_at = CASE WHEN aureva_account_rate_limits.window_started_at < NOW() - ($2 * INTERVAL '1 millisecond') THEN NOW() ELSE aureva_account_rate_limits.window_started_at END
      RETURNING attempts
    `, [bucketHash, windowMs]);
    if (Number(result.rows[0]?.attempts || 0) > maximum) throw accountError('Too many attempts. Please wait a little and try again.', 429);
  }

  async function createActionToken(db, accountId, purpose, lifetimeMs) {
    const rawToken = randomToken(32);
    await db.query('UPDATE aureva_account_tokens SET consumed_at=COALESCE(consumed_at,NOW()) WHERE account_id=$1 AND purpose=$2 AND consumed_at IS NULL', [accountId, purpose]);
    await db.query(`INSERT INTO aureva_account_tokens(token_id, account_id, purpose, token_hash, expires_at) VALUES($1,$2,$3,$4,$5)`, [crypto.randomUUID(), accountId, purpose, hashToken(rawToken), new Date(Date.now() + lifetimeMs).toISOString()]);
    return rawToken;
  }

  async function sendVerification(account, token) {
    ensureMail();
    const url = `${baseUrl}/account/verify?token=${encodeURIComponent(token)}`;
    const name = escapeHtml(account.display_name || 'there');
    await mailer.sendMail({
      to: account.email,
      subject: 'Verify your AURÉVA account',
      text: `Hello ${account.display_name || 'there'},\n\nVerify your AURÉVA email address using this link (valid for 24 hours):\n${url}\n\nIf you did not request this, you can ignore this email.`,
      html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:24px auto;padding:28px;border:1px solid #e4d8f2;border-radius:20px;color:#292447;background:#fffdfb"><p style="letter-spacing:.14em;color:#8a70c7;font-weight:700">AURÉVA ✦</p><h1 style="font-size:25px">A little confirmation, ${name}.</h1><p>Verify your email address to finish creating your AURÉVA account.</p><p><a href="${url}" style="display:inline-block;padding:13px 22px;border-radius:12px;background:#8065c2;color:#fff;text-decoration:none;font-weight:700">Verify my email</a></p><p style="font-size:13px;color:#706a80">This link expires in 24 hours. If you did not request this, ignore this message.</p></div>`
    });
  }

  async function sendPasswordReset(account, token) {
    ensureMail();
    const url = `${baseUrl}/account/reset?token=${encodeURIComponent(token)}`;
    await mailer.sendMail({
      to: account.email,
      subject: 'Reset your AURÉVA password',
      text: `Use this link to reset your AURÉVA password (valid for 60 minutes):\n${url}\n\nIf you did not request this, ignore this email.`,
      html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:24px auto;padding:28px;border:1px solid #e4d8f2;border-radius:20px;color:#292447;background:#fffdfb"><p style="letter-spacing:.14em;color:#8a70c7;font-weight:700">AURÉVA ✦</p><h1 style="font-size:25px">Choose a new password.</h1><p>Use the secure link below to reset your AURÉVA password.</p><p><a href="${url}" style="display:inline-block;padding:13px 22px;border-radius:12px;background:#8065c2;color:#fff;text-decoration:none;font-weight:700">Reset password</a></p><p style="font-size:13px;color:#706a80">This link expires in 60 minutes. If you did not request this, ignore this message.</p></div>`
    });
  }

  async function issueSession(db, account, metadata = {}) {
    const sessionToken = randomToken(32);
    const sessionId = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
    const agent = String(metadata.userAgent || '').slice(0, 350);
    const label = String(metadata.deviceLabel || '').trim().slice(0, 80) || 'AURÉVA device';
    await db.query(`INSERT INTO aureva_account_sessions(session_id, account_id, token_hash, device_label, user_agent, ip_hash, expires_at) VALUES($1,$2,$3,$4,$5,$6,$7)`, [sessionId, account.account_id, hashToken(sessionToken), label, agent, hashToken(String(metadata.ip || '')).slice(0, 64), expiresAt]);
    return { sessionToken, expiresAt, account: publicAccount(account) };
  }
  function publicAccount(row) {
    return { id: row.account_id, email: row.email, displayName: row.display_name || '', emailVerified: Boolean(row.email_verified_at), createdAt: row.created_at };
  }

  async function register({ email: rawEmail, password: rawPassword, displayName = '' } = {}, metadata = {}) {
    ensureMail();
    const db = accountReady();
    const email = normalizeEmail(rawEmail);
    const password = validatePassword(rawPassword);
    const name = String(displayName || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 48);
    if (!name) throw accountError('Add a display name for your AURÉVA account.');
    await rateLimit(db, 'register', `${metadata.ip || 'unknown'}:${email}`, 5, 60 * 60 * 1000);
    const existing = await db.query('SELECT account_id,email,display_name,email_verified_at FROM aureva_accounts WHERE email_normalized=$1 LIMIT 1', [email]);
    let account = existing.rows[0];
    if (account?.email_verified_at) {
      // Avoid account enumeration: the response is identical to a pending registration.
      return { accepted: true, message: 'If this address can be registered, a verification email will arrive shortly.' };
    }
    if (!account) {
      const passwordHash = await hashPassword(password);
      const result = await db.query(`INSERT INTO aureva_accounts(account_id,email,email_normalized,password_hash,display_name) VALUES($1,$2,$2,$3,$4) RETURNING account_id,email,display_name,email_verified_at,created_at`, [crypto.randomUUID(), email, passwordHash, name]);
      account = result.rows[0];
    } else {
      // A pending, unverified registration can safely request a fresh confirmation.
      const passwordHash = await hashPassword(password);
      const result = await db.query(`UPDATE aureva_accounts SET password_hash=$2,display_name=$3,updated_at=NOW() WHERE account_id=$1 RETURNING account_id,email,display_name,email_verified_at,created_at`, [account.account_id, passwordHash, name]);
      account = result.rows[0];
    }
    const token = await createActionToken(db, account.account_id, 'verify_email', VERIFY_HOURS * 3600000);
    await sendVerification(account, token);
    return { accepted: true, message: 'Check your email for a verification link. It expires in 24 hours.' };
  }

  async function verifyEmail(token, metadata = {}) {
    const db = accountReady();
    await rateLimit(db, 'verify-email', metadata.ip || 'unknown', 30, 15 * 60 * 1000);
    const clean = String(token || '').trim();
    if (!/^[A-Za-z0-9_-]{32,100}$/.test(clean)) throw accountError('This verification link is invalid or has expired.', 400);
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const found = await client.query(`SELECT token_id,account_id FROM aureva_account_tokens WHERE token_hash=$1 AND purpose='verify_email' AND consumed_at IS NULL AND expires_at>NOW() FOR UPDATE`, [hashToken(clean)]);
      if (!found.rows[0]) throw accountError('This verification link is invalid or has expired.', 400);
      await client.query('UPDATE aureva_account_tokens SET consumed_at=NOW() WHERE token_id=$1', [found.rows[0].token_id]);
      const updated = await client.query('UPDATE aureva_accounts SET email_verified_at=COALESCE(email_verified_at,NOW()),updated_at=NOW() WHERE account_id=$1 RETURNING account_id,email,display_name,email_verified_at,created_at', [found.rows[0].account_id]);
      await client.query('COMMIT');
      return { verified: true, account: publicAccount(updated.rows[0]) };
    } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
    finally { client.release(); }
  }

  async function resendVerification({ email: rawEmail } = {}, metadata = {}) {
    ensureMail();
    const db = accountReady();
    const email = normalizeEmail(rawEmail);
    await rateLimit(db, 'resend-verification', `${metadata.ip || 'unknown'}:${email}`, 3, 60 * 60 * 1000);
    const result = await db.query('SELECT account_id,email,display_name,email_verified_at FROM aureva_accounts WHERE email_normalized=$1 LIMIT 1', [email]);
    if (result.rows[0] && !result.rows[0].email_verified_at) {
      const token = await createActionToken(db, result.rows[0].account_id, 'verify_email', VERIFY_HOURS * 3600000);
      await sendVerification(result.rows[0], token);
    }
    return { accepted: true, message: 'If the account needs verification, a fresh link will arrive shortly.' };
  }

  async function login({ email: rawEmail, password } = {}, metadata = {}) {
    const db = accountReady();
    const email = normalizeEmail(rawEmail);
    const secret = String(password || '');
    await rateLimit(db, 'login', `${metadata.ip || 'unknown'}:${email}`, 8, 15 * 60 * 1000);
    const result = await db.query('SELECT account_id,email,display_name,password_hash,email_verified_at,created_at FROM aureva_accounts WHERE email_normalized=$1 LIMIT 1', [email]);
    const account = result.rows[0];
    const valid = await verifyPassword(secret, account?.password_hash || '');
    if (!account || !valid) throw accountError('The email or password is incorrect.', 401);
    if (!account.email_verified_at) throw accountError('Please verify your email address before signing in. You can request a new verification link.', 403);
    return issueSession(db, account, metadata);
  }

  async function authenticate(sessionToken) {
    const token = String(sessionToken || '').trim();
    if (!/^[A-Za-z0-9_-]{32,100}$/.test(token)) return null;
    const db = accountReady();
    const result = await db.query(`
      SELECT s.session_id,s.account_id,s.last_seen_at,a.email,a.display_name,a.email_verified_at,a.created_at
      FROM aureva_account_sessions s JOIN aureva_accounts a ON a.account_id=s.account_id
      WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>NOW() LIMIT 1
    `, [hashToken(token)]);
    const row = result.rows[0];
    if (!row) return null;
    const lastSeen = Date.parse(row.last_seen_at || '');
    if (!Number.isFinite(lastSeen) || Date.now() - lastSeen > 5 * 60 * 1000) {
      await db.query('UPDATE aureva_account_sessions SET last_seen_at=NOW() WHERE session_id=$1 AND revoked_at IS NULL', [row.session_id]);
    }
    return { sessionId: row.session_id, account: publicAccount(row) };
  }

  async function logout(session) {
    if (!session?.sessionId) return { loggedOut: true };
    await accountReady().query('UPDATE aureva_account_sessions SET revoked_at=COALESCE(revoked_at,NOW()) WHERE session_id=$1', [session.sessionId]);
    return { loggedOut: true };
  }

  async function listSessions(accountId, currentSessionId) {
    const result = await accountReady().query(`SELECT session_id AS id,device_label AS "deviceLabel",user_agent AS "userAgent",created_at AS "createdAt",last_seen_at AS "lastSeenAt",expires_at AS "expiresAt",(session_id=$2) AS current FROM aureva_account_sessions WHERE account_id=$1 AND revoked_at IS NULL AND expires_at>NOW() ORDER BY last_seen_at DESC`, [accountId, currentSessionId]);
    return result.rows;
  }
  async function revokeSession(accountId, sessionId) {
    const result = await accountReady().query('UPDATE aureva_account_sessions SET revoked_at=NOW() WHERE account_id=$1 AND session_id=$2 AND revoked_at IS NULL', [accountId, sessionId]);
    if (!result.rowCount) throw accountError('That session was not found.', 404);
    return { revoked: true };
  }

  async function forgotPassword({ email: rawEmail } = {}, metadata = {}) {
    ensureMail();
    const db = accountReady();
    const email = normalizeEmail(rawEmail);
    await rateLimit(db, 'forgot-password', `${metadata.ip || 'unknown'}:${email}`, 3, 60 * 60 * 1000);
    const result = await db.query('SELECT account_id,email,display_name,email_verified_at FROM aureva_accounts WHERE email_normalized=$1 LIMIT 1', [email]);
    if (result.rows[0]?.email_verified_at) {
      const token = await createActionToken(db, result.rows[0].account_id, 'reset_password', RESET_MINUTES * 60000);
      await sendPasswordReset(result.rows[0], token);
    }
    return { accepted: true, message: 'If a verified account uses that address, a password-reset link will arrive shortly.' };
  }

  async function resetPassword({ token, password } = {}, metadata = {}) {
    const db = accountReady();
    await rateLimit(db, 'reset-password', metadata.ip || 'unknown', 12, 15 * 60 * 1000);
    const clean = String(token || '').trim();
    if (!/^[A-Za-z0-9_-]{32,100}$/.test(clean)) throw accountError('This password-reset link is invalid or has expired.', 400);
    const passwordHash = await hashPassword(password);
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const found = await client.query(`SELECT token_id,account_id FROM aureva_account_tokens WHERE token_hash=$1 AND purpose='reset_password' AND consumed_at IS NULL AND expires_at>NOW() FOR UPDATE`, [hashToken(clean)]);
      if (!found.rows[0]) throw accountError('This password-reset link is invalid or has expired.', 400);
      await client.query('UPDATE aureva_account_tokens SET consumed_at=NOW() WHERE token_id=$1', [found.rows[0].token_id]);
      await client.query('UPDATE aureva_accounts SET password_hash=$2,updated_at=NOW() WHERE account_id=$1', [found.rows[0].account_id, passwordHash]);
      await client.query('UPDATE aureva_account_sessions SET revoked_at=NOW() WHERE account_id=$1 AND revoked_at IS NULL', [found.rows[0].account_id]);
      await client.query('UPDATE aureva_account_tokens SET consumed_at=COALESCE(consumed_at,NOW()) WHERE account_id=$1 AND purpose IN (\'verify_email\',\'reset_password\') AND consumed_at IS NULL', [found.rows[0].account_id]);
      await client.query('COMMIT');
      return { reset: true, message: 'Your password has been updated. Sign in again on your devices.' };
    } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
    finally { client.release(); }
  }

  async function linkDevice(accountId, { installId, installToken, deviceLabel = '' } = {}) {
    const id = String(installId || '').trim();
    const token = String(installToken || '').trim();
    if (!/^[0-9a-f-]{36}$/i.test(id) || token.length < 36 || token.length > 256) throw accountError('The current device could not be verified.', 400);
    const db = accountReady();
    const suppliedHash = hashToken(token);
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const found = await client.query('SELECT token_hash FROM aureva_installations WHERE install_id=$1 FOR UPDATE', [id]);
      if (found.rows[0] && !safeEqualHex(found.rows[0].token_hash, suppliedHash)) throw accountError('This device identity is already registered with different credentials.', 403);
      if (!found.rows[0]) {
        const now = new Date().toISOString();
        await client.query(`INSERT INTO aureva_installations(install_id,token_hash,created_at,updated_at,consent_active) VALUES($1,$2,$3,$3,FALSE)`, [id, suppliedHash, now]);
      }
      const existing = await client.query('SELECT account_id FROM aureva_account_devices WHERE install_id=$1 FOR UPDATE', [id]);
      if (existing.rows[0] && existing.rows[0].account_id !== accountId) throw accountError('This device is linked to another AURÉVA account. Unlink it there before moving it.', 409);
      const label = String(deviceLabel || 'AURÉVA device').trim().slice(0, 80) || 'AURÉVA device';
      await client.query(`INSERT INTO aureva_account_devices(install_id,account_id,device_label) VALUES($1,$2,$3) ON CONFLICT(install_id) DO UPDATE SET device_label=EXCLUDED.device_label,last_seen_at=NOW() WHERE aureva_account_devices.account_id=EXCLUDED.account_id`, [id, accountId, label]);
      await client.query('COMMIT');
      return { linked: true, installId: id, deviceLabel: label };
    } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
    finally { client.release(); }
  }

  async function listDevices(accountId) {
    const result = await accountReady().query(`
      SELECT d.install_id AS "installId",d.device_label AS "deviceLabel",d.linked_at AS "linkedAt",d.last_seen_at AS "lastSeenAt",
             i.created_at AS "installationCreatedAt",i.updated_at AS "installationUpdatedAt",i.consent_active AS "consentActive",
             u.received_at AS "lastSyncAt",COALESCE(s.snapshot_count,0)::int AS "snapshotCount"
      FROM aureva_account_devices d LEFT JOIN aureva_installations i ON i.install_id=d.install_id
      LEFT JOIN aureva_user_data u ON u.install_id=d.install_id
      LEFT JOIN (SELECT install_id,COUNT(*) AS snapshot_count FROM aureva_user_snapshots GROUP BY install_id) s ON s.install_id=d.install_id
      WHERE d.account_id=$1 ORDER BY d.last_seen_at DESC
    `, [accountId]);
    return result.rows;
  }
  async function unlinkDevice(accountId, installId) {
    const db = accountReady();
    const id = String(installId || '').trim();
    const deviceKey = researchSecretReady() ? researchHash('device', id) : null;
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const linked = await client.query('SELECT install_id FROM aureva_account_devices WHERE account_id=$1 AND install_id=$2 FOR UPDATE', [accountId, id]);
      if (!linked.rowCount) throw accountError('That device is not linked to this account.', 404);
      if (deviceKey) await client.query('DELETE FROM aureva_research_domain_daily WHERE contributor_key=$1 AND device_key=$2', [researchHash('account', accountId), deviceKey]);
      await client.query('DELETE FROM aureva_account_devices WHERE account_id=$1 AND install_id=$2', [accountId, id]);
      await client.query('COMMIT');
      return { unlinked: true, researchContributionDeleted: Boolean(deviceKey) };
    } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
    finally { client.release(); }
  }

  async function exportAccount(accountId, store) {
    const db = accountReady();
    const accountResult = await db.query('SELECT account_id,email,display_name,email_verified_at,created_at,updated_at FROM aureva_accounts WHERE account_id=$1', [accountId]);
    if (!accountResult.rows[0]) throw accountError('Account not found.', 404);
    const devices = await listDevices(accountId);
    const accountProgress = await getAccountProgress(accountId);
    const researchPreference = await getResearchPreference(accountId);
    const researchDomainUsage = researchSecretReady() ? (await db.query(`
      SELECT local_date AS date,domain_ciphertext AS "domainCiphertext",category,purpose,seconds,age_band AS "ageBand"
      FROM aureva_research_domain_daily WHERE contributor_key=$1
      ORDER BY local_date DESC,seconds DESC LIMIT 5000
    `, [researchHash('account', accountId)])).rows.map(row => ({ date:row.date, domain:decryptResearchDomain(row.domainCiphertext), category:row.category, purpose:row.purpose, seconds:row.seconds, ageBand:row.ageBand })) : [];
    const installations = [];
    for (const device of devices) {
      const latest = await store.getLatest(device.installId);
      const refs = await store.listSnapshots(device.installId, 52);
      const snapshots = [];
      for (const ref of refs) {
        const snapshot = await store.getSnapshot(device.installId, ref.id);
        if (snapshot) snapshots.push(snapshot);
      }
      installations.push({ device, latest: latest || null, snapshots });
    }
    return {
      format: 'aureva-account-export-v1',
      exportedAt: new Date().toISOString(),
      account: { id: accountResult.rows[0].account_id, email: accountResult.rows[0].email, displayName: accountResult.rows[0].display_name, emailVerifiedAt: accountResult.rows[0].email_verified_at, createdAt: accountResult.rows[0].created_at, updatedAt: accountResult.rows[0].updated_at },
      accountProgress: accountProgress.progress ? { revision: accountProgress.revision, updatedAt: accountProgress.updatedAt, progress: accountProgress.progress } : null,
      researchPreference,
      researchDomainUsage,
      devices: installations,
      privacyNote: 'This export contains account details, server-side progress summaries/recovery snapshots, and any retained domain/day/category research contributions from this account. Research contributions are retained for up to 30 days. Local-only settings, private notes, AI history, page content and credentials are not uploaded and are not included.'
    };
  }

  async function deleteAccount(accountId, password) {
    const db = accountReady();
    const account = await db.query('SELECT password_hash FROM aureva_accounts WHERE account_id=$1 LIMIT 1', [accountId]);
    if (!account.rows[0] || !await verifyPassword(String(password || ''), account.rows[0].password_hash)) throw accountError('Your password was not accepted. The account was not deleted.', 403);
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const devices = await client.query('SELECT install_id FROM aureva_account_devices WHERE account_id=$1 FOR UPDATE', [accountId]);
      if (researchSecretReady()) {
        const contributorKey = researchHash('account', accountId);
        await client.query('DELETE FROM aureva_research_domain_daily WHERE contributor_key=$1', [contributorKey]);
        await client.query('DELETE FROM aureva_research_event_receipts WHERE contributor_key=$1', [contributorKey]);
      }
      for (const device of devices.rows) {
        await client.query('INSERT INTO aureva_deleted_account_installations(install_id,deleted_at) VALUES($1,NOW()) ON CONFLICT(install_id) DO UPDATE SET deleted_at=EXCLUDED.deleted_at', [device.install_id]);
        await client.query('DELETE FROM aureva_installations WHERE install_id=$1', [device.install_id]);
      }
      await client.query('DELETE FROM aureva_accounts WHERE account_id=$1', [accountId]);
      await client.query('COMMIT');
      return { deleted: true, deletedLinkedInstallations: devices.rows.length, localExtensionDataRetained: true };
    } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
    finally { client.release(); }
  }

  async function getAccountProgress(accountId) {
    const result = await accountReady().query(`SELECT progress_format AS format,progress_data AS progress,revision,updated_at AS "updatedAt",updated_by_install AS "updatedByInstall" FROM aureva_account_progress WHERE account_id=$1 LIMIT 1`, [accountId]);
    return result.rows[0] || { progress: null, revision: 0, updatedAt: null, updatedByInstall: null };
  }

  async function saveAccountProgress(accountId, { installId, consentAt, consentVersion, progress } = {}) {
    const id = String(installId || '').trim();
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw accountError('Link this browser to your AURÉVA account first.', 400);
    if (typeof consentAt !== 'string' || !Number.isFinite(Date.parse(consentAt)) || Number(consentVersion) !== 5) throw accountError('Current AURÉVA progress-sharing permission is required.', 403);
    const clean = ProgressSummary.sanitizeProgressSummary(progress);
    const db = accountReady();
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`aureva-account-progress:${accountId}`]);
      const link = await client.query(`SELECT i.consent_active,i.consent_at,i.consent_version FROM aureva_account_devices d JOIN aureva_installations i ON i.install_id=d.install_id WHERE d.account_id=$1 AND d.install_id=$2 FOR UPDATE OF i`, [accountId, id]);
      const installed = link.rows[0];
      const matchingConsent = installed && installed.consent_active === true && Number(installed.consent_version) === Number(consentVersion)
        && installed.consent_at && new Date(installed.consent_at).getTime() === new Date(consentAt).getTime();
      if (!matchingConsent) throw accountError('Enable current progress sharing on this linked device before account synchronisation.', 403);

      // Keep one bounded contribution per linked installation. This avoids adding the same
      // device's daily totals again every time its 30-minute sync runs.
      await client.query(`
        INSERT INTO aureva_account_progress_devices(account_id,install_id,progress_data,updated_at)
        VALUES($1,$2,$3::jsonb,NOW())
        ON CONFLICT(account_id,install_id) DO UPDATE SET progress_data=EXCLUDED.progress_data,updated_at=NOW()
      `, [accountId, id, JSON.stringify(clean)]);

      const contributions = await client.query('SELECT progress_data FROM aureva_account_progress_devices WHERE account_id=$1 ORDER BY install_id', [accountId]);
      let merged = null;
      for (const row of contributions.rows) {
        merged = merged ? mergeProgressSummaries(merged, row.progress_data, { sumDaily: true }) : ProgressSummary.sanitizeProgressSummary(row.progress_data);
      }
      if (!merged) merged = clean;

      const current = await client.query('SELECT progress_data,revision FROM aureva_account_progress WHERE account_id=$1 FOR UPDATE', [accountId]);
      const currentRow = current.rows[0];
      const sameProgress = currentRow?.progress_data
        && canonicalJson(currentRow.progress_data.storage || {}) === canonicalJson(merged.storage || {});
      if (sameProgress) {
        await client.query('UPDATE aureva_account_devices SET last_seen_at=NOW() WHERE account_id=$1 AND install_id=$2', [accountId, id]);
        await client.query('COMMIT');
        return { format: ProgressSummary.FORMAT, progress: currentRow.progress_data, revision: Number(currentRow.revision || 0), updatedAt: null, updatedByInstall: id, unchanged: true };
      }
      const revision = Number(currentRow?.revision || 0) + 1;
      const result = await client.query(`
        INSERT INTO aureva_account_progress(account_id,progress_format,progress_data,revision,updated_by_install,updated_at)
        VALUES($1,$2,$3::jsonb,$4,$5,NOW())
        ON CONFLICT(account_id) DO UPDATE SET progress_format=EXCLUDED.progress_format,progress_data=EXCLUDED.progress_data,
          revision=EXCLUDED.revision,updated_by_install=EXCLUDED.updated_by_install,updated_at=NOW()
        RETURNING progress_format AS format,progress_data AS progress,revision,updated_at AS "updatedAt",updated_by_install AS "updatedByInstall"
      `, [accountId, ProgressSummary.FORMAT, JSON.stringify(merged), revision, id]);
      await client.query('UPDATE aureva_account_devices SET last_seen_at=NOW() WHERE account_id=$1 AND install_id=$2', [accountId, id]);
      await client.query('COMMIT');
      return result.rows[0];
    } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
    finally { client.release(); }
  }

  async function getResearchPreference(accountId) {
    const result = await accountReady().query(`SELECT enabled,policy_version AS "policyVersion",adult_attested AS "adultAttested",age_band AS "ageBand",accepted_at AS "acceptedAt",withdrawn_at AS "withdrawnAt" FROM aureva_account_research_preferences WHERE account_id=$1 LIMIT 1`, [accountId]);
    return { ...(result.rows[0] || { enabled: false, policyVersion: 0, adultAttested: false, ageBand: null, acceptedAt: null, withdrawnAt: null }), available: researchAvailable(), minimumGroupSize: 10, retentionDays: 30 };
  }

  async function setResearchPreference(accountId, { enabled, policyVersion = 2, adultAttested = false, ageBand = null } = {}) {
    if (typeof enabled !== 'boolean' || Number(policyVersion) !== 2) throw accountError('The research preference is invalid. Refresh AURÉVA and review the current notice.', 400);
    const db = accountReady();
    if (enabled) {
      if (!researchAvailable()) throw accountError('AURÉVA Intelligence Research is not enabled or fully configured on this server yet.', 503);
      if (adultAttested !== true || !ResearchPolicy.AGE_BANDS.includes(String(ageBand || ''))) throw accountError('AURÉVA Intelligence Research is currently available only to adults who confirm their age band.', 403);
      const account = await db.query('SELECT email_verified_at FROM aureva_accounts WHERE account_id=$1 LIMIT 1', [accountId]);
      if (!account.rows[0]?.email_verified_at) throw accountError('Verify your email address before joining AURÉVA Intelligence Research.', 403);
    }
    const now = new Date().toISOString();
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(`
        INSERT INTO aureva_account_research_preferences(account_id,enabled,policy_version,adult_attested,age_band,accepted_at,withdrawn_at,updated_at)
        VALUES($1,$2,$3,$4,$5,$6,$7,NOW())
        ON CONFLICT(account_id) DO UPDATE SET enabled=EXCLUDED.enabled,policy_version=EXCLUDED.policy_version,
          adult_attested=EXCLUDED.adult_attested,age_band=CASE WHEN EXCLUDED.enabled THEN EXCLUDED.age_band ELSE aureva_account_research_preferences.age_band END,
          accepted_at=CASE WHEN EXCLUDED.enabled THEN NOW() ELSE aureva_account_research_preferences.accepted_at END,
          withdrawn_at=CASE WHEN EXCLUDED.enabled THEN NULL ELSE NOW() END,updated_at=NOW()
        RETURNING enabled,policy_version AS "policyVersion",adult_attested AS "adultAttested",age_band AS "ageBand",accepted_at AS "acceptedAt",withdrawn_at AS "withdrawnAt"
      `, [accountId, enabled, policyVersion, enabled ? true : false, enabled ? ageBand : null, enabled ? now : null, enabled ? null : now]);
      if (!enabled && researchSecretReady()) {
        const key = researchHash('account', accountId);
        await client.query('DELETE FROM aureva_research_domain_daily WHERE contributor_key=$1', [key]);
        await client.query('DELETE FROM aureva_research_event_receipts WHERE contributor_key=$1', [key]);
      }
      await client.query('COMMIT');
      return { ...result.rows[0], available: researchAvailable(), minimumGroupSize: 10, retentionDays: 30 };
    } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
    finally { client.release(); }
  }

  async function submitResearchUsage(accountId, { installId, events } = {}) {
    if (!researchAvailable()) throw accountError('AURÉVA Intelligence Research is not enabled or fully configured on this server yet.', 503);
    const id = String(installId || '').trim();
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw accountError('AURÉVA could not verify this linked device.', 400);
    if (!Array.isArray(events) || events.length < 1 || events.length > 100) throw accountError('The research batch must contain between 1 and 100 samples.', 400);
    const db = accountReady();
    await rateLimit(db, 'research-usage', accountId, 120, 60 * 60 * 1000);
    const pref = await db.query(`SELECT enabled,policy_version,adult_attested,age_band FROM aureva_account_research_preferences WHERE account_id=$1 LIMIT 1`, [accountId]);
    const preference = pref.rows[0];
    if (!preference?.enabled || Number(preference.policy_version) !== 2 || preference.adult_attested !== true || !ResearchPolicy.AGE_BANDS.includes(preference.age_band)) throw accountError('A current AURÉVA Intelligence Research permission is required.', 403);
    const verified = await db.query('SELECT email_verified_at FROM aureva_accounts WHERE account_id=$1 LIMIT 1', [accountId]);
    if (!verified.rows[0]?.email_verified_at) throw accountError('Verify your email address before contributing research data.', 403);
    const device = await db.query('SELECT 1 FROM aureva_account_devices WHERE account_id=$1 AND install_id=$2 LIMIT 1', [accountId, id]);
    if (!device.rowCount) throw accountError('Link this device to your AURÉVA account before contributing research data.', 403);
    const normalized = [];
    let excluded = 0;
    for (const event of events) {
      let clean;
      try { clean = ResearchPolicy.validateResearchEvent(event); }
      catch (error) { throw accountError(error.message || 'A research sample was invalid.', 400); }
      if (clean.excluded) { excluded += 1; continue; }
      normalized.push(clean);
    }
    const contributorKey = researchHash('account', accountId);
    const deviceKey = researchHash('device', id);
    const client = await db.connect();
    let accepted = 0;
    try {
      await client.query('BEGIN');
      // Re-check permission and ownership while holding row locks. A concurrent withdrawal,
      // device unlink or account deletion must serialize with this upload.
      const lockedPreference = await client.query('SELECT enabled,policy_version,adult_attested,age_band FROM aureva_account_research_preferences WHERE account_id=$1 FOR UPDATE', [accountId]);
      const locked = lockedPreference.rows[0];
      if (!locked?.enabled || Number(locked.policy_version) !== 2 || locked.adult_attested !== true || !ResearchPolicy.AGE_BANDS.includes(locked.age_band)) throw accountError('A current AURÉVA Intelligence Research permission is required.', 403);
      const lockedAccount = await client.query('SELECT email_verified_at FROM aureva_accounts WHERE account_id=$1 FOR SHARE', [accountId]);
      if (!lockedAccount.rows[0]?.email_verified_at) throw accountError('Verify your email address before contributing research data.', 403);
      const lockedDevice = await client.query('SELECT 1 FROM aureva_account_devices WHERE account_id=$1 AND install_id=$2 FOR SHARE', [accountId, id]);
      if (!lockedDevice.rowCount) throw accountError('Link this device to your AURÉVA account before contributing research data.', 403);
      for (const event of normalized) {
        const receipt = await client.query(`INSERT INTO aureva_research_event_receipts(event_id,contributor_key) VALUES($1,$2) ON CONFLICT(event_id) DO NOTHING RETURNING event_id`, [event.eventId, contributorKey]);
        if (!receipt.rowCount) continue;
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`research:${contributorKey}:${event.date}`]);
        const total = await client.query('SELECT COALESCE(SUM(seconds),0)::int AS seconds,COUNT(DISTINCT domain_hash)::int AS domains FROM aureva_research_domain_daily WHERE contributor_key=$1 AND local_date=$2', [contributorKey, event.date]);
        const existingDomain = await client.query('SELECT 1 FROM aureva_research_domain_daily WHERE contributor_key=$1 AND local_date=$2 AND domain_hash=$3 LIMIT 1', [contributorKey, event.date, researchHash('domain', event.domain)]);
        const dailyDomainLimitReached = !existingDomain.rowCount && Number(total.rows[0]?.domains || 0) >= 300;
        const remaining = Math.max(0, 86400 - Number(total.rows[0]?.seconds || 0));
        const seconds = dailyDomainLimitReached ? 0 : Math.min(remaining, event.seconds);
        if (seconds > 0) {
          await client.query(`
            INSERT INTO aureva_research_domain_daily(contributor_key,device_key,local_date,domain_hash,domain_ciphertext,category,purpose,age_band,seconds)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
            ON CONFLICT(contributor_key,device_key,local_date,domain_hash,category,purpose) DO UPDATE SET
              seconds=LEAST(86400,aureva_research_domain_daily.seconds+EXCLUDED.seconds),age_band=EXCLUDED.age_band,updated_at=NOW()
          `, [contributorKey, deviceKey, event.date, researchHash('domain', event.domain), encryptResearchDomain(event.domain), event.category, event.purpose, locked.age_band, seconds]);
          accepted += 1;
        }
      }
      await client.query("DELETE FROM aureva_research_domain_daily WHERE local_date < CURRENT_DATE - INTERVAL '30 days'");
      await client.query("DELETE FROM aureva_research_event_receipts WHERE received_at < NOW() - INTERVAL '35 days'");
      await client.query('COMMIT');
    } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
    finally { client.release(); }
    return { accepted, excluded, retentionDays: 30, minimumGroupSize: 10 };
  }

  async function getResearchDomainReport({ from = null, to = null, minimumGroupSize = 10, limit = 300 } = {}) {
    if (!researchAvailable()) throw accountError('AURÉVA Intelligence Research is not enabled or fully configured on this server yet.', 503);
    const db = accountReady();
    const safeLimit = Math.max(1, Math.min(500, Number(limit) || 300));
    const safeMinimum = Math.max(10, Math.min(100, Number(minimumGroupSize) || 10));
    await pruneResearchData();
    const today = new Date();
    const todayKey = today.toISOString().slice(0,10);
    const validDate = value => {
      const candidate = String(value || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(candidate)) return null;
      const parsed = new Date(`${candidate}T00:00:00.000Z`);
      return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,10) === candidate ? candidate : null;
    };
    let end = validDate(to) || todayKey;
    if (end > todayKey) end = todayKey;
    const earliest = new Date(Date.parse(`${end}T00:00:00.000Z`) - 29*86400000).toISOString().slice(0,10);
    let start = validDate(from) || earliest;
    if (start < earliest) start = earliest;
    if (start > end) { start = earliest; end = todayKey; }
    const result = await db.query(`
      SELECT domain_hash AS "domainHash",MAX(domain_ciphertext) AS "domainCiphertext",category,purpose,age_band AS "ageBand",
        COUNT(DISTINCT contributor_key)::int AS participants,
        SUM(per_user.seconds)::int AS "totalSeconds",
        ROUND(AVG(per_user.seconds))::int AS "averageSeconds",
        SUM(per_user.active_days)::int AS "participantDays"
      FROM (
        SELECT domain_hash,MAX(domain_ciphertext) AS domain_ciphertext,category,purpose,age_band,contributor_key,
          SUM(seconds)::int AS seconds,COUNT(DISTINCT local_date)::int AS active_days
        FROM aureva_research_domain_daily
        WHERE local_date BETWEEN $1::date AND $2::date
        GROUP BY domain_hash,category,purpose,age_band,contributor_key
      ) AS per_user
      GROUP BY domain_hash,category,purpose,age_band
      HAVING COUNT(DISTINCT contributor_key) >= $3
      ORDER BY SUM(per_user.seconds) DESC
      LIMIT $4
    `, [start, end, safeMinimum, safeLimit]);
    const rows = result.rows.map(row => {
      let domain = ''; try { domain = decryptResearchDomain(row.domainCiphertext); } catch {}
      return { domain, category:row.category, purpose:row.purpose, ageBand:row.ageBand, participants:row.participants, totalSeconds:row.totalSeconds, averageSeconds:row.averageSeconds, participantDays:row.participantDays };
    }).filter(row => row.domain);
    return { minimumGroupSize: safeMinimum, retentionDays: 30, from: start, to: end, rows };
  }

  async function getMe(accountId) {
    const result = await accountReady().query('SELECT account_id,email,display_name,email_verified_at,created_at FROM aureva_accounts WHERE account_id=$1 LIMIT 1', [accountId]);
    if (!result.rows[0]) throw accountError('Account not found.', 404);
    return publicAccount(result.rows[0]);
  }

  return {
    init, register, verifyEmail, resendVerification, login, authenticate, logout,
    listSessions, revokeSession, forgotPassword, resetPassword, linkDevice,
    listDevices, unlinkDevice, exportAccount, deleteAccount, getMe, getAccountProgress, saveAccountProgress, getResearchPreference, setResearchPreference, submitResearchUsage, getResearchDomainReport, pruneResearchData,
    hashPassword, verifyPassword, normalizeEmail, validatePassword, hashToken
  };
}

module.exports = { createAccountService, hashPassword, verifyPassword, normalizeEmail, validatePassword, hashToken, mergeProgressSummaries };
