# Changelog

All notable changes to compass-ai are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

---

## [1.2.0] — 2026-05-12

### Added
- `compass stop` — gracefully stop the running agent (PID file or systemd)
- `compass status` — show running state and config summary
- `compass logs` — view agent logs (journalctl if service, foreground guidance otherwise)
- `compass test` — live connection test for Telegram and Slack via their APIs
- `compass reset` — delete all state and config with confirmation prompt
- `compass service install|start|stop|status|uninstall` — full systemd service management
- Input validation in `compass init` — re-prompts on invalid tokens, IDs, API keys
- Multiple Telegram user IDs — team members can be added during init
- Telegram pairing guidance printed after `compass init` completes
- PID file written on `compass start` for process tracking
- `compass start` now warns if schema is outdated before starting

### Fixed
- `openclaw` dependency pinned to `^1.0.0` (was `latest` — unsafe)
- `package.json` files array no longer references non-existent `compass-boot.md`
- Default founder name removed from init (was hardcoded to "Manas")

---

## [1.1.0] — 2026-05-12

### Added
- `compass migrate` — run pending schema migrations with automatic backup
- `compass migrate --dry` — preview migrations without applying changes
- `compass rollback` — restore state from the last backup
- `compass doctor` — full health check (runtime, config, state, connections, cron)
- `compass version` — show package and schema version info
- `migrations/` directory — versioning and migration engine
- `migrations/001-initial.js` — schema v1 baseline
- `version.json` written to workspace after `compass init`
- Backups auto-created before every migration, last 5 kept
- `boot.md` hash tracked in `version.json` to detect user customizations
- Legacy install detection (state files exist but no `version.json`)

---

## [1.0.0] — 2026-05-12

### Added
- Initial release
- `compass init` — interactive setup writing all `~/.openclaw/` config
- `compass start` — start the Compass agent via OpenClaw
- `compass report --type daily|weekly` — trigger Slack reports on demand
- `skills/compass-extract` — Telegram signal extraction skill
- `skills/compass-report` — Slack reporting skill (daily standup + weekly review)
- State files: tasks, decisions, blockers, commitments, metrics
- Cron jobs configured automatically on Linux
