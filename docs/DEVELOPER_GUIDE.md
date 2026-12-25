# TrustMesh Developer Guide

This guide explains how to author, validate, and test a Profile 0.2 agentic website or partner network using the TrustMesh conformance toolkit and delegation-gateway primitives.

## 1. Standalone Manifest Validator

Validate any `agent-manifest.json` (or a directory containing one) before publishing:

```powershell
npm run validate:manifest apps/trustmesh-site/public/agent-manifest.json
npm run validate:manifest apps/partner-demo-site/public/agent-manifest.json
```

The validator (`scripts/validate-manifest.mjs`) outputs a JSON summary and exits `0` on success or `1` on failure. It checks:

- Required `brand` and non-empty `networks[]` entries (`name`, `front_man`, optional `hocon`).
- `allowed_peers` and `linking` URLs use HTTPS outside local loopback (`localhost`, `127.0.0.1`, `[::1]`).
- Rejection of URL credentials, query strings, and fragments.
- Rejection of prototype-pollution keys (`__proto__`, `constructor`, `prototype`).

Reference fixtures live in `packages/conformance/fixtures/`:

- `valid-minimal-manifest.json` — minimal valid Profile 0.2 manifest.
- `invalid-http-peer-manifest.json` — rejected for non-loopback `http://` peer origin.
- `invalid-missing-frontman-manifest.json` — rejected for missing `front_man`.

## 2. Minimal Partner Quickstart

1. Start from `packages/conformance/fixtures/valid-minimal-manifest.json`.
2. Define a read-only HOCON network in `config/networks/` with an explicit `front_man` and bounded tools.
3. Publish CORS headers (`Access-Control-Allow-Origin`) on the partner's manifest, resolved network JSON, `links.json`, and `bridge/` assets, allowlisting only the expected caller origin (`_headers` in `apps/partner-demo-site/public/`).
4. Run `npm run validate:manifest <your-manifest>` and `npm run test:two-origin` to verify cross-origin discovery and bridge isolation.

## 3. Normative Baseline (MVP Profile 0.2)

TrustMesh pins **MVP Profile 0.2 (6 November 2026)** in `spec/pinned/worldwide_agentic_web_mvp_spec.md` (SHA-256: `5d12f6f7a6fe50cb34aebd4258af3e8ff6bd81f286e4ade232b8c9b3583f222a`). The moving Profile 0.3 draft is not substituted for the challenge-start baseline.

## 4. Two-Stage Consent & Least-Privilege Boundaries

- **Stage 1 (Origin discovery):** Before fetching or invoking a remote peer network, the caller runtime asks the visitor to approve contacting that specific peer origin.
- **Stage 2 (Field-level disclosure):** After validating the remote manifest and network, the caller projects only explicitly approved fields into the peer payload (`packages/delegation-gateway/src/payload-projection.ts`), binds the decision to a single-use nonce and SHA-256 `payloadDigest`, and keeps `sly_data`, cookies, and provider credentials strictly local (deny-by-default).
- **Least-privilege CORS & bridge:** Caller manifests list exact `allowed_peers`; partner bridges (`bridge-actions.js`) expose only read-only actions to allowlisted `callerOrigins`.

## 5. Offline Receipt Semantics

`@trustmesh/receipts` (`packages/receipts/src/index.ts`) verifies standalone `DisclosureReceipt` objects and exported `{ disclosureReceipt, peerResult }` bundles offline by recomputing the canonical SHA-256 `receiptDigest` (reusing `canonicalJson` and `sha256Hex` from `packages/delegation-gateway/src/canonical.ts`).

**Trust boundary:** Hash verification confirms local integrity against tampering or reordering of the recorded receipt fields. It does **not** prove publisher identity, remote execution, or cryptographic non-repudiation.

## 6. Upstream Provenance

Cognizant Agentic Web and `nsDeploy`-derived runtime/conformance files retain their Apache-2.0 notices. See [UPSTREAM_PROVENANCE.md](UPSTREAM_PROVENANCE.md) for the full file-level inventory.
