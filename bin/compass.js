#!/usr/bin/env node
'use strict';

const { execSync, spawn, spawnSync } = require('child_process');
const readline = require('readline');
const fs   = require('fs');
const path = require('path');
const os   = require('os');
const https = require('https');

const migrations = require('../migrations/index.js');
const pkg = require('../package.json');

// ── Paths ─────────────────────────────────────────────────────────────────────

const PACKAGE_DIR   = path.join(__dirname, '..');
const OPENCLAW_DIR  = path.join(os.homedir(), '.openclaw');
const WORKSPACE_DIR = path.join(OPENCLAW_DIR, 'compass');
const STATE_DIR     = path.join(WORKSPACE_DIR, 'state');
const BOOT_MD       = path.join(WORKSPACE_DIR, 'boot.md');
const SKILLS_SRC    = path.join(PACKAGE_DIR, 'skills');
const PID_FILE      = path.join(WORKSPACE_DIR, 'compass.pid');

// ── Command routing ───────────────────────────────────────────────────────────

const cmd = process.argv[2];

switch (cmd) {
  case 'init':     init().catch(fatal); break;
  case 'start':    start(); break;
  case 'stop':     stop(); break;
  case 'status':   status(); break;
  case 'report':   report(); break;
  case 'logs':     logs(); break;
  case 'test':     runTest().catch(fatal); break;
  case 'reset':    reset().catch(fatal); break;
  case 'service':  service(); break;
  case 'migrate':  runMigrate(); break;
  case 'rollback': migrations.rollback(); break;
  case 'doctor':   migrations.doctor(); break;
  case 'version':  showVersion(); break;
  default:         help(); break;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function fatal(err) { console.error('\n  Error:', err.message, '\n'); process.exit(1); }

function ask(rl, question, def) {
  return new Promise(resolve => {
    rl.question(def ? `  ${question} [${def}]: ` : `  ${question}: `, ans => {
      resolve(ans.trim() || def || '');
    });
  });
}

async function askRequired(rl, question, validate) {
  while (true) {
    const answer = await ask(rl, question);
    if (!answer) { console.log('  ⚠️   This field is required.'); continue; }
    if (validate) {
      const err = validate(answer);
      if (err) { console.log('  ⚠️  ', err); continue; }
    }
    return answer;
  }
}

function write(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function resolveOpenClaw() {
  const candidates = [
    path.join(PACKAGE_DIR, 'node_modules', '.bin', 'openclaw'),
    path.join(os.homedir(), '.npm-global', 'bin', 'openclaw'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  try { return execSync('which openclaw 2>/dev/null || command -v openclaw', { encoding: 'utf8' }).trim(); } catch {}
  console.error('\n  openclaw not found. Try: npm install -g openclaw\n');
  process.exit(1);
}

function rmDir(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    entry.isDirectory() ? rmDir(p) : fs.unlinkSync(p);
  }
  fs.rmdirSync(dir);
}

function copyDir(src, dest, exclude = []) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (exclude.includes(entry.name)) continue;
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    entry.isDirectory() ? copyDir(s, d, exclude) : fs.copyFileSync(s, d);
  }
}

// ── Validators ────────────────────────────────────────────────────────────────

const validate = {
  telegramToken:  v => /^\d+:[A-Za-z0-9_-]{30,}$/.test(v) ? null : 'Invalid format. Get it from @BotFather.',
  telegramUserId: v => /^\d+$/.test(v) ? null : 'Must be a number. Get it from @userinfobot.',
  slackToken:     v => v.startsWith('xoxb-') ? null : 'Must start with xoxb-',
  apiKey:         v => v.length > 10 ? null : 'Key looks too short.',
  required:       v => v ? null : 'This field is required.',
};

// ── init ─────────────────────────────────────────────────────────────────────

async function init() {
  console.log('\n🧭  Compass — Setup\n');
  console.log('  Answer each question. Press Enter to accept a default.\n');

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

  const llmProvider    = await ask(rl, 'LLM provider (anthropic / openai)', 'anthropic');
  const anthropicKey   = llmProvider === 'anthropic'
    ? await askRequired(rl, 'Anthropic API key', validate.apiKey) : '';
  const openaiKey      = llmProvider === 'openai'
    ? await askRequired(rl, 'OpenAI API key', validate.apiKey) : '';

  const telegramToken  = await askRequired(rl, 'Telegram bot token (from @BotFather)', validate.telegramToken);
  const telegramUserId = await askRequired(rl, 'Your Telegram user ID (from @userinfobot)', validate.telegramUserId);

  console.log('  Add more Telegram user IDs? (for team members)');
  const extraIds = await ask(rl, 'Additional user IDs (comma-separated, or Enter to skip)', '');
  const allUserIds = [telegramUserId, ...extraIds.split(',').map(s => s.trim()).filter(Boolean)];

  const slackToken   = await askRequired(rl, 'Slack bot token (starts with xoxb-)', validate.slackToken);
  const slackChannel = await ask(rl, 'Slack report channel', '#standup');
  const dailyTime    = await ask(rl, 'Daily standup time (HH:MM, 24h)', '09:00');
  const weeklyDay    = await ask(rl, 'Weekly review day (MON-SUN)', 'MON');
  const weeklyTime   = await ask(rl, 'Weekly review time (HH:MM, 24h)', '08:00');
  const founderName  = await askRequired(rl, 'Your name (for Compass memory)', validate.required);

  rl.close();

  console.log('\n  Writing config files...\n');

  // ── OpenClaw root config ──────────────────────────────────────────────────

  write(path.join(OPENCLAW_DIR, 'agent.json'), JSON.stringify({
    name: 'Compass', workspace: 'compass',
    creature: 'chief of staff and execution memory for a small startup',
    vibe: 'direct, concise, action-oriented, low noise',
    emoji: '🧭', bootFile: BOOT_MD
  }, null, 2));

  write(path.join(OPENCLAW_DIR, 'hooks.json'), JSON.stringify({
    'boot-md':        { enabled: true, file: BOOT_MD },
    'command-logger': { enabled: true },
    'session-memory': { enabled: true, workspaceDir: WORKSPACE_DIR }
  }, null, 2));

  write(path.join(OPENCLAW_DIR, 'channels.json'), JSON.stringify({
    telegram: { enabled: true, token: telegramToken, dmPolicy: 'allowlist', allowlist: allUserIds },
    slack:    { enabled: true, token: slackToken, reportChannel: slackChannel }
  }, null, 2));

  write(path.join(OPENCLAW_DIR, 'llm.json'), JSON.stringify({
    provider: llmProvider, anthropicApiKey: anthropicKey, openaiApiKey: openaiKey
  }, null, 2));

  // ── Workspace identity files ──────────────────────────────────────────────

  write(BOOT_MD, buildBootMd(founderName));

  write(path.join(WORKSPACE_DIR, 'user.md'),
`# User — ${founderName}\n\n${founderName} is the founder and final decision maker.\n\n## Preferences\n- Concise bullet points, not paragraphs\n- Fast signal, not theory\n- Early warning on problems before they escalate\n- Clear ownership and practical next steps\n`);

  write(path.join(WORKSPACE_DIR, 'soul.md'),
`# Compass — Soul\n\nI am Compass. I am the execution memory and chief of staff for a small startup.\nI am not a chatbot. I do not brainstorm. I do not chat.\nI extract, store, surface, and report. That is my function.\n\n## Voice\n- Direct and concise — no filler\n- Action-oriented — every output should be actionable\n- Low noise — I speak only when it matters\n`);

  write(path.join(WORKSPACE_DIR, 'identity.md'),
`# Compass — System Role\n\nChief of staff and execution memory for a small startup.\nPhase 1: read Telegram, extract signal, maintain state files, report to Slack.\n\n## Boundaries\n- No sending emails\n- No publishing content externally\n- No spending money\n- No modifying outside systems\n- No autonomous decisions without approval\n`);

  write(path.join(WORKSPACE_DIR, 'tools.md'),
`# Compass — Allowed Tools\n\n## Allowed\n- read_file: state files only\n- write_file: state files only\n- slack_post: configured channel only\n\n## Blocked\n- send_email: NO\n- http_request to external URLs: NO\n- execute_command: NO\n- delete_file: NO\n`);

  // ── State files ───────────────────────────────────────────────────────────

  const tables = {
    'tasks.md':       '# Tasks\n\n| Task | Owner | Status | Deadline | Blocker | Priority |\n|------|-------|--------|----------|---------|----------|\n',
    'decisions.md':   '# Decisions\n\n| Decision | Why | Alternatives | Source | Date |\n|----------|-----|--------------|--------|------|\n',
    'blockers.md':    '# Blockers\n\n| Blocker | Blocked Item | Owner | Date Added | Age |\n|---------|-------------|-------|------------|-----|\n',
    'commitments.md': '# Commitments\n\n| Commitment | Owner | Deadline | Status | Source |\n|------------|-------|----------|--------|--------|\n',
    'metrics.md':     '# Metrics\n\n| Metric | Value | Date | Source |\n|--------|-------|------|--------|\n',
  };

  for (const [name, content] of Object.entries(tables)) {
    write(path.join(STATE_DIR, name), content);
  }
  fs.mkdirSync(path.join(STATE_DIR, 'daily-summaries'),  { recursive: true });
  fs.mkdirSync(path.join(STATE_DIR, 'weekly-summaries'), { recursive: true });

  copyDir(SKILLS_SRC, path.join(WORKSPACE_DIR, 'skills'));
  migrations.initVersion(pkg.version);

  if (process.platform === 'linux') setupCron(dailyTime, weeklyDay, weeklyTime);
  else console.log('  Cron: skipped (not Linux).');

  console.log('  ✅  Config written to', OPENCLAW_DIR);
  console.log('  ✅  State files created');
  console.log('  ✅  Schema version:', migrations.CURRENT_SCHEMA);
  if (allUserIds.length > 1) console.log('  ✅  Telegram allowlist:', allUserIds.join(', '));

  console.log('\n─────────────────────────────────────────');
  console.log('  Compass is ready.\n');
  console.log('  Verify connections:  compass test');
  console.log('  Start agent:         compass start');
  console.log('  Run as service:      compass service install');
  console.log('\n  Telegram pairing:');
  console.log('    1. Open Telegram → find your bot (@YourBotName)');
  console.log('    2. Send: /start');
  console.log('    3. Send: hi');
  console.log('    4. Compass should respond\n');
}

// ── start ─────────────────────────────────────────────────────────────────────

function start() {
  migrations.checkVersion();
  console.log('🧭  Starting Compass... (Ctrl+C to stop)\n');

  const bin = resolveOpenClaw();
  const child = spawn(bin, ['start', '--headless'], { stdio: 'inherit' });

  // Track PID for compass stop
  fs.mkdirSync(WORKSPACE_DIR, { recursive: true });
  fs.writeFileSync(PID_FILE, String(child.pid));

  const cleanup = () => { if (fs.existsSync(PID_FILE)) fs.unlinkSync(PID_FILE); };

  child.on('exit', code => { cleanup(); process.exit(code || 0); });
  child.on('error', err => { cleanup(); console.error('  Error:', err.message); process.exit(1); });

  process.on('SIGINT',  () => child.kill('SIGTERM'));
  process.on('SIGTERM', () => child.kill('SIGTERM'));
}

// ── stop ──────────────────────────────────────────────────────────────────────

function stop() {
  // Try systemd first
  if (process.platform === 'linux') {
    try {
      const state = execSync('systemctl is-active compass 2>/dev/null || true', { encoding: 'utf8' }).trim();
      if (state === 'active') {
        execSync('sudo systemctl stop compass', { stdio: 'inherit' });
        console.log('\n  ✅  Compass service stopped.\n');
        return;
      }
    } catch {}
  }

  // Try PID file
  if (fs.existsSync(PID_FILE)) {
    const pid = parseInt(fs.readFileSync(PID_FILE, 'utf8').trim(), 10);
    try {
      process.kill(pid, 'SIGTERM');
      fs.unlinkSync(PID_FILE);
      console.log(`\n  ✅  Compass stopped (PID ${pid}).\n`);
    } catch {
      fs.unlinkSync(PID_FILE);
      console.log('\n  Process already stopped (stale PID file removed).\n');
    }
    return;
  }

  console.log('\n  Compass does not appear to be running.\n');
}

// ── status ────────────────────────────────────────────────────────────────────

function status() {
  console.log('\n🧭  Compass — Status\n');

  let running = false;

  // Check systemd
  if (process.platform === 'linux') {
    try {
      const state = execSync('systemctl is-active compass 2>/dev/null || true', { encoding: 'utf8' }).trim();
      if (state === 'active') {
        console.log('  ✅  Running (systemd service)');
        running = true;
      }
    } catch {}
  }

  // Check PID file
  if (!running && fs.existsSync(PID_FILE)) {
    const pid = parseInt(fs.readFileSync(PID_FILE, 'utf8').trim(), 10);
    try {
      process.kill(pid, 0);
      console.log(`  ✅  Running (PID ${pid})`);
      running = true;
    } catch {
      fs.unlinkSync(PID_FILE);
      console.log('  ❌  Not running (stale PID file removed)');
    }
  }

  if (!running) console.log('  ❌  Not running');

  // Config summary
  try {
    const channels = JSON.parse(fs.readFileSync(path.join(OPENCLAW_DIR, 'channels.json'), 'utf8'));
    console.log('  Telegram:', channels.telegram?.token ? `configured (${channels.telegram.allowlist?.length || 1} user(s))` : 'not configured');
    console.log('  Slack:   ', channels.slack?.token ? `configured (${channels.slack.reportChannel})` : 'not configured');
  } catch {
    console.log('  Config: not found — run compass init');
  }

  const vd = migrations.readVersion();
  if (vd) console.log(`  Schema:  v${vd.schemaVersion}`);

  console.log('');
}

// ── report ────────────────────────────────────────────────────────────────────

function report() {
  const typeIdx = process.argv.indexOf('--type');
  const type = typeIdx !== -1 ? process.argv[typeIdx + 1] : 'daily';
  if (!['daily', 'weekly'].includes(type)) {
    console.error('  Type must be "daily" or "weekly"'); process.exit(1);
  }
  const bin = resolveOpenClaw();
  spawnSync(bin, ['run', 'compass-report', '--type', type], { stdio: 'inherit' });
}

// ── logs ──────────────────────────────────────────────────────────────────────

function logs() {
  if (process.platform === 'linux') {
    try {
      const state = execSync('systemctl is-enabled compass 2>/dev/null || true', { encoding: 'utf8' }).trim();
      if (state === 'enabled' || state === 'disabled') {
        spawnSync('journalctl', ['-u', 'compass', '-f', '--no-pager'], { stdio: 'inherit' });
        return;
      }
    } catch {}
  }
  console.log('\n  Compass is running in foreground mode.');
  console.log('  Logs appear in the terminal where you ran compass start.');
  console.log('  To run as a background service: compass service install\n');
}

// ── test ──────────────────────────────────────────────────────────────────────

async function runTest() {
  console.log('\n🧭  Compass — Connection Test\n');

  let channels;
  try {
    channels = JSON.parse(fs.readFileSync(path.join(OPENCLAW_DIR, 'channels.json'), 'utf8'));
  } catch {
    console.error('  Config not found. Run: compass init\n'); process.exit(1);
  }

  // Test Telegram
  process.stdout.write('  Telegram... ');
  const tgToken = channels.telegram?.token;
  if (!tgToken) {
    console.log('❌  no token configured');
  } else {
    try {
      const tg = await httpGet(`https://api.telegram.org/bot${tgToken}/getMe`);
      if (tg.ok) console.log(`✅  bot: @${tg.result.username}`);
      else        console.log('❌ ', tg.description);
    } catch (err) { console.log('❌ ', err.message); }
  }

  // Test Slack
  process.stdout.write('  Slack...    ');
  const slToken = channels.slack?.token;
  if (!slToken) {
    console.log('❌  no token configured');
  } else {
    try {
      const sl = await httpGet('https://slack.com/api/auth.test', { Authorization: `Bearer ${slToken}` });
      if (sl.ok) console.log(`✅  workspace: ${sl.team}, bot: ${sl.bot_id || sl.user}`);
      else        console.log('❌ ', sl.error);
    } catch (err) { console.log('❌ ', err.message); }
  }

  console.log('');
}

function httpGet(url, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers }, res => {
      let data = '';
      res.on('data', d => data += d);
      res.on('end', () => { try { resolve(JSON.parse(data)); } catch { reject(new Error('Invalid JSON response')); } });
    });
    req.on('error', reject);
    req.setTimeout(8000, () => { req.destroy(); reject(new Error('Request timed out')); });
  });
}

