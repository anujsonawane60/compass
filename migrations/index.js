'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

// ── Schema version ────────────────────────────────────────────────────────────
// Bump ONLY when state file structure changes. NOT on every package release.
const CURRENT_SCHEMA = 1;

// ── Paths ─────────────────────────────────────────────────────────────────────
const WORKSPACE_DIR = path.join(os.homedir(), '.openclaw', 'compass');
const STATE_DIR     = path.join(WORKSPACE_DIR, 'state');
const VERSION_FILE  = path.join(WORKSPACE_DIR, 'version.json');
const BACKUPS_DIR   = path.join(WORKSPACE_DIR, 'backups');
const BOOT_MD       = path.join(WORKSPACE_DIR, 'boot.md');

// ── Discover and load migration files ────────────────────────────────────────
// Files must match NNN-description.js (e.g. 002-add-priority.js)
const MIGRATIONS = fs.readdirSync(__dirname)
  .filter(f => /^\d{3}-.+\.js$/.test(f))
  .sort()
  .map(f => require(path.join(__dirname, f)));

// ── Version file ──────────────────────────────────────────────────────────────

function readVersion() {
  if (!fs.existsSync(VERSION_FILE)) return null;
  try { return JSON.parse(fs.readFileSync(VERSION_FILE, 'utf8')); } catch { return null; }
}

