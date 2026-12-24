# Architecture decision records

An ADR records why a significant technical choice was made, so a later reader does not have to reconstruct the reasoning from commits. Each record is one Markdown file in this directory, named `NNNN-short-title.md` and built from [the template](TEMPLATE.md).

## Records

| ID | Title | Date | Status |
|---|---|---|---|
| H0 | [Runtime, provider and orchestration boundaries](agent-runtime.md) | 2026-12-24 | Accepted for the first development series |

H0 predates the template and uses its own section order (Decision, Measured provider comparison, Implementation gates). Its meaning is not changed by the template; it can be reshaped into the template's headings when it is next revised.

Decisions that span both Haxo Agent and the portable skills stack are recorded once, in `coordination/decisions/` in the shared workspace, and linked from here.

## How a decision is recorded

1. The Architect and the engineer who owns the affected component agree the decision. An ADR is never approved by the person writing it down.
2. The record is written from the template with the status set to `Accepted`.
3. A decision that replaces an earlier one names it: the old record's status becomes `Superseded by ADR NNNN`.
4. The record links to the code, tests or measurements that implement or support it. A measurement belongs in the record only if the command that produced it is written next to it.

## Status values

| Status | Meaning |
|---|---|
| `Proposed` | Under discussion. Nothing in the codebase depends on it yet. |
| `Accepted` | Agreed by the Architect and the component owner. Work may depend on it. |
| `Superseded by ADR NNNN` | Replaced. Kept for history. |
| `Deprecated` | Withdrawn without a replacement. |