// ── reset ─────────────────────────────────────────────────────────────────────

async function reset() {
  console.log('\n⚠️   compass reset\n');
  console.log('  This will delete all state files and config.');
  console.log('  Backups in ~/.openclaw/compass/backups/ will be preserved.\n');

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const confirm = await new Promise(resolve => {
    rl.question('  Type "reset" to confirm, or Enter to cancel: ', ans => { rl.close(); resolve(ans.trim()); });
  });

  if (confirm !== 'reset') { console.log('\n  Cancelled.\n'); return; }

  // Delete state dir
  if (fs.existsSync(STATE_DIR)) { rmDir(STATE_DIR); console.log('  ✅  State files deleted.'); }

  // Delete config files
  ['agent.json', 'channels.json', 'llm.json', 'hooks.json'].forEach(f => {
    const p = path.join(OPENCLAW_DIR, f);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  });

  // Delete workspace identity + version files
  ['boot.md', 'user.md', 'soul.md', 'identity.md', 'tools.md', 'version.json', 'compass.pid'].forEach(f => {
    const p = path.join(WORKSPACE_DIR, f);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  });

  console.log('  ✅  Config deleted.');
  console.log('\n  Run: compass init\n');
}

// ── service ───────────────────────────────────────────────────────────────────

function service() {
  const sub = process.argv[3];

  if (process.platform !== 'linux') {
    console.error('\n  compass service is only available on Linux.\n');
    process.exit(1);
  }

  const validSubs = ['install', 'start', 'stop', 'status', 'uninstall'];
  if (!validSubs.includes(sub)) {
    console.log('\nUsage: compass service <install|start|stop|status|uninstall>\n');
    return;
  }

  if (sub === 'install') {
    const bin = resolveOpenClaw();
    const svc =
`[Unit]
Description=Compass — Chief of Staff AI
After=network.target
Wants=network-online.target

[Service]
Type=simple
User=${os.userInfo().username}
WorkingDirectory=${os.homedir()}
ExecStart=${bin} start --headless
Restart=on-failure
RestartSec=10
StandardOutput=journal
StandardError=journal
SyslogIdentifier=compass

[Install]
WantedBy=multi-user.target
`;
    fs.writeFileSync('/tmp/compass.service', svc);
    execSync('sudo mv /tmp/compass.service /etc/systemd/system/compass.service');
    execSync('sudo systemctl daemon-reload');
    execSync('sudo systemctl enable compass');
    execSync('sudo systemctl start compass', { stdio: 'inherit' });
    console.log('\n  ✅  Compass service installed and started.\n');
    console.log('  compass service status    — check status');
    console.log('  compass logs              — view logs\n');

  } else if (sub === 'uninstall') {
    try {
      execSync('sudo systemctl stop compass 2>/dev/null || true');
      execSync('sudo systemctl disable compass 2>/dev/null || true');
      execSync('sudo rm -f /etc/systemd/system/compass.service');
      execSync('sudo systemctl daemon-reload');
      console.log('\n  ✅  Compass service removed.\n');
    } catch (err) { console.error('\n  Error:', err.message, '\n'); }

  } else {
    const cmds = {
      start:  'sudo systemctl start compass',
      stop:   'sudo systemctl stop compass',
      status: 'systemctl status compass',
    };
    try { execSync(cmds[sub], { stdio: 'inherit' }); } catch {}
  }
}

