# TrustMesh — Devpost Submission Package

Ready-to-paste English submission copy for the Cognizant Open Agentic Web Challenge.

## Elevator Pitch

TrustMesh adds two-stage, origin-aware consent, SHA-256 payload-bound field disclosure, and verifiable offline receipts to independent Profile 0.2 agentic websites—so cross-site AI agents collaborate without leaking your private context.

## Problem & Inspiration

Open agentic websites let browser-run AI assistants discover and call independent peer agent networks across origins. Without explicit boundaries, a caller could forward private conversation context, cookies, or over-broad user fields to an unreviewed third-party site. TrustMesh was built to make cross-origin agent collaboration transparent, inspectable, and user-controlled at every hop.

## What It Does

- **Two-Stage Cross-Origin Consent:** Stage 1 asks the visitor before contacting a new peer origin; Stage 2 lets the visitor toggle every individual field (`public`, `personal`, `sensitive`) after inspecting the exact destination, purpose, manifest digest, and network digest.
- **Approval-Bound Payload Projection:** Only explicitly approved fields are projected into the peer payload; `sly_data`, cookies, and provider keys remain strictly local.
- **Redacted Disclosure Receipts & Offline Verifier:** Every handoff produces a redacted SHA-256 receipt (field names, dispositions, and digests—never raw values). Visitors can export and verify receipts offline in the browser or via `@trustmesh/receipts`.
- **Independent Read-Only Partner:** Open Housing Guide runs on a separate Cloudflare Pages origin and exposes only a read-only bridge over fictional housing guidance data.

## How We Built It

- **Browser Runtime & Networks:** Adapted Apache-2.0 Cognizant Agentic Web / `nsDeploy` runtime (`packages/web-runtime/`) with HOCON-compiled Profile 0.2 networks (`config/networks/`).
- **Delegation Gateway (`packages/delegation-gateway/`):** Canonical JSON serialization, SHA-256 payload binding, single-use consent nonces (`OneUseConsentStore`), prototype-pollution guards, and 8 KB payload limits.
- **Offline Receipt Verifier (`packages/receipts/`):** Reuses canonical SHA-256 hashing to verify standalone `DisclosureReceipt` objects and exported `{ disclosureReceipt, peerResult }` bundles with an explicit trust-boundary note.
- **Conformance & Security Testing:** Standalone manifest validator (`scripts/validate-manifest.mjs`), conformance fixtures (`packages/conformance/`), loopback MCP client tests, two-origin E2E check, and adversarial security tests (`tests/security/adversarial-delegation.test.ts`).

## Challenges & Security Boundaries

- **Separating Discovery from Disclosure:** Validating a peer's manifest and network before showing the field-level consent dialog prevents blind approval of unverified payloads.
- **Honest Trust Boundaries:** Offline receipt verification proves local integrity against tampering of the recorded receipt fields—it does not claim publisher identity or cryptographic non-repudiation.
- **Static Browser Hosting (BYOK):** Because both sites are static Cloudflare Pages apps, visitors supply their own OpenAI-compatible API key or local proxy (e.g., Ollama loopback) in Settings.

## Accomplishments & Verified Checks

- **Live Two-Origin Handoff:** Verified on `https://trustmesh-agentic-web.pages.dev` -> `https://trustmesh-open-housing-guide.pages.dev` with a real local model (`qwen2.5:3b` via Ollama loopback proxy) in Playwright: Stage 1 `Allow`, Stage 2 selective disclosure (`service_category` + `region` shared, `request_summary` withheld), partner synthesis, and `RETURNED` receipt with payload/receipt/response SHA-256 digests.
- **Lighthouse Audit:** Both TrustMesh (desktop) and Open Housing Guide (mobile) achieved 100 Accessibility, 100 Best Practices, and 100 SEO.
- **Automated Gate (`npm run check`):** TypeScript checks, unit/MCP/receipt/conformance/adversarial-security tests, two-origin conformance, and production builds for both sites all pass with 0 errors.

## Judge Testing Instructions

1. Open **TrustMesh**: `https://trustmesh-agentic-web.pages.dev/` (and inspect the independent partner at `https://trustmesh-open-housing-guide.pages.dev/`).
2. **Local Preview (No API Key Needed for Consent/Receipt Demo):** Use the interactive "Your request. Your rules." panel to prepare a request, toggle individual fields, approve or reject, and download the receipt JSON.
3. **Offline Receipt Verification:** Scroll to "Your disclosure receipt" -> "Verify receipt JSON offline", upload or paste any downloaded receipt JSON, and click "Verify receipt integrity".
4. **Live Cross-Origin Agent Handoff (BYOK):** Open Settings in "Ask TrustMesh to coordinate a task", enter an OpenAI-compatible API key (or local Ollama proxy), and ask for housing guidance in Izmir. Approve Stage 1 (origin discovery) and Stage 2 (field-level disclosure) to observe the live cross-origin call and redacted `RETURNED` receipt.

## Media & Rights Inventory

- Four live browser screenshots captured locally in `submission-assets/`:
  1. `01-stage1-origin-discovery-consent.png`
  2. `02-stage2-field-disclosure-dialog.png`
  3. `03-live-partner-response.png`
  4. `04-live-peer-receipt.png`
- All UI copy, icons, and diagrams are original or inline SVG; upstream Apache-2.0 notices are preserved in `LICENSE`, `NOTICE`, and `docs/UPSTREAM_PROVENANCE.md`.

## Known Limitations

- Public static deployments require a visitor-supplied AI provider key (BYOK) or local OpenAI-compatible proxy; no server-side LLM key is hosted.
- `McpClient` is verified against a local loopback mock MCP server; external third-party SaaS MCP servers require CORS support and are out of scope for static hosting.
- Demo datasets are fictional sample records and do not assess real eligibility or submit official applications.
