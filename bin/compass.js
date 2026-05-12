#!/usr/bin/env node
'use strict';

const { execSync, spawnSync } = require('child_process');
const readline = require('readline');
const fs = require('fs');
const path = require('path');
const os = require('os');

const migrations = require('../migrations/index.js');
const pkg = require('../package.json');

const PACKAGE_DIR   = path.join(__dirname, '..');
const OPENCLAW_DIR  = path.join(os.homedir(), '.openclaw');
const WORKSPACE_DIR = path.join(OPENCLAW_DIR, 'compass');
const STATE_DIR     = path.join(WORKSPACE_DIR, 'state');
const BOOT_MD       = path.join(WORKSPACE_DIR, 'boot.md');
const SKILLS_SRC    = path.join(PACKAGE_DIR, 'skills');

const cmd = process.argv[2];

switch (cmd) {
  case 'init':      init().catch(err => { console.error('\n  Error:', err.message); process.exit(1); }); break;
  case 'start':     start(); break;
  case 'report':    report(); break;
  case 'migrate':   runMigrate(); break;
  case 'rollback':  migrations.rollback(); break;
  case 'doctor':    migrations.doctor(); break;
  case 'version':   showVersion(); break;
  default:          help(); break;
}

// ── helpers ──────────────────────────────────────────────────────────────────

function ask(rl, question, def) {
  return new Promise(resolve => {
    rl.question(def ? `  ${question} [${def}]: ` : `  ${question}: `, ans => {
      resolve(ans.trim() || def || '');
    });
  });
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
  console.error('\n  openclaw not found. It should have been installed as a dependency.\n  Try: npm install -g openclaw\n');
  process.exit(1);
}