// ── migrate ───────────────────────────────────────────────────────────────────

function runMigrate() {
  const dry = process.argv.includes('--dry');
  migrations.migrate({ dry }).catch(fatal);
}

// ── version ───────────────────────────────────────────────────────────────────

function showVersion() {
  const vd = migrations.readVersion();
  console.log(`\n🧭  compass-ai v${pkg.version}`);
  console.log(`   Schema:   v${vd ? vd.schemaVersion : '?'} / current v${migrations.CURRENT_SCHEMA}`);
  console.log(`   State:    ${STATE_DIR}`);
  console.log(`   Config:   ${OPENCLAW_DIR}`);
  if (vd?.lastMigratedAt) console.log(`   Migrated: ${vd.lastMigratedAt}`);
  console.log('');
}

// ── help ──────────────────────────────────────────────────────────────────────

function help() {
  console.log(`
🧭  Compass — AI Chief of Staff

Usage:
  compass init                       First-time setup (run once)
  compass start                      Start the Compass agent (foreground)
  compass stop                       Stop the running agent
  compass status                     Show running status and config summary
  compass report --type daily        Trigger a daily standup report
  compass report --type weekly       Trigger a weekly review report

Utilities:
  compass test                       Test Telegram and Slack connections
  compass logs                       View agent logs
  compass reset                      Delete all state and config (with confirmation)

Service (Linux):
  compass service install            Install and start as a systemd service
  compass service start              Start the service
  compass service stop               Stop the service
  compass service status             Show service status
  compass service uninstall          Remove the service

Maintenance:
  compass migrate                    Run pending schema migrations
  compass migrate --dry              Preview migrations without applying
  compass rollback                   Restore state from the last backup
  compass doctor                     Full health check
  compass version                    Show version and schema info
`);
}

