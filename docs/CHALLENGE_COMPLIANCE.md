# Challenge Compliance Matrix

## Normative baseline

- Challenge: Open Agentic Web Challenge.
- Submission period: 11 November 2026 – 11 January 2027, 08:00 Pacific Time (16:00 UTC).
- Normative profile: MVP Profile 0.2, 6 November 2026.
- Pinned upstream commit: `fd872b9221aeb8ff762b75a5badbf84b23c133cc`.
- Exact source file: `spec/pinned/worldwide_agentic_web_mvp_spec.md`.
- SHA-256: `5d12f6f7a6fe50cb34aebd4258af3e8ff6bd81f286e4ade232b8c9b3583f222a`.
- The moving 18 November 2026 Profile 0.3 document is not substituted for the challenge-start baseline.

## Evidence-based status

| ID | Requirement | Current evidence | Status |
|---|---|---|---|
| C-01 | Public agent-site manifest and resolved network JSON | Both HTTPS origins publish their public manifest, resolved network, links and runtime assets. `npm run test:public` validates both origins, CORS, caller peer URL, bridge manifest and exact caller-origin allowlist. | Verified |
| C-02 | Browser runtime parses and executes graph in a normal browser | Verified live on `https://trustmesh-agentic-web.pages.dev` -> `https://trustmesh-open-housing-guide.pages.dev` using a real local model (`qwen2.5:3b` via Ollama loopback proxy) with Playwright. Public visitors supply their own key (BYOK) or local OpenAI-compatible proxy. | Verified (BYOK / local proxy) |
| C-03 | UI permits user/agent interaction | Both production UIs load in Chrome with accessible controls (`Ask the site assistant`, skip link, focus-visible, WCAG 2.2 AA contrast) and completed a live model-backed chat + handoff run. | Verified |
| C-04 | Peer network loads and runs in caller browser | Verified live cross-origin invocation from `https://trustmesh-agentic-web.pages.dev` to `https://trustmesh-open-housing-guide.pages.dev` with Playwright + `qwen2.5:3b`, returning partner read-only guidance synthesis. | Verified (BYOK / local proxy) |
| C-05 | Peer consent, private-context filtering and per-hop policy | Verified live with Playwright: Stage 1 origin-discovery consent (`Allow`), Stage 2 field-level disclosure (`service_category` + `region` shared, `request_summary` withheld), partner read-only response synthesis, and redacted peer receipt (`RETURNED`, payload/receipt/response SHA-256 digests). Covered by `consent.test.ts`, `profile-0.2-peer-consent.test.ts`, and `adversarial-delegation.test.ts`. | Verified |
| C-06 | MCP baseline and same-site registered actions | Local loopback `McpClient` JSON-RPC 2.0 / SSE / error / auth-header-isolation test suite passes (`packages/web-runtime/tests/profile-0.2-mcp.test.ts`). Same-site actions are tested in `profile-0.2-actions.test.ts`. External third-party SaaS MCP server remains out of scope for static hosting. | Verified (loopback baseline) |
| C-07 | Invalid networks rejected before model invocation | Upstream-derived network builder/validator plus standalone `scripts/validate-manifest.mjs`, positive/negative fixtures (`packages/conformance/fixtures/`), and `packages/conformance/tests/manifest-validator.test.ts`. | Verified |
| C-08 | Third-party SDK/API/data permissions and licenses | Apache-2.0 license, NOTICE, and `docs/UPSTREAM_PROVENANCE.md` are present; `npm audit --audit-level=high` reported 0 vulnerabilities. | Verified for repo & runtime |
| C-09 | Original work and meaningful post-start changes documented | TrustMesh-specific delegation gateway, `@trustmesh/receipts` offline verifier + UI, `tests/security/adversarial-delegation.test.ts`, two-origin bridge integration, WCAG 2.2 AA polish (TrustMesh and Open Housing Guide Lighthouse Accessibility 100 / Best Practices 100 / SEO 100), and developer guide are in Git history. | Verified |
| C-10 | Public HTTPS site available during judging | Both Cloudflare Pages production deployments serve HTTP 200 over HTTPS and pass `npm run test:public`. Long-term uptime monitoring during judging remains an operational consideration. | Verified (live HTTPS) |
| C-11 | English project description and testing instructions | English `README.md`, `docs/DEVELOPER_GUIDE.md`, `docs/DEMO_RUNBOOK.md`, `docs/DEPLOYMENT.md`, and `docs/DEVPOST_SUBMISSION.md` with public judge URLs, BYOK instructions, and offline receipt verifier steps. | Verified |
| C-12 | Public YouTube video under 2 minutes with entrant explanation | Must be personally recorded by the entrant, uploaded and checked after publication. | User action required |
| C-13 | Screenshots and media rights audit | Four clean live screenshots captured (`01-stage1-origin-discovery-consent.png`..`04-live-peer-receipt.png`, stored locally in `submission-assets/`) and media-rights inventory documented in `docs/DEVPOST_SUBMISSION.md`. | Verified (local assets) |
| C-14 | Devpost registration and submission before deadline | Requires the entrant's account confirmation and final submission action. | User action required |

## Verified checks summary

- TypeScript project checks (`npm run typecheck`): PASS (`delegation-gateway`, `receipts`, `tsconfig.app.json`).
- Unit, receipt, MCP, conformance, and adversarial security tests (`npm test`): PASS.
- Two-origin local conformance (`npm run test:two-origin`): PASS.
- Standalone manifest validation (`npm run validate:manifest`): PASS for both TrustMesh and Open Housing Guide manifests.
- Production Vite builds (`npm run build`): PASS for both sites.
- Live two-origin Playwright run (`https://trustmesh-agentic-web.pages.dev` -> `https://trustmesh-open-housing-guide.pages.dev` with local `qwen2.5:3b` via Ollama loopback proxy): PASS (Stage 1 Allow, Stage 2 selective disclosure, partner read-only synthesis, redacted `RETURNED` receipt).
- TrustMesh (desktop) and Open Housing Guide (mobile) Lighthouse audits: Accessibility 100 / Best Practices 100 / SEO 100.

## Profile 0.2 implementation notes

- Both public sites publish `agent-manifest.json`, resolved network definitions, `links.json`, `robots.txt`, and `llms.txt` with CORS for cross-origin discovery.
- Network representation preserves the Neuro SAN data model; JSON is a valid serialization of HOCON.
- Remote peer artifacts are fetched and validated from an independent HTTPS origin.
- `McpClient` JSON-RPC 2.0, SSE, error handling, and per-server auth header isolation are verified against a local loopback mock MCP server.
- Local site actions register purpose, input schema and effect; state-changing actions require a confirmation callback.
- Private context (`sly_data`, cookies, provider keys) is deny-by-default across peer boundaries.
- Unknown write outcomes must never be independently retried by the browser runtime.
- The deterministic browser mock is restricted to loopback-only builds and is not used on public pages.