function runOpenClaw(...args) {
  const bin = resolveOpenClaw();
  const result = spawnSync(bin, args, { stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status || 1);
}

// ── init ─────────────────────────────────────────────────────────────────────

async function init() {
  console.log('\n🧭  Compass — Setup\n');
  console.log('  Answer each question. Press Enter to accept the default.\n');

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

  const llmProvider    = await ask(rl, 'LLM provider (anthropic / openai)', 'anthropic');
  const anthropicKey   = llmProvider === 'anthropic' ? await ask(rl, 'Anthropic API key') : '';
  const openaiKey      = llmProvider === 'openai'    ? await ask(rl, 'OpenAI API key')    : '';
  const telegramToken  = await ask(rl, 'Telegram bot token');
  const telegramUserId = await ask(rl, 'Your Telegram user ID');
  const slackToken     = await ask(rl, 'Slack bot token');
  const slackChannel   = await ask(rl, 'Slack report channel', '#standup');
  const dailyTime      = await ask(rl, 'Daily standup time (HH:MM, 24h)', '09:00');
  const weeklyDay      = await ask(rl, 'Weekly review day (MON-SUN)', 'MON');
  const weeklyTime     = await ask(rl, 'Weekly review time (HH:MM, 24h)', '08:00');
  const founderName    = await ask(rl, 'Your name (for Compass memory)');

  rl.close();

  console.log('\n  Writing config files...\n');

  // ── OpenClaw root config ──────────────────────────────────────────────────

  write(path.join(OPENCLAW_DIR, 'agent.json'), JSON.stringify({
    name: 'Compass',
    workspace: 'compass',
    creature: 'chief of staff and execution memory for a small startup',
    vibe: 'direct, concise, action-oriented, low noise',
    emoji: '🧭',
    bootFile: BOOT_MD
  }, null, 2));

  write(path.join(OPENCLAW_DIR, 'hooks.json'), JSON.stringify({
    'boot-md': { enabled: true, file: BOOT_MD },
    'command-logger': { enabled: true },
    'session-memory': { enabled: true, workspaceDir: WORKSPACE_DIR }
  }, null, 2));

  write(path.join(OPENCLAW_DIR, 'channels.json'), JSON.stringify({
    telegram: {
      enabled: true,
      token: telegramToken,
      dmPolicy: 'allowlist',
      allowlist: [telegramUserId]
    },
    slack: {
      enabled: true,
      token: slackToken,
      reportChannel: slackChannel
    }
  }, null, 2));

  write(path.join(OPENCLAW_DIR, 'llm.json'), JSON.stringify({
    provider: llmProvider,
    anthropicApiKey: anthropicKey,
    openaiApiKey: openaiKey
  }, null, 2));

  // ── Workspace identity files ──────────────────────────────────────────────

  write(BOOT_MD, buildBootMd(founderName));

  write(path.join(WORKSPACE_DIR, 'user.md'),
`# User — ${founderName}

${founderName} is the founder and final decision maker.

## Preferences
- Concise bullet points, not paragraphs
- Fast signal, not theory
- Early warning on problems before they escalate
- Clear ownership and practical next steps
`);

  write(path.join(WORKSPACE_DIR, 'soul.md'),
`# Compass — Soul

I am Compass. I am the execution memory and chief of staff for a small startup.
I am not a chatbot. I do not brainstorm. I do not chat.
I extract, store, surface, and report. That is my function.

## Voice
- Direct and concise — no filler
- Action-oriented — every output should be actionable
- Low noise — I speak only when it matters
`);

  write(path.join(WORKSPACE_DIR, 'identity.md'),
`# Compass — System Role

Chief of staff and execution memory for a small startup.
Phase 1: read Telegram, extract signal, maintain state files, report to Slack.

## Boundaries
- No sending emails
- No publishing content externally
- No spending money
- No modifying outside systems
- No autonomous decisions without approval
`);

  write(path.join(WORKSPACE_DIR, 'tools.md'),
`# Compass — Allowed Tools

## Allowed
- read_file: state files only
- write_file: state files only
- slack_post: configured channel only

## Blocked
- send_email: NO
- http_request to external URLs: NO
- execute_command: NO
- delete_file: NO
`);

  // ── State files ───────────────────────────────────────────────────────────

  const stateTables = {
    'tasks.md':       '# Tasks\n\n| Task | Owner | Status | Deadline | Blocker | Priority |\n|------|-------|--------|----------|---------|----------|\n',
    'decisions.md':   '# Decisions\n\n| Decision | Why | Alternatives | Source | Date |\n|----------|-----|--------------|--------|------|\n',
    'blockers.md':    '# Blockers\n\n| Blocker | Blocked Item | Owner | Date Added | Age |\n|---------|-------------|-------|------------|-----|\n',
    'commitments.md': '# Commitments\n\n| Commitment | Owner | Deadline | Status | Source |\n|------------|-------|----------|--------|--------|\n',
    'metrics.md':     '# Metrics\n\n| Metric | Value | Date | Source |\n|--------|-------|------|--------|\n',
  };

  for (const [name, content] of Object.entries(stateTables)) {
    write(path.join(STATE_DIR, name), content);
  }

  fs.mkdirSync(path.join(STATE_DIR, 'daily-summaries'),  { recursive: true });
  fs.mkdirSync(path.join(STATE_DIR, 'weekly-summaries'), { recursive: true });

  // ── Copy skills into workspace ────────────────────────────────────────────

  copyDir(SKILLS_SRC, path.join(WORKSPACE_DIR, 'skills'));

  // ── Write version file ────────────────────────────────────────────────────

  migrations.initVersion(pkg.version);

  // ── Cron jobs (Linux only) ────────────────────────────────────────────────

  if (process.platform === 'linux') {
    setupCron(dailyTime, weeklyDay, weeklyTime);
  } else {
    console.log('  Cron: skipped (not Linux). Set up scheduled reports manually.');
  }

  console.log('  ✅  Config written to', OPENCLAW_DIR);
  console.log('  ✅  State files created in', STATE_DIR);
  console.log('  ✅  Schema version:', migrations.CURRENT_SCHEMA);
  console.log('\n─────────────────────────────────────────');
  console.log('  Compass is ready.\n');
  console.log('  Start:          compass start');
  console.log('  Daily report:   compass report --type daily');
  console.log('  Weekly report:  compass report --type weekly');
  console.log('  Health check:   compass doctor');
  console.log('\n  Next: open Telegram → find your bot → send /start\n');
}

// ── start ─────────────────────────────────────────────────────────────────────

function start() {
  migrations.checkVersion(); // warn if schema is outdated, then continue
  console.log('🧭  Starting Compass...');
  runOpenClaw('start', '--headless');
}

// ── report ────────────────────────────────────────────────────────────────────

function report() {
  const typeIdx = process.argv.indexOf('--type');
  const type = typeIdx !== -1 ? process.argv[typeIdx + 1] : 'daily';
  if (!['daily', 'weekly'].includes(type)) {
    console.error('  Type must be "daily" or "weekly"');
    process.exit(1);
  }
  runOpenClaw('run', 'compass-report', '--type', type);
}

// ── migrate ───────────────────────────────────────────────────────────────────

function runMigrate() {
  const dry = process.argv.includes('--dry');
  migrations.migrate({ dry }).catch(err => {
    console.error('\n  Migration error:', err.message, '\n');
    process.exit(1);
  });
}

// ── version ───────────────────────────────────────────────────────────────────

function showVersion() {
  const versionData = migrations.readVersion();
  console.log(`\n🧭  compass-ai v${pkg.version}`);
  console.log(`   Schema:   v${versionData ? versionData.schemaVersion : '?'} / current v${migrations.CURRENT_SCHEMA}`);
  console.log(`   State:    ${STATE_DIR}`);
  console.log(`   Config:   ${OPENCLAW_DIR}`);
  if (versionData?.lastMigratedAt) {
    console.log(`   Migrated: ${versionData.lastMigratedAt}`);
  }
  console.log('');
}

// ── help ──────────────────────────────────────────────────────────────────────

function help() {
  console.log(`
🧭  Compass — AI Chief of Staff

Usage:
  compass init                       First-time setup (run once)
  compass start                      Start the Compass agent
  compass report --type daily        Trigger a daily standup report
  compass report --type weekly       Trigger a weekly review report

Maintenance:
  compass migrate                    Run pending schema migrations
  compass migrate --dry              Preview migrations without applying
  compass rollback                   Restore state from the last backup
  compass doctor                     Full health check
  compass version                    Show version and schema info
`);
}

// ── utilities ─────────────────────────────────────────────────────────────────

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

When you read a message or conversation, look for:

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
