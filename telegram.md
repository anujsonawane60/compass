# Compass + Telegram

Telegram is where Compass listens. It reads your team's conversations, extracts operational signal, and stores it in state files. It stays silent unless you mention it directly.

---

## 1. Create your Telegram bot

You need a bot token before running `compass init`.

**Steps:**

1. Open Telegram and search for **@BotFather**
2. Send: `/newbot`
3. Choose a name: e.g. `Compass`
4. Choose a username: e.g. `my_compass_bot` (must end in `bot`)
5. BotFather replies with your token:
   ```
   123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ
   ```
6. Copy this token — you will paste it during `compass init`

**Get your personal Telegram user ID:**

1. Search for **@userinfobot** on Telegram
2. Send any message
3. It replies with your numeric user ID:
   ```
   Id: 987654321
   ```
4. Copy this number — needed for the allowlist in `compass init`

---

## 2. Link Telegram to Compass

During `compass init`:

```
Telegram bot token (from @BotFather): 123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ
Your Telegram user ID (from @userinfobot): 987654321
Additional user IDs (comma-separated, or Enter to skip): 111222333, 444555666
```

The additional IDs field lets you add co-founders or team members. Only users on this allowlist can send commands to Compass. Everyone else is ignored.

This writes to `~/.openclaw/channels.json`:

```json
{
  "telegram": {
    "enabled": true,
    "token": "123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ",
    "dmPolicy": "allowlist",
    "allowlist": ["987654321", "111222333", "444555666"]
  }
}
```

---

## 3. Pair your bot

After `compass start` or `compass service install`:

1. Open Telegram
2. Search for your bot by username (e.g. `@my_compass_bot`)
3. Send: `/start`
4. Send: `hi`
5. Compass should respond

**Verify the connection works:**
```bash
compass test
```

Output shows:
```
Telegram... ✅  bot: @my_compass_bot
```

---

## 4. How Compass behaves in Telegram

### Silent by default

Compass does not respond to every message. It reads conversations passively. It only responds when:
- You mention it directly: `@Compass`
- You send it a direct message (DM)

This means it will not interrupt or derail your team's conversations.

### In group chats

Add your bot to any Telegram group. Compass will:
- Read all messages silently
- Store nothing unless you trigger extraction
- Respond only when directly mentioned

To add the bot to a group: open the group → Add Members → search your bot name.

### In direct messages

Sending a DM to the bot always gets a response. Useful for quick private queries.

---

## 5. Commands you can send

All commands start with `@Compass` in a group, or just the message text in a DM.

### Query state files

```
@Compass what's blocked?
```
Returns all open blockers from `blockers.md`.

```
@Compass who owns the landing page?
```
Searches `tasks.md` for matching tasks.

```
@Compass what did we decide about the API?
```
Searches `decisions.md`.

```
@Compass show this week's metrics
```
Reads `metrics.md`.

```
@Compass what are the top priorities?
```
Returns high-priority tasks from `tasks.md`.

### Extract signal from a conversation

```
@Compass extract from this conversation
```

Compass reads the recent messages in the conversation and extracts:
- Tasks → written to `tasks.md`
- Decisions → written to `decisions.md`
- Blockers → written to `blockers.md`
- Commitments → written to `commitments.md`
- Metrics → written to `metrics.md`

It replies with a summary:
```
Extracted from #product-team 2026-05-12:
- 3 tasks
- 1 decision
- 2 blockers
- 1 commitment
```

### Trigger a report

```
@Compass daily summary
@Compass weekly review
```

Compass generates and posts the report to Slack immediately.

---

## 6. How Compass extracts data

When you ask Compass to extract, it reads the conversation and looks for these patterns:

| Signal | Pattern examples | Written to |
|---|---|---|
| **Task** | "I'll finish X", "Can you do X by Y?" | `tasks.md` |
| **Decision** | "We're going with X", "Decided to do X" | `decisions.md` |
| **Blocker** | "Can't proceed because X", "Stuck on X" | `blockers.md` |
| **Commitment** | "I'll send X by Friday", "Will have X ready by Y" | `commitments.md` |
| **Metric** | "We hit 100 users", "Revenue is X this month" | `metrics.md` |

Compass does not invent items. If something is ambiguous, it asks a clarifying question rather than guessing.

---

## 7. How data is stored

All extracted data lives in plain markdown files on your server:

```
~/.openclaw/compass/state/
├── tasks.md          ← every task extracted from Telegram
├── decisions.md      ← every decision logged
├── blockers.md       ← open blockers with age tracking
├── commitments.md    ← commitments with deadlines
└── metrics.md        ← key metrics over time
```

**Example entry in tasks.md after extraction:**

```markdown
- **Task**: Finish API authentication
  **Owner**: Ravi
  **Status**: todo
  **Deadline**: 2026-05-15
  **Blocker**: none
  **Priority**: high
  **Source**: #engineering 2026-05-12
```

Compass never deletes entries automatically. You manage the files directly — edit, archive, or clear them as needed.

---

## 8. Adding team members later

If you need to add a new Telegram user ID after initial setup, re-run init:

```bash
compass init
```

Enter the new team member's user ID in the "Additional user IDs" field. All existing state files are preserved — only config is overwritten.

---

## 9. Troubleshooting

| Problem | Fix |
|---|---|
| Bot not responding after `/start` | Wait 10 seconds and try again; check `compass status` |
| Bot responds to `/start` but not commands | Make sure you're on the allowlist — check `channels.json` |
| Compass not extracting from group | Make sure bot is added to the group as a member |
| `compass test` shows Telegram ❌ | Token is wrong — re-run `compass init` with correct token |
| Bot went offline | Run `compass service status` or `compass status` |

---

## 10. What Compass will not do in Telegram

- Will not send unsolicited messages
- Will not post to channels it wasn't added to
- Will not read messages from users not on the allowlist
- Will not make decisions on your behalf
- Will not modify any external systems
