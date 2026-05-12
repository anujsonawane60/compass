# Compass

**Compass** is an AI chief of staff for startups. It listens to your Telegram conversations, extracts tasks, decisions, blockers, and commitments, stores them in structured files, and posts clear summaries to Slack — automatically.

Compass is not a chatbot. It is your execution memory and reporting layer.

Built on [OpenClaw](https://openclaw.ai).

---

## What Compass does

| Capability | Detail |
|---|---|
| Listens to Telegram | Reads group and DM conversations passively |
| Extracts signal | Tasks, decisions, blockers, commitments, metrics |
| Maintains memory | Writes structured state to local files |
| Answers questions | Responds when mentioned directly (`@Compass`) |
| Posts to Slack | Daily standups and weekly reviews on schedule |
| Stays quiet | Silent unless mentioned or scheduled |

---

## Prerequisites

| Requirement | Detail |
|---|---|
| Linux (Ubuntu 20.04+ / Debian 11+) | Cron scheduling requires Linux |
| Node.js 18 or higher | Runtime |
| A Telegram bot token | From [@BotFather](https://t.me/BotFather) on Telegram |
| Your Telegram user ID | From [@userinfobot](https://t.me/userinfobot) on Telegram |
| A Slack bot token | From your Slack app settings (starts with `xoxb-`) |
| An LLM API key | Anthropic or OpenAI |

---

## Installation

```bash
npm install -g compass-ai
```

This installs the `compass` CLI and automatically installs OpenClaw as a dependency.

---

## Setup (run once)

```bash
compass init
```

You will be asked:

```
LLM provider (anthropic / openai) [anthropic]:
Anthropic API key:
Telegram bot token:
Your Telegram user ID:
Slack bot token:
Slack report channel [#standup]:
Daily standup time (HH:MM, 24h) [09:00]:
Weekly review day (MON-SUN) [MON]:
Weekly review time (HH:MM, 24h) [08:00]:
Your name (for Compass memory):
```

Press Enter to accept any default shown in brackets.

**What `compass init` creates on your machine:**

```
~/.openclaw/
├── agent.json          ← Compass identity
├── hooks.json          ← boot, logger, session memory
├── channels.json       ← Telegram + Slack connection
├── llm.json            ← your LLM provider and key
└── compass/
    ├── boot.md         ← Compass system prompt (generated from your answers)
    ├── user.md         ← your profile and preferences
    ├── soul.md         ← Compass personality
    ├── identity.md     ← Compass role definition
    ├── tools.md        ← allowed tools
    ├── skills/         ← extract and report skills
    └── state/
        ├── tasks.md
        ├── decisions.md
        ├── blockers.md
        ├── commitments.md
        ├── metrics.md
        ├── daily-summaries/
        └── weekly-summaries/
```

On Linux, cron jobs are configured automatically for daily and weekly reports.

---

## Start

```bash
compass start
```

Compass connects to Telegram and Slack and runs in the foreground. To run it as a background service, use a process manager like `pm2` or `systemd`.

---

## Commands

```bash
compass init                      # First-time setup
compass start                     # Start the agent
compass report --type daily       # Trigger a daily standup report now
compass report --type weekly      # Trigger a weekly review report now
compass                           # Show help
```

---

## Using Compass in Telegram

Compass is silent by default. Mention it directly to interact:

```
@Compass what's blocked?
@Compass who owns the landing page?
@Compass what did we decide about the API?
@Compass show this week's metrics
@Compass extract from this conversation
```

---

## Slack reports

Compass posts automatically on your configured schedule:

- **Daily standup** — every day at your configured time
- **Weekly review** — every Monday (or your configured day) morning

To trigger a report immediately:

```bash
compass report --type daily
compass report --type weekly
```

---

## State files

All extracted information is stored as plain markdown files in `~/.openclaw/compass/state/`. You can read, edit, or back them up like any file.

| File | What it stores |
|---|---|
| `tasks.md` | Active tasks with owner, status, deadline, priority |
| `decisions.md` | Decision log with what, why, alternatives |
| `blockers.md` | Open blockers with age tracking |
| `commitments.md` | Commitments and deadlines |
| `metrics.md` | Key metrics log |

---

## Re-running setup

`compass init` is safe to re-run. It overwrites existing config with your new answers.

```bash
compass init
```

---

## Updating

```bash
npm install -g compass-ai@latest
```

---

## Troubleshooting

| Problem | Fix |
|---|---|
| `compass: command not found` | Run `npm install -g compass-ai` again |
| Telegram bot not responding | Send `/start` to your bot first, then `hi` |
| Slack not posting | Verify your `SLACK_BOT_TOKEN` and that the bot is added to the channel |
| Cron not firing | Run `crontab -l` to verify entries; check server timezone |
| OpenClaw not found after install | Run `npm install -g openclaw` manually |

---

## What Compass will not do (Phase 1)

- No sending emails
- No publishing content externally
- No spending money
- No modifying outside systems
- No autonomous decisions without your approval

---

## License

MIT