function writeVersion(data) {
  fs.mkdirSync(path.dirname(VERSION_FILE), { recursive: true });
  fs.writeFileSync(VERSION_FILE, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

// ── Hashing ───────────────────────────────────────────────────────────────────

function hashFile(filePath) {
  if (!fs.existsSync(filePath)) return null;
  const content = fs.readFileSync(filePath, 'utf8');
  return crypto.createHash('sha256').update(content).digest('hex').slice(0, 16);
}

// ── Backup ────────────────────────────────────────────────────────────────────

function backup() {
  const ts = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.join(BACKUPS_DIR, `backup-${ts}`);

  copyDir(WORKSPACE_DIR, backupDir, ['backups']); // never recurse into backups

  // Keep only the last 5 backups — prune oldest
  if (fs.existsSync(BACKUPS_DIR)) {
    const all = fs.readdirSync(BACKUPS_DIR).sort();
    if (all.length > 5) {
      all.slice(0, all.length - 5).forEach(b => rmDir(path.join(BACKUPS_DIR, b)));
    }
  }

  return backupDir;
}

function latestBackup() {
  if (!fs.existsSync(BACKUPS_DIR)) return null;
  const all = fs.readdirSync(BACKUPS_DIR).sort();
  return all.length ? path.join(BACKUPS_DIR, all[all.length - 1]) : null;
}

// ── Migrate ───────────────────────────────────────────────────────────────────

async function migrate(options = {}) {
  const { dry = false } = options;

  const versionData = readVersion();

  // Legacy install: has state files but no version.json — treat as schema v0
  const fromSchema = versionData ? versionData.schemaVersion : 0;

  if (fromSchema === CURRENT_SCHEMA) {
    console.log('\n  Already up to date. Schema version:', CURRENT_SCHEMA, '\n');
    return;
  }

  const pending = MIGRATIONS.filter(m => m.version > fromSchema && m.version <= CURRENT_SCHEMA);

  if (pending.length === 0) {
    console.log('\n  No migrations to run.\n');
    return;
  }

  console.log(`\n  Pending migrations (schema v${fromSchema} → v${CURRENT_SCHEMA}):\n`);
  pending.forEach(m => console.log(`    • v${m.version}: ${m.description}`));

  if (dry) {
    console.log('\n  Dry run complete — no changes made.\n');
    return;
  }

  // Backup before touching anything
  console.log('\n  Creating backup...');
  const backupDir = backup();
  console.log('  Backed up to:', backupDir, '\n');

  // Run each migration in sequence — abort and rollback on first failure
  let lastApplied = fromSchema;

  for (const migration of pending) {
    process.stdout.write(`  v${migration.version}: ${migration.description}... `);
    try {
      await migration.up(STATE_DIR, WORKSPACE_DIR);
      lastApplied = migration.version;
      console.log('✅');
    } catch (err) {
      console.log('❌');
      console.error('\n  Migration failed:', err.message);
      console.error('  Rolling back from backup...');
      restoreFromDir(backupDir);
      console.error('  Rollback complete. Schema unchanged.\n');
      process.exit(1);
    }
  }

  // Update version file
  writeVersion({
    ...(versionData || {}),
    schemaVersion: lastApplied,
    packageVersion: require('../package.json').version,
    lastMigratedAt: new Date().toISOString(),
    migrationsApplied: [
      ...((versionData || {}).migrationsApplied || []),
      ...pending.map(m => m.version),
    ],
    bootMdHash: hashFile(BOOT_MD),
  });

  console.log(`\n  Migration complete. Schema is now v${lastApplied}.\n`);
}

// ── Rollback ──────────────────────────────────────────────────────────────────

function rollback() {
  const backupDir = latestBackup();
  if (!backupDir) {
    console.error('\n  No backups found in', BACKUPS_DIR, '\n');
    process.exit(1);
  }
  console.log('\n  Restoring from:', backupDir);
  restoreFromDir(backupDir);
  console.log('  Rollback complete.\n');
}

function restoreFromDir(backupDir) {
  copyDir(backupDir, WORKSPACE_DIR, []);
}

// ── Version check (called on compass start) ───────────────────────────────────

function checkVersion() {
  const versionData = readVersion();

  // Legacy install: state files exist but no version.json
  if (!versionData) {
    if (fs.existsSync(path.join(STATE_DIR, 'tasks.md'))) {
      console.warn('\n  ⚠️  Existing state found but no schema version recorded.');
      console.warn('  Run: compass migrate\n');
    }
    return;
  }

  if (versionData.schemaVersion < CURRENT_SCHEMA) {
    console.warn(`\n  ⚠️  State files are schema v${versionData.schemaVersion}, current is v${CURRENT_SCHEMA}.`);
    console.warn('  Run: compass migrate\n');
  }
}

// ── Init version (called after compass init) ──────────────────────────────────

function initVersion(packageVersion) {
  const existing = readVersion();
  writeVersion({
    schemaVersion: CURRENT_SCHEMA,
    packageVersion,
    initializedAt: existing?.initializedAt || new Date().toISOString(),
    lastMigratedAt: null,
    migrationsApplied: [],
    bootMdHash: hashFile(BOOT_MD),
  });
}

// ── Doctor ────────────────────────────────────────────────────────────────────

function doctor() {
  const pkg = require('../package.json');
  const versionData = readVersion();

  const check = (label, ok, detail = '') => {
    const icon = ok ? '✅' : '❌';
    const suffix = detail ? `  ${detail}` : '';
    console.log(`  ${icon}  ${label}${suffix}`);
    return ok;
  };

  console.log(`\n🧭  Compass — Doctor\n`);
  console.log(`  Package:  compass-ai v${pkg.version}`);
  console.log(`  Schema:   v${versionData ? versionData.schemaVersion : '?'} / current v${CURRENT_SCHEMA}`);
  console.log('');

  // Runtime
  console.log('  Runtime');
  const nodeOk = parseInt(process.version.slice(1)) >= 18;
  check('Node.js', nodeOk, process.version);

  let oclawOk = false;
  try {
    const { execSync } = require('child_process');
    const oclawPath = execSync('which openclaw 2>/dev/null || command -v openclaw', { encoding: 'utf8' }).trim();
    oclawOk = !!oclawPath;
    check('OpenClaw', oclawOk, oclawPath);
  } catch {
    check('OpenClaw', false, 'not found — run: npm install -g openclaw');
  }

  // Config files
  console.log('\n  Config');
  const configDir = path.join(os.homedir(), '.openclaw');
  ['agent.json', 'channels.json', 'llm.json', 'hooks.json'].forEach(f => {
    check(f, fs.existsSync(path.join(configDir, f)));
  });

  // Schema
  console.log('\n  Schema');
  if (!versionData) {
    check('version.json', false, 'missing — run: compass migrate');
  } else {
    const current = versionData.schemaVersion === CURRENT_SCHEMA;
    check('version.json', current,
      current ? `v${versionData.schemaVersion} (current)` : `v${versionData.schemaVersion} — run: compass migrate`);
  }

  // State files
  console.log('\n  State files');
  ['tasks.md', 'decisions.md', 'blockers.md', 'commitments.md', 'metrics.md'].forEach(f => {
    check(f, fs.existsSync(path.join(STATE_DIR, f)));
  });

  // Connections
  console.log('\n  Connections');
  try {
    const channels = JSON.parse(fs.readFileSync(path.join(configDir, 'channels.json'), 'utf8'));
    check('Telegram', !!channels.telegram?.token, channels.telegram?.token ? 'configured' : 'missing token');
    check('Slack',    !!channels.slack?.token,    channels.slack?.token    ? 'configured' : 'missing token');
  } catch {
    check('channels.json', false, 'could not read');
  }

  // Cron (Linux only)
  if (process.platform === 'linux') {
    console.log('\n  Cron');
    try {
      const { execSync } = require('child_process');
      const crontab = execSync('crontab -l 2>/dev/null || true', { encoding: 'utf8' });
      check('Daily report',  crontab.includes('compass report --type daily'));
      check('Weekly report', crontab.includes('compass report --type weekly'));
    } catch {
      check('Cron', false, 'could not read crontab');
    }
  }

  // Backups
  console.log('\n  Backups');
  const latest = latestBackup();
  if (latest) {
    const name = path.basename(latest);
    check('Latest backup', true, name);
  } else {
    console.log('  —  No backups yet (created automatically before each migration)');
  }

  console.log('');
}

// ── Utilities ─────────────────────────────────────────────────────────────────

function copyDir(src, dest, exclude = []) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (exclude.includes(entry.name)) continue;
    const srcPath  = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(srcPath, destPath, exclude);
    else fs.copyFileSync(srcPath, destPath);
  }
}

function rmDir(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) rmDir(p);
    else fs.unlinkSync(p);
  }
  fs.rmdirSync(dir);
}

module.exports = {
  migrate,
  rollback,
  checkVersion,
  initVersion,
  doctor,
  CURRENT_SCHEMA,
  readVersion,
};
