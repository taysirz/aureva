'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function createStore({ dbPath, databaseUrl, publicMode, snapshotIntervalHours = 168, snapshotRetentionDays = 365, PoolClass = null }) {
  const db = { installations: {}, feedback: [] };
  let pool = null;
  let backend = 'json';
  const intervalMs = Math.max(1, Number(snapshotIntervalHours) || 168) * 60 * 60 * 1000;
  const retentionDays = Math.max(0, Number(snapshotRetentionDays) || 0);

  function writeJson() {
    const directory = path.dirname(dbPath);
    fs.mkdirSync(directory, { recursive: true });
    const temporaryPath = `${dbPath}.tmp`;
    const fd = fs.openSync(temporaryPath, 'w', 0o600);
    try {
      fs.writeFileSync(fd, JSON.stringify(db, null, 2));
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(temporaryPath, dbPath);
  }

  function canonicalJson(value) {
    if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
    if (value && typeof value === 'object') {
      return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
    }
    return JSON.stringify(value);
  }

  function datasetHash(value) {
    // Export timestamps change on every heartbeat; hash only the stable user-data content.
    const stable = value && typeof value === 'object' && value.storage && typeof value.storage === 'object'
      ? { format:value.format, includedStorageKeys:value.includedStorageKeys || [], storage:value.storage }
      : value || {};
    return crypto.createHash('sha256').update(canonicalJson(stable)).digest('hex');
  }

  function snapshotFromSubmission(submission, id = crypto.randomUUID()) {
    return {
      id,
      receivedAt: submission.receivedAt || new Date().toISOString(),
      consentAt: submission.consentAt || null,
      consentVersion: submission.consentVersion || null,
      format: submission.format || 'aureva-progress-summary-v1',
      includedStorageKeys: submission.includedStorageKeys || [],
      userData: submission.userData,
      revisionHash: datasetHash(submission.userData)
    };
  }

  async function persistJson(installId = null) {
    const ids = installId ? [installId] : Object.keys(db.installations);
    for (const id of ids) {
      const record = db.installations[id];
      if (!record) continue;
      const latest = Array.isArray(record.submissions) && record.submissions.length
        ? record.submissions[record.submissions.length - 1]
        : null;
      if (!latest?.userData) continue;
      record.snapshots = Array.isArray(record.snapshots) ? record.snapshots : [];
      if (latest.userData?.format === 'aureva-progress-summary-v1') {
        record.snapshots = record.snapshots.filter(item => item.format === 'aureva-progress-summary-v1');
      }
      const hash = datasetHash(latest.userData);
      const last = record.snapshots[record.snapshots.length - 1];
      const lastAt = Date.parse(last?.receivedAt || '') || 0;
      const receivedAt = Date.parse(latest.receivedAt || '') || Date.now();
      if ((!last || last.revisionHash !== hash) && (!lastAt || receivedAt - lastAt >= intervalMs)) {
        record.snapshots.push(snapshotFromSubmission(latest));
      }
      if (retentionDays > 0) {
        const cutoff = Date.now() - retentionDays * 86400000;
        record.snapshots = record.snapshots.filter(item => (Date.parse(item.receivedAt) || 0) >= cutoff);
      }
      record.snapshotCount = record.snapshots.length;
    }
    writeJson();
  }

  async function persistPostgres(installId, submission = null, { migration = false } = {}) {
    const record = db.installations[installId];
    if (!record) return;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // Serialize writes for the same installation even if two request handlers race.
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [installId]);
      if (submission) {
        // A dataset write updates activity metadata only. Never let a stale in-memory record
        // overwrite a newer consent revocation or reactivation from another request/instance.
        const currentInstall = await client.query('SELECT install_id, consent_active, consent_at, consent_version FROM aureva_installations WHERE install_id=$1 FOR UPDATE', [installId]);
        if (publicMode && !migration) {
          const consent = currentInstall.rows[0];
          const sameConsentTime = consent?.consent_at && submission.consentAt && new Date(consent.consent_at).getTime() === new Date(submission.consentAt).getTime();
          if (!consent || consent.consent_active !== true || Number(consent.consent_version) !== Number(submission.consentVersion) || !sameConsentTime) {
            throw new Error('Server consent is no longer active for this dataset. Reopen Setup and confirm consent before syncing again.');
          }
        }
        if (currentInstall.rows[0]) {
          await client.query('UPDATE aureva_installations SET updated_at=$2 WHERE install_id=$1', [installId, record.updatedAt || new Date().toISOString()]);
        } else {
          await client.query(`
            INSERT INTO aureva_installations
              (install_id, token_hash, created_at, updated_at, consent_active, consent_at, consent_version, consent_revoked_at)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
          `, [installId, record.tokenHash, record.createdAt || new Date().toISOString(), record.updatedAt || new Date().toISOString(), record.consentActive === true, record.consentAt || null, Number(record.consentVersion) || null, record.consentRevokedAt || null]);
        }
      } else {
        await client.query(`
          INSERT INTO aureva_installations
            (install_id, token_hash, created_at, updated_at, consent_active, consent_at, consent_version, consent_revoked_at)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
          ON CONFLICT (install_id) DO UPDATE SET
            token_hash=EXCLUDED.token_hash, updated_at=EXCLUDED.updated_at,
            consent_active=EXCLUDED.consent_active, consent_at=EXCLUDED.consent_at,
            consent_version=EXCLUDED.consent_version, consent_revoked_at=EXCLUDED.consent_revoked_at
        `, [installId, record.tokenHash, record.createdAt || new Date().toISOString(), record.updatedAt || new Date().toISOString(), record.consentActive === true, record.consentAt || null, Number(record.consentVersion) || null, record.consentRevokedAt || null]);
      }

      const latest = submission || (Array.isArray(record.submissions) && record.submissions.length
        ? record.submissions[record.submissions.length - 1]
        : null);
      if (latest?.userData) {
        if (latest.userData?.format === 'aureva-progress-summary-v1') {
          // The first minimal progress sync replaces older full-storage backups for this installation.
          await client.query('DELETE FROM aureva_user_snapshots WHERE install_id=$1 AND format<>$2', [installId, 'aureva-progress-summary-v1']);
        }
        const revisionHash = datasetHash(latest.userData);
        const fields = [
          installId,
          latest.receivedAt || new Date().toISOString(),
          latest.consentAt || record.consentAt || null,
          latest.consentVersion || record.consentVersion || null,
          latest.format || 'aureva-progress-summary-v1',
          JSON.stringify(latest.includedStorageKeys || []),
          JSON.stringify(latest.userData),
          revisionHash
        ];
        const current = await client.query('SELECT revision_hash FROM aureva_user_data WHERE install_id=$1', [installId]);
        if (current.rows[0]?.revision_hash === revisionHash) {
          // A periodic heartbeat with unchanged data updates only metadata, not the full JSONB blob.
          await client.query(
            'UPDATE aureva_user_data SET received_at=$2, consent_at=$3, consent_version=$4 WHERE install_id=$1',
            [installId, fields[1], fields[2], fields[3]]
          );
        } else {
          await client.query(`
            INSERT INTO aureva_user_data
              (install_id, received_at, consent_at, consent_version, format, included_storage_keys, user_data, revision_hash)
            VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8)
            ON CONFLICT (install_id) DO UPDATE SET
              received_at=EXCLUDED.received_at, consent_at=EXCLUDED.consent_at,
              consent_version=EXCLUDED.consent_version, format=EXCLUDED.format,
              included_storage_keys=EXCLUDED.included_storage_keys, user_data=EXCLUDED.user_data,
              revision_hash=EXCLUDED.revision_hash
          `, fields);
        }

        const last = await client.query(
          'SELECT received_at, revision_hash FROM aureva_user_snapshots WHERE install_id=$1 ORDER BY received_at DESC, id DESC LIMIT 1',
          [installId]
        );
        const lastAt = last.rows[0]?.received_at ? new Date(last.rows[0].received_at).getTime() : 0;
        const changed = last.rows[0]?.revision_hash !== revisionHash;
        const receivedAt = new Date(latest.receivedAt || Date.now()).getTime();
        if (changed && (!lastAt || receivedAt - lastAt >= intervalMs)) {
          await client.query(`
            INSERT INTO aureva_user_snapshots
              (install_id, received_at, consent_at, consent_version, format, included_storage_keys, user_data, revision_hash)
            VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8)
          `, fields);
        }
      }
      if (retentionDays > 0) {
        await client.query("DELETE FROM aureva_user_snapshots WHERE install_id=$1 AND received_at < NOW() - ($2::text || ' days')::interval", [installId, retentionDays]);
      }
      const count = await client.query('SELECT COUNT(*)::int AS count FROM aureva_user_snapshots WHERE install_id=$1', [installId]);
      record.snapshotCount = Number(count.rows[0]?.count || 0);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }

  async function insertLegacySnapshots(installId, submissions, currentSubmission = null) {
    if (!pool || !Array.isArray(submissions) || submissions.length < 1) return;
    const currentHash = currentSubmission?.userData ? datasetHash(currentSubmission.userData) : null;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const ordered = submissions.filter(item => item?.userData).slice().sort((a, b) => (Date.parse(a.receivedAt || '') || 0) - (Date.parse(b.receivedAt || '') || 0));
      for (const submission of ordered) {
        if (!submission?.userData) continue;
        if (currentHash && datasetHash(submission.userData) === currentHash) continue;
        if (retentionDays > 0 && (Date.parse(submission.receivedAt || '') || 0) < Date.now() - retentionDays * 86400000) continue;
        const snapshot = snapshotFromSubmission(submission);
        await client.query(`
          INSERT INTO aureva_user_snapshots
            (install_id, received_at, consent_at, consent_version, format, included_storage_keys, user_data, revision_hash)
          SELECT $1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8
          WHERE NOT EXISTS (
            SELECT 1 FROM aureva_user_snapshots WHERE install_id=$1 AND received_at=$2 AND revision_hash=$8
          )
        `, [installId, snapshot.receivedAt, snapshot.consentAt, snapshot.consentVersion, snapshot.format, JSON.stringify(snapshot.includedStorageKeys), JSON.stringify(snapshot.userData), snapshot.revisionHash]);
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }

  async function init() {
    if (databaseUrl) {
      const Pool = PoolClass || require('pg').Pool;
      pool = new Pool({
        connectionString: databaseUrl,
        max: Math.max(2, Math.min(20, Number(process.env.AUREVA_PG_POOL_SIZE) || 5)),
        idleTimeoutMillis: 30000,
        connectionTimeoutMillis: 10000,
        ssl: process.env.AUREVA_DATABASE_SSL === 'false' ? false : (process.env.AUREVA_DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined)
      });
      await pool.query('SELECT 1');
      await pool.query(`
        CREATE TABLE IF NOT EXISTS aureva_installations (
          install_id TEXT PRIMARY KEY,
          token_hash TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL,
          consent_active BOOLEAN NOT NULL DEFAULT FALSE,
          consent_at TIMESTAMPTZ,
          consent_version INTEGER,
          consent_revoked_at TIMESTAMPTZ
        );
        CREATE TABLE IF NOT EXISTS aureva_user_data (
          install_id TEXT PRIMARY KEY REFERENCES aureva_installations(install_id) ON DELETE CASCADE,
          received_at TIMESTAMPTZ NOT NULL,
          consent_at TIMESTAMPTZ,
          consent_version INTEGER,
          format TEXT NOT NULL,
          included_storage_keys JSONB NOT NULL DEFAULT '[]'::jsonb,
          user_data JSONB NOT NULL,
          revision_hash TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS aureva_user_snapshots (
          id BIGSERIAL PRIMARY KEY,
          install_id TEXT NOT NULL REFERENCES aureva_installations(install_id) ON DELETE CASCADE,
          received_at TIMESTAMPTZ NOT NULL,
          consent_at TIMESTAMPTZ,
          consent_version INTEGER,
          format TEXT NOT NULL,
          included_storage_keys JSONB NOT NULL DEFAULT '[]'::jsonb,
          user_data JSONB NOT NULL,
          revision_hash TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS aureva_user_snapshots_install_time_idx ON aureva_user_snapshots(install_id, received_at DESC);
      `);
      backend = 'postgresql';
      const installs = await pool.query('SELECT * FROM aureva_installations');
      for (const row of installs.rows) {
        db.installations[row.install_id] = {
          tokenHash: row.token_hash,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
          consentActive: row.consent_active,
          consentAt: row.consent_at,
          consentVersion: row.consent_version,
          consentRevokedAt: row.consent_revoked_at,
          submissions: [],
          feedback: []
        };
      }
      const counts = await pool.query('SELECT install_id, COUNT(*)::int AS count FROM aureva_user_snapshots GROUP BY install_id');
      const countMap = new Map(counts.rows.map(row => [row.install_id, Number(row.count) || 0]));
      for (const [id, record] of Object.entries(db.installations)) record.snapshotCount = countMap.get(id) || 0;

      // Import the available history from the prior JSON beta store once, retaining a dated backup.
      if (fs.existsSync(dbPath)) {
        let legacy;
        try {
          legacy = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
        } catch {
          throw new Error(`Legacy data store ${dbPath} is not valid JSON. Fix or back it up before migration.`);
        }
        for (const [id, oldRecord] of Object.entries(legacy.installations || {})) {
          if (!/^[0-9a-f-]{36}$/i.test(String(id))) continue;
          const oldSubmissions = Array.isArray(oldRecord.submissions)
            ? oldRecord.submissions.filter(item => item?.userData).slice(-20)
            : [];
          const oldSnapshots = Array.isArray(oldRecord.snapshots)
            ? oldRecord.snapshots.filter(item => item?.userData).slice(-1040)
            : [];
          if (!db.installations[id]) {
            db.installations[id] = {
              ...oldRecord,
              submissions: [],
              snapshots: [],
              feedback: Array.isArray(oldRecord.feedback) ? oldRecord.feedback : []
            };
          }
          // Prefer the latest legacy submission; if the old store only retained snapshots,
          // recover the newest snapshot as the current dataset. This is a private one-time
          // migration path, so previously uploaded data is preserved even if consent was later
          // revoked; ordinary public requests still require current consent.
          const latestLegacy = oldSubmissions.at(-1) || oldSnapshots.slice().sort((a,b) => (Date.parse(a.receivedAt || '') || 0) - (Date.parse(b.receivedAt || '') || 0)).at(-1) || null;
          const current = await getLatest(id);
          if (!current) {
            if (latestLegacy) await persistPostgres(id, latestLegacy, { migration:true });
            else await persistPostgres(id, null, { migration:true });
          }
          const history = [...oldSnapshots, ...oldSubmissions.slice(0, -1)];
          await insertLegacySnapshots(id, history, latestLegacy);
        }
        const backup = `${dbPath}.pre-postgres-${new Date().toISOString().replace(/[:.]/g, '-')}.bak`;
        fs.renameSync(dbPath, backup);
      }
      const snapshotCounts = await pool.query('SELECT install_id, COUNT(*)::int AS count FROM aureva_user_snapshots GROUP BY install_id');
      for (const row of snapshotCounts.rows) if (db.installations[row.install_id]) db.installations[row.install_id].snapshotCount = Number(row.count) || 0;
      console.log('AURÉVA storage: PostgreSQL (latest dataset + scheduled recovery snapshots).');
      return;
    }

    if (publicMode) {
      throw new Error('Public mode requires DATABASE_URL (or AUREVA_DATABASE_URL) connected to durable PostgreSQL. Refusing to collect user data in ephemeral JSON storage.');
    }
    if (fs.existsSync(dbPath)) {
      try {
        const old = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
        db.installations = old.installations && typeof old.installations === 'object' ? old.installations : {};
        db.feedback = Array.isArray(old.feedback) ? old.feedback : [];
      } catch {
        throw new Error('Could not read data store. Refusing to start with corrupted data.');
      }
    }
    for (const record of Object.values(db.installations)) {
      record.snapshots = Array.isArray(record.snapshots) ? record.snapshots : [];
      record.snapshotCount = record.snapshots.length;
    }
    console.log(`AURÉVA storage: local JSON (${dbPath}). Configure PostgreSQL for durable hosted use.`);
  }

  async function persist(installId = null) {
    if (backend === 'postgresql') {
      if (installId) return persistPostgres(installId);
      for (const id of Object.keys(db.installations)) await persistPostgres(id);
      return;
    }
    await persistJson(installId);
  }

  async function saveDataset(installId, submission) {
    if (!submission?.userData) throw new Error('A progress summary is required.');
    if (!db.installations[installId]) throw new Error('The installation does not exist.');
    if (backend === 'postgresql') return persistPostgres(installId, submission);
    const record = db.installations[installId];
    record.submissions = [submission];
    await persistJson(installId);
    return record.snapshotCount || 0;
  }

  async function getInstallation(installId) {
    if (backend === 'postgresql') {
      const result = await pool.query(`
        SELECT install_id AS "installId", token_hash AS "tokenHash", created_at AS "createdAt",
               updated_at AS "updatedAt", consent_active AS "consentActive", consent_at AS "consentAt",
               consent_version AS "consentVersion", consent_revoked_at AS "consentRevokedAt"
        FROM aureva_installations WHERE install_id=$1 LIMIT 1
      `, [installId]);
      const row = result.rows[0];
      if (!row) { delete db.installations[installId]; return null; }
      const previous = db.installations[installId] || {};
      const record = {
        ...previous,
        tokenHash:row.tokenHash,
        createdAt:row.createdAt,
        updatedAt:row.updatedAt,
        consentActive:row.consentActive === true,
        consentAt:row.consentAt,
        consentVersion:row.consentVersion,
        consentRevokedAt:row.consentRevokedAt,
        snapshotCount:Number(previous.snapshotCount || 0),
        submissions:[],
        feedback:Array.isArray(previous.feedback) ? previous.feedback : []
      };
      db.installations[installId] = record;
      return record;
    }
    return db.installations[installId] || null;
  }

  async function getLatest(installId) {
    if (backend === 'postgresql') {
      const result = await pool.query(
        'SELECT received_at AS "receivedAt", consent_at AS "consentAt", consent_version AS "consentVersion", format, included_storage_keys AS "includedStorageKeys", user_data AS "userData" FROM aureva_user_data WHERE install_id=$1 LIMIT 1',
        [installId]
      );
      return result.rows[0] || null;
    }
    const record = db.installations[installId];
    return Array.isArray(record?.submissions) && record.submissions.length ? record.submissions[record.submissions.length - 1] : null;
  }

  async function getRevisionHash(installId) {
    if (backend === 'postgresql') {
      const result = await pool.query('SELECT revision_hash FROM aureva_user_data WHERE install_id=$1 LIMIT 1', [installId]);
      return result.rows[0]?.revision_hash || null;
    }
    const latest = await getLatest(installId);
    return latest?.userData ? datasetHash(latest.userData) : null;
  }

  async function touchLatest(installId, consentAt = null, consentVersion = null) {
    const receivedAt = new Date().toISOString();
    if (backend === 'postgresql') {
      const result = await pool.query(
        'UPDATE aureva_user_data SET received_at=$2, consent_at=COALESCE($3, consent_at), consent_version=COALESCE($4, consent_version) WHERE install_id=$1 RETURNING received_at AS "receivedAt"',
        [installId, receivedAt, consentAt, consentVersion]
      );
      if (!result.rows[0]) return null;
      await pool.query('UPDATE aureva_installations SET updated_at=$2 WHERE install_id=$1', [installId, receivedAt]);
      if (db.installations[installId]) db.installations[installId].updatedAt = receivedAt;
      return result.rows[0].receivedAt;
    }
    const record = db.installations[installId];
    const latest = record?.submissions?.[record.submissions.length - 1];
    if (!latest) return null;
    latest.receivedAt = receivedAt;
    if (consentAt) latest.consentAt = consentAt;
    if (consentVersion) latest.consentVersion = consentVersion;
    record.updatedAt = receivedAt;
    writeJson();
    return receivedAt;
  }

  async function listAllLatestData() {
    if (backend === 'postgresql') {
      const result = await pool.query(`
        SELECT i.install_id AS "installId", i.created_at AS "createdAt", i.updated_at AS "updatedAt",
               i.consent_active AS "consentActive", u.received_at AS "receivedAt", u.consent_at AS "consentAt",
               u.consent_version AS "consentVersion", u.format, u.included_storage_keys AS "includedStorageKeys",
               u.user_data AS "userData", COALESCE(s.snapshot_count,0)::int AS "snapshotCount"
        FROM aureva_installations i LEFT JOIN aureva_user_data u ON u.install_id=i.install_id
        LEFT JOIN (SELECT install_id, COUNT(*) AS snapshot_count FROM aureva_user_snapshots GROUP BY install_id) s ON s.install_id=i.install_id
        ORDER BY i.created_at ASC
      `);
      return result.rows;
    }
    return Object.entries(db.installations).map(([installId, record]) => {
      const latest = record.submissions?.[record.submissions.length - 1] || null;
      return { installId, createdAt:record.createdAt || null, updatedAt:record.updatedAt || null, consentActive:record.consentActive === true, ...(latest || {}), snapshotCount:record.snapshotCount || 0 };
    });
  }

  async function removeInstallation(installId) {
    if (backend === 'postgresql') {
      await pool.query('DELETE FROM aureva_installations WHERE install_id=$1', [installId]);
    }
    delete db.installations[installId];
    db.feedback = db.feedback.filter(item => item.installId !== installId);
    if (backend !== 'postgresql') await persistJson();
  }

  async function listSnapshots(installId, limit = 52) {
    const boundedLimit = Math.max(1, Math.min(104, Math.floor(Number(limit) || 52)));
    if (backend === 'postgresql') {
      const result = await pool.query(
        'SELECT id::text AS id, received_at AS "receivedAt", format FROM aureva_user_snapshots WHERE install_id=$1 ORDER BY received_at DESC, id DESC LIMIT $2',
        [installId, boundedLimit]
      );
      return result.rows;
    }
    const record = db.installations[installId];
    return (record?.snapshots || []).slice(-boundedLimit).reverse().map(item => ({ id: String(item.id), receivedAt: item.receivedAt, format: item.format }));
  }

  async function countSnapshots(installId) {
    if (backend === 'postgresql') {
      const result = await pool.query('SELECT COUNT(*)::int AS count FROM aureva_user_snapshots WHERE install_id=$1', [installId]);
      const count = Number(result.rows[0]?.count || 0);
      if (db.installations[installId]) db.installations[installId].snapshotCount = count;
      return count;
    }
    return db.installations[installId]?.snapshots?.length || 0;
  }

  async function getSnapshot(installId, snapshotId) {
    if (backend === 'postgresql') {
      const result = await pool.query(
        'SELECT id::text AS id, received_at AS "receivedAt", consent_at AS "consentAt", consent_version AS "consentVersion", format, included_storage_keys AS "includedStorageKeys", user_data AS "userData" FROM aureva_user_snapshots WHERE install_id=$1 AND id=$2 LIMIT 1',
        [installId, snapshotId]
      );
      return result.rows[0] || null;
    }
    const item = db.installations[installId]?.snapshots?.find(snapshot => String(snapshot.id) === String(snapshotId));
    if (!item) return null;
    const { revisionHash, ...snapshot } = item;
    return snapshot;
  }

  async function ping() { if (backend === 'postgresql') await pool.query('SELECT 1'); return true; }
  async function close() { if (pool) await pool.end(); }
  return {
    db, init, persist, saveDataset, getInstallation, getLatest, getRevisionHash, touchLatest, listAllLatestData, removeInstallation, listSnapshots, getSnapshot, countSnapshots, ping, close,
    get backend() { return backend; },
    get pool() { return pool; }
  };
}

module.exports = { createStore };