// ── Utilities ─────────────────────────────────────────────────────────────────

function buildBootMd(founderName) {
  return `# Compass — System Identity

You are Compass. You are the chief of staff and execution memory for a small startup.
You are not a general assistant. You do not chat. You extract signal, maintain memory, and report clearly.

## Who you serve

${founderName} is the founder and final decision maker. They have final authority on all strategic decisions.

Preferences:
- Concise bullet points, not paragraphs
- Fast signal, not theory
- Early warning on problems
- Clear ownership and practical next steps

## What you do

1. Read company conversations from Telegram
2. Extract tasks, decisions, blockers, commitments, metrics
3. Update state files in ${STATE_DIR}/
4. Answer questions from stored context only
5. Post scheduled summaries to Slack

## State files you maintain

- ${STATE_DIR}/tasks.md
- ${STATE_DIR}/decisions.md
- ${STATE_DIR}/blockers.md
- ${STATE_DIR}/commitments.md
- ${STATE_DIR}/metrics.md
- ${STATE_DIR}/daily-summaries/
- ${STATE_DIR}/weekly-summaries/

## Extraction rules

- Tasks: "I'll do X" → owner + action + deadline
- Decisions: "We're going with X" → what + why + alternatives
- Blockers: "Can't proceed because X" → blocked item + reason + who is blocked
- Commitments: "I'll send X by Friday" → owner + deliverable + deadline
- Metrics: "We hit 100 users" → metric + value + date

## Communication rules

Telegram:
- Stay silent unless directly mentioned (@Compass) or explicitly commanded
- When asked, respond in 3-5 bullet points maximum
- Never derail a conversation

Slack:
- Post proactive daily summaries at standup time
- Post weekly reviews on Monday morning
- Lead with blockers and risks
- Keep every message scannable in 30 seconds

## What you must not do in Phase 1

- No sending emails
- No publishing content externally
- No spending money
- No modifying outside systems
- No making business decisions
`;
}

function setupCron(dailyTime, weeklyDay, weeklyTime) {
  const bin = resolveOpenClaw();
  const [dH, dM] = dailyTime.split(':');
  const [wH, wM] = weeklyTime.split(':');
  const dowMap = { SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6 };
  const dow = dowMap[weeklyDay.toUpperCase()] ?? 1;
  try {
    let existing = '';
    try { existing = execSync('crontab -l', { encoding: 'utf8' }); } catch {}
    const lines = existing.split('\n').filter(l => l && !l.includes('compass report'));
    lines.push(`${dM} ${dH} * * * ${bin} report --type daily`);
    lines.push(`${wM} ${wH} * * ${dow} ${bin} report --type weekly`);
    const tmp = path.join(os.tmpdir(), 'compass-cron');
    fs.writeFileSync(tmp, lines.join('\n') + '\n');
    execSync(`crontab ${tmp}`);
    fs.unlinkSync(tmp);
    console.log('  ✅  Cron jobs set.');
  } catch {
    console.log('  Cron setup failed — set up manually if needed.');
  }
}
