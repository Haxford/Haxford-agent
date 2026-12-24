# Contributing to haxford

Issues and pull requests are welcome. This page covers setup, the checks a change must pass, and how a change is documented.

[`AGENTS.md`](AGENTS.md) is the convention contract and stays the authority on rules. It is not repeated here.

## Setup

Requires [Bun](https://bun.sh) 1.2 or newer.

```bash
git clone https://github.com/Haxford/Haxford-agent.git
cd Haxford-agent
bun install
bun run dev "explain src/index.ts"   # run the CLI from source
```

## Checks

Run these from the repository root:

```bash
bun test                              # the whole suite
bun test tests/permission.test.ts     # one file
bun test -t "compound"                # tests whose name matches a regular expression
bun run typecheck                     # tsc --noEmit; must pass before any change is complete
bun run compile                       # build the standalone ./haxford binary
```

`bun run typecheck` must pass with no errors. A change that adds a dependency also lists the dependency and the reason for it in its description, as `AGENTS.md` rule 2 requires.

Tests live in `tests/`, one file per area, and use `bun test`. [Testing](docs/development/testing.md) explains how the suite is organized and how to keep a test isolated from your own configuration.

## Boundaries

`AGENTS.md` assigns every source directory to an owner and freezes `src/types/`. A change that needs a frozen contract changed describes the needed change in its description instead of editing the contract.

## Documenting a change

- **Behavior changed:** update the page that documents it. [The documentation index](docs/index.md) lists every page by feature.
- **A significant choice made:** add an architecture decision record in [`docs/decisions/`](docs/decisions/README.md). A record is written once the Architect and the owner of the affected component have agreed the decision.
- **A user-visible fix or feature:** add a line under `Unreleased` in [CHANGELOG.md](CHANGELOG.md).

## Describing a change

A useful description lets a reviewer reproduce the result without asking. It names:

- the files changed and the reason for the change,
- the checks run and their results,
- what was not tested.

## Tests and live models

Tests must pass without a network connection or a paid model call. Use a fake provider, an injected `fetch`, or a temporary directory for anything a test reads or writes. See [Security](docs/security.md) before running haxford in `auto` mode against an unfamiliar checkout.

## Reporting a security issue

Do not open a public issue for a vulnerability. [SECURITY.md](SECURITY.md) explains how to report one privately.
