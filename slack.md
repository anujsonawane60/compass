# Compass + Slack

Slack is where Compass reports. It posts daily standups and weekly reviews automatically on schedule, and can post on demand when triggered from Telegram or the command line.

---

## 1. Create a Slack app and get a bot token

You need a Slack bot token before running `compass init`.

**Steps:**

1. Go to [api.slack.com/apps](https://api.slack.com/apps)
2. Click **Create New App** → **From scratch**
3. Name it `Compass`, select your workspace → **Create App**
4. In the left sidebar, go to **OAuth & Permissions**
5. Scroll to **Bot Token Scopes** and add these scopes:

   | Scope | Why |
   |---|---|
   | `chat:write` | Post messages to channels |
   | `chat:write.public` | Post to channels the bot hasn't joined |
   | `channels:read` | Read channel info |

6. Scroll up and click **Install to Workspace** → **Allow**
7. Copy the **Bot User OAuth Token** — it starts with `xoxb-`:
   ```
   xoxb-xxxxxxxxxxxx-xxxxxxxxxxxxx-xxxxxxxxxxxxxxxxxxxxxxxx
   ```

---

## 2. Add the bot to your channel

1. Open the Slack channel where Compass should post (e.g. `#standup`)
2. Click the channel name → **Integrations** → **Add apps**
3. Search for `Compass` → **Add**

Or type in the channel:
```
/invite @Compass
```

---

## 3. Link Slack to Compass

During `compass init`:

```
Slack bot token (starts with xoxb-): xoxb-123456789012-...
Slack report channel [#standup]: #standup
```

This writes to `~/.openclaw/channels.json`:

```json
{
  "slack": {
    "enabled": true,
    "token": "xoxb-xxxxxxxxxxxx-xxxxxxxxxxxxx-xxxxxxxx",
    "reportChannel": "#standup"
  }
}
```

**Verify the connection works:**
```bash
compass test
```

Output shows:
```
Slack... ✅  workspace: YourCompany, bot: B0123456789
```

---

## 4. How Compass posts to Slack

### Daily standup

Posted every day at your configured time (default: 09:00).

**Format:**
```
*Compass Daily — Mon 12 May 2026*

*Priorities today*
• Build API authentication — Ravi (due 15 May) 🔴 high
• Update landing page copy — Priya (due 14 May)
• Fix payment webhook — Dev (due 13 May)

*Blockers*
• API keys from vendor — blocking Ravi on auth (2 days old)

*Recent wins*
• Decided to use Stripe for payments (yesterday)
• Onboarding flow completed — Priya

*Watch*
• Commitment: Ravi to send API docs by today
• Landing page task stale for 3 days
```

Rules:
- Maximum 15 lines
- Leads with blockers if any exist
- Only shows in-progress or high priority tasks
- Flags any commitment due within 48 hours

---

### Weekly review

Posted every Monday at your configured time (default: 08:00).

**Format:**
```
*Compass Weekly — Week of 12 May 2026*

*Progress*
• API authentication — completed (Ravi)
• Payment webhook — completed (Dev)
• Landing page copy — completed (Priya)

*Decisions made*
• Chose Stripe over Paddle for payments (cost + API quality)
• Moved to weekly deploys instead of daily

*Misses*
• API docs commitment (Ravi) — 2 days overdue

*Metrics movement*
• Users: 142 → 189 (+33%)
• MRR: $2,400 → $2,900 (+20%)

*Open blockers*
• Vendor API keys — 9 days old 🔴

*Next priorities*
• Launch beta invite flow
• Fix mobile responsiveness
• Reach out to 10 pilot customers
```

Rules:
- Maximum 25 lines
- Emphasizes changes, not noise
- Flags overdue commitments clearly
- Calls out repeated or old blockers explicitly

---

## 5. Scheduled reports

Reports are scheduled by cron on Linux during `compass init`.

To view your current schedule:
```bash
crontab -l
```

Example output:
```
0 9 * * * /usr/local/bin/compass report --type daily
0 8 * * 1 /usr/local/bin/compass report --type weekly
```

To change the schedule, re-run:
```bash
compass init
```

Enter the new times when prompted. Existing cron jobs are replaced.

---

## 6. Trigger reports on demand

From the command line:
```bash
compass report --type daily
compass report --type weekly
```

From Telegram:
```
@Compass daily summary
@Compass weekly review
```

Reports are posted to your configured Slack channel and also saved locally:
```
~/.openclaw/compass/state/daily-summaries/2026-05-12.md
~/.openclaw/compass/state/weekly-summaries/2026-05-12.md
```

---

## 7. How Compass manages report data

### What it reads

When generating a report, Compass reads these files in order:

| File | Used in |
|---|---|
| `state/tasks.md` | Daily + Weekly |
| `state/blockers.md` | Daily + Weekly |
| `state/commitments.md` | Daily + Weekly |
| `state/metrics.md` | Weekly only |
| `state/decisions.md` | Weekly only |

### What it writes

After posting, it saves a copy:
```
state/daily-summaries/YYYY-MM-DD.md
state/weekly-summaries/YYYY-MM-DD.md
```

These are your history. Compass never deletes them automatically.

### What it does not do

- Does not clear state files after reporting
- Does not mark tasks as done automatically
- Does not modify the source data — read only during reporting

---

## 8. Changing your Slack channel

To post to a different channel, re-run setup:
```bash
compass init
```

Enter the new channel name when prompted. All state files are preserved.

Alternatively, edit `~/.openclaw/channels.json` directly:
```json
{
  "slack": {
    "reportChannel": "#new-channel"
  }
}
```

Then restart Compass:
```bash
compass stop
compass start
```

---

## 9. Troubleshooting

| Problem | Fix |
|---|---|
| `compass test` shows Slack ❌ | Token is wrong or expired — regenerate in Slack app settings |
| Bot not posting to channel | Make sure bot is added to the channel (`/invite @Compass`) |
| `missing_scope` error | Add `chat:write` scope in Slack app OAuth settings, reinstall app |
| Reports not posting on schedule | Run `crontab -l` to check; verify `compass status` shows running |
| Posts going to wrong channel | Check `reportChannel` in `~/.openclaw/channels.json` |
| Token revoked | Go to api.slack.com → your app → OAuth → reinstall and copy new token |

---

## 10. What Compass will not do in Slack

- Will not read messages from Slack (output only)
- Will not post to channels it hasn't been invited to
- Will not post more than the scheduled reports unless triggered
- Will not delete or edit past messages
- Will not DM individual users
