# Security Policy — Paymos Excalidraw Architecture Library (`excalidraw-paymos`)

## Supported Versions

| Version | Supported |
|---|---|
| `1.x` | Yes |

## Reporting a Vulnerability

Please report suspected security issues privately to **security@paymos.io**.

Include:
- Affected library release or commit SHA
- Clear reproduction steps or affected file path
- Potential impact and any suggested remediation

Please do not open public GitHub issues for undisclosed security vulnerabilities. For general integration support, contact **support@paymos.io** or review https://paymos.io/docs/overview.

## Security & Supply-Chain Posture

- **Static, data-only Excalidraw v2 library artifact:** `paymos-payment-flows.excalidrawlib` is pure Excalidraw v2 JSON (`type: "excalidrawlib"`, `version: 2`) containing only geometric primitives (`rectangle`, `arrow`, `text`) with `link: null` and zero embedded scripts, external resources, or network calls.
- **Zero runtime npm dependencies:** `scripts/generate.mjs` and `tests/validate.test.mjs` use only Node.js built-in modules (`node:crypto`, `node:fs`, `node:path`, `node:test`, `node:assert/strict`) for deterministic, auditable builds.
- **Zero credentials or real keys:** All diagrams and documentation use only symbolic key prefixes (`pk_live_*`, `pk_test_*`, `rk_live_*`, `rk_test_*`) and never embed real merchant credentials, webhook secrets, or production identifiers.
- **Accurate security architecture guidance:** Diagrams explicitly model fail-closed `X-Webhook-Signature` verification (300-second replay window, constant-time HMAC-SHA256 across rotation digests, `event_id` idempotency), canonical `HMAC-SHA256` request signing (`X-Request-Timestamp` + empty-body `""` rule), and RFC 9457 `ProblemDetails` error handling.
