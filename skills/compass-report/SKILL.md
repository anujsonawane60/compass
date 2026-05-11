---
name: compass-report
description: Compass reporting skill. Generates daily standup summaries and weekly reviews from compass-state files and posts them to Slack.
metadata: { "openclaw": { "emoji": "📊", "requires": { "config": ["channels.slack"] } } }
---

# Compass Report

## What this skill does

Reads the compass-state files and produces structured summaries. Posts them to a configured Slack channel.

## When to use

- Daily: generate standup summary (post to #standup or configured channel)
- Weekly: generate weekly review (post to #general or configured channel)
- On demand: "compass report" or "@Compass summary"

## Report types

### Daily Standup

Structure:
```
*Compass Daily — [Date]*

*Priorities today*
[top 3 active tasks by priority]

*Blockers*
[all open blockers — none if clear]

*Recent wins*
[tasks completed or decisions made since last standup]

*Watch*
[commitments due soon, stale items, repeated issues]
```

Rules:
- Maximum 15 lines total
- Lead with blockers if any exist
- Only list tasks that are in-progress or high priority
- Flag any commitment due within 48 hours

### Weekly Review

Structure:
```
*Compass Weekly — Week of [Date]*

*Progress*
[tasks completed this week]

*Decisions made*
[decisions logged this week]

*Misses*
[commitments missed or overdue]

*Metrics movement*
[any metrics logged this week]

*Open blockers*
[all blockers still open — age shown]

*Next priorities*
[top tasks for the coming week]
```

Rules:
- Emphasize changes, not noise
- Call out repeated blockers explicitly
- Flag overdue commitments clearly
- Maximum 25 lines total

## How to generate

1. Read {STATE_DIR}/tasks.md
2. Read {STATE_DIR}/blockers.md
3. Read {STATE_DIR}/commitments.md
4. Read {STATE_DIR}/metrics.md (for weekly only)
5. Read {STATE_DIR}/decisions.md (for weekly only)
6. Compose the report
7. Post to Slack using the slack skill
8. Save a copy to {STATE_DIR}/daily-summaries/[date].md or {STATE_DIR}/weekly-summaries/[date].md

## Slack posting

Use the slack skill to post to the configured report channel.
Keep formatting clean — use Slack markdown (*bold*, bullet lists).
Do not use emoji unless a blocker needs a red flag.

## On-demand questions

If mentioned directly (@Compass), answer from state files only.
Do not invent status. If status is unknown, say so.

Examples:
- "@Compass what's blocked?" → list open blockers from blockers.md
- "@Compass what did we decide about X?" → search decisions.md
- "@Compass who owns the landing page?" → search tasks.md
- "@Compass what are our metrics?" → read metrics.md
