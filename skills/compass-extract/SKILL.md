---
name: compass-extract
description: Compass signal extractor. Reads a Telegram conversation and extracts tasks, decisions, blockers, commitments, and metrics into the compass-state files.
metadata: { "openclaw": { "emoji": "🧭" } }
---

# Compass Extract

## What this skill does

Reads raw Telegram conversation text and extracts operational signal into structured state files.

## When to use

- After receiving a batch of Telegram messages
- When asked "extract from this conversation"
- Automatically on new Telegram message batches (when configured)

## Inputs

- `conversation`: raw text of the Telegram messages to process
- `channel`: which Telegram channel/group the messages came from
- `date`: date of the conversation (ISO format)

## Extraction targets

### Tasks
Pattern: someone commits to doing something
- "I'll finish X" → task
- "Can you do X by Y?" + acceptance → task
- "We need to X before Z" → task
Format to write:
```
- **Task**: [action]
  **Owner**: [name]
  **Status**: todo
  **Deadline**: [date or none]
  **Blocker**: none
  **Priority**: [high/medium/low based on urgency signals]
  **Source**: [channel] [date]
```

### Decisions
Pattern: a choice is made between options
- "We're going with X"
- "Decided to X instead of Y"
- "Let's do X" with agreement
Format to write:
```
- **Decision**: [what was decided]
  **Why**: [reason given, or "not stated"]
  **Alternatives**: [other options mentioned, or "none mentioned"]
  **Source**: [channel] [date]
  **Date**: [date]
```

### Blockers
Pattern: something is preventing progress
- "Can't do X because Y"
- "Stuck on X"
- "Waiting on X before we can Y"
Format to write:
```
- **Blocker**: [what is blocked] — [reason]
  **Affects**: [task or person]
  **Raised**: [date]
  **Age**: 0 days
  **Status**: open
```

### Commitments
Pattern: a promise with a deadline
- "I'll send X by Friday"
- "Will have X ready by [date]"
Format to write:
```
- **Commitment**: [what was promised]
  **Owner**: [who promised it]
  **Deadline**: [date]
  **Status**: pending
  **Source**: [channel] [date]
```

### Metrics
Pattern: a number or status update about the business
- "We hit 100 users"
- "Revenue is X"
- "Conversion rate dropped to Y"
Format to write:
```
- **Metric**: [metric name]
  **Value**: [value]
  **Date**: [date]
  **Source**: [who reported it]
```

## Output

After extraction, append new items to the appropriate state files:
- Tasks → {STATE_DIR}/tasks.md
- Decisions → {STATE_DIR}/decisions.md
- Blockers → {STATE_DIR}/blockers.md
- Commitments → {STATE_DIR}/commitments.md
- Metrics → {STATE_DIR}/metrics.md

Then respond with a brief extraction summary:
```
Extracted from [channel] [date]:
- [N] tasks
- [N] decisions
- [N] blockers
- [N] commitments
- [N] metrics
```

List only the items found. Skip categories with zero extractions.

## Rules

- Do not invent items that are not clearly stated
- If ambiguous, note it as a question rather than inventing an answer
- Do not duplicate items already in state files
- Flag stale blockers (>2 days old) with a note
