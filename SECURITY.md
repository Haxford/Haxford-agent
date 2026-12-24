# Security policy

## Reporting a vulnerability

Report security issues privately through [GitHub security advisories](https://github.com/Haxford/Haxford-agent/security/advisories/new) rather than a public issue.

Include:

- the haxford version (`~/.local/share/haxford/version` records what the installer installed),
- a minimal reproduction,
- the affected page or code path.

## What haxford does and does not protect

- [Security](docs/security.md) covers the trust model, where credentials may live, untrusted content and the network traffic haxford generates.
- [Permissions](docs/permissions.md) covers the rule engine that gates every tool action.
- [`SECURITY_AUDIT.md`](SECURITY_AUDIT.md) records the audit of the permission engine, secrets handling, tool path safety, session integrity, extension and MCP surface, and the agent loop, with a regression test per fixed finding.

haxford runs as a single process with the permissions of the user who launched it. It has no sandbox, container or filesystem jail. Work in `build` or `plan` mode when reading untrusted material.
