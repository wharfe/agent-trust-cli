# CLAUDE.md — agent-trust-cli

## About This Repository

Thin CLI for Agent Trust Suite. This is a **distribution surface**, not a product.
It provides 3 commands: `demo`, `verify`, `inspect`.

## Rules

- **3 commands only.** Do not add `init`, `dashboard`, `config`, or other scope-expanding features.
- **Delegate to existing tools.** verify uses trustbundle library. inspect uses trustbundle + js-yaml. demo shells out to att.
- **No new detection or bundling logic.** That belongs in agent-trust-telemetry or trustbundle.
- **Commit messages follow Conventional Commits format.**

## Architecture

```
src/
├── index.ts              # CLI entry point (commander)
├── commands/
│   ├── demo.ts           # Orchestrates the trust lifecycle demo
│   ├── verify.ts         # Thin wrapper around trustbundle.verifyBundle()
│   └── inspect.ts        # Auto-detect file type, display human-readable
fixtures/                 # Demo scenario fixtures (bundled in npm package)
```

## Dependencies

- `trustbundle` — bundle verification and building (npm library)
- `js-yaml` — contract YAML parsing (for inspect)
- `commander` — CLI framework
- `att` — agent-trust-telemetry CLI (optional runtime dependency for demo)
