import { describe, expect, it } from "vitest";
import {
  approvePeerRequest,
  canonicalJson,
  createDisclosureReceipt,
  preparePeerRequest,
  sha256Hex,
} from "../../delegation-gateway/src/index.ts";
import type { DisclosureField } from "../../delegation-gateway/src/index.ts";
import { verifyReceiptJson, verifyReceiptObject } from "../src/index.ts";

const fields: DisclosureField[] = [
  {
    path: "service.category",
    label: "Service category",
    purpose: "Route to the right public service",
    dataClass: "public",
    required: true,
  },
  {
    path: "contact.email",
    label: "Email address",
    purpose: "Optional reply address",
    dataClass: "personal",
    required: false,
  },
];

async function makeDisclosureReceipt() {
  const request = await preparePeerRequest({
    peerNetworkUrl: "https://partner.example/benefits_guide",
    purpose: "Find relevant public service guidance.",
    agentName: "benefits_guide",
    capabilityName: "find_public_guidance",
    effect: "read",
    manifestDigest: "a".repeat(64),
    schemaVersion: "request.v1",
    payload: {
      service: { category: "housing" },
      contact: { email: "person@example.test" },
    },
    fields,
  });
  const approved = await approvePeerRequest(request, [
    { path: "service.category", share: true },
    { path: "contact.email", share: false },
  ]);
  return createDisclosureReceipt({
    decision: approved.decision,
    fields,
    purpose: request.purpose,
    approved: true,
  });
}

async function makePeerConsentReceipt() {
  const unsigned = {
    version: 1,
    receiptId: "11111111-1111-4111-8111-111111111111",
    kind: "peer-disclosure",
    decision: "approved",
    peerLabel: "Open Housing Guide",
    peerOrigin: "https://partner.example",
    peerNetworkUrl: "https://partner.example/open_housing_guide",
    networkName: "open_housing_guide",
    purpose: "Search sample housing guidance.",
    manifestDigest: "b".repeat(64),
    networkDigest: "c".repeat(64),
    payloadDigest: "d".repeat(64),
    fields: [
      {
        path: "service_category",
        label: "service category",
        dataClass: "public",
        disposition: "shared",
      },
      {
        path: "request_summary",
        label: "request summary",
        dataClass: "personal",
        disposition: "withheld",
      },
    ],
    sharedPaths: ["service_category"],
    withheldPaths: ["request_summary"],
    timestamp: "2026-12-25T00:00:00.000Z",
    privacyNote: "Contains field names and digests only. Raw request values are not stored in this receipt.",
  };
  const receiptDigest = await sha256Hex(canonicalJson(unsigned as never));
  return { ...unsigned, receiptDigest };
}

describe("offline receipt verifier (@trustmesh/receipts)", () => {
  it("verifies a standalone DisclosureReceipt and reports trust-boundary note", async () => {
    const receipt = await makeDisclosureReceipt();
    const result = await verifyReceiptJson(JSON.stringify(receipt));

    expect(result.valid).toBe(true);
    expect(result.kind).toBe("disclosure-receipt");
    expect(result.wrappedPeerResult).toBe(false);
    expect(result.errors).toEqual([]);
    expect(result.summary).toEqual({
      decision: "approved",
      peerOrigin: "https://partner.example",
      timestamp: receipt.timestamp,
      sharedCount: 1,
      withheldCount: 1,
    });
    expect(result.trustBoundaryNote.toLowerCase()).toContain("integrity");
    expect(result.trustBoundaryNote.toLowerCase()).toContain("not");
  });

  it("verifies an exported { disclosureReceipt, peerResult } bundle", async () => {
    const peerReceipt = await makePeerConsentReceipt();
    const bundle = {
      disclosureReceipt: peerReceipt,
      peerResult: {
        outcome: "returned",
        responseDigest: "e".repeat(64),
        recordedAt: "2026-12-25T00:00:05.000Z",
        note: "Separate peer-result evidence.",
      },
    };
    const result = await verifyReceiptJson(JSON.stringify(bundle));

    expect(result.valid).toBe(true);
    expect(result.kind).toBe("peer-disclosure");
    expect(result.wrappedPeerResult).toBe(true);
    expect(result.summary?.sharedCount).toBe(1);
    expect(result.summary?.withheldCount).toBe(1);
  });

  it("detects field tampering and array reordering", async () => {
    const receipt = await makeDisclosureReceipt();

    const tamperedDecision = { ...receipt, decision: "rejected" as const };
    const r1 = await verifyReceiptObject(tamperedDecision);
    expect(r1.valid).toBe(false);
    expect(r1.errors.some((e) => e.toLowerCase().includes("digest"))).toBe(true);

    const reorderedFields = { ...receipt, fields: [...receipt.fields].reverse() };
    const r2 = await verifyReceiptObject(reorderedFields);
    expect(r2.valid).toBe(false);
    expect(r2.errors.some((e) => e.toLowerCase().includes("digest"))).toBe(true);
  });

  it("rejects malformed JSON, missing required fields, and prototype-pollution keys", async () => {
    const badJson = await verifyReceiptJson("{not-json");
    expect(badJson.valid).toBe(false);
    expect(badJson.errors.length).toBeGreaterThan(0);

    const missingFields = await verifyReceiptJson(JSON.stringify({ version: 1, receiptDigest: "a".repeat(64) }));
    expect(missingFields.valid).toBe(false);

    const protoJson = '{"version":1,"__proto__":{"polluted":true},"receiptDigest":"' + "a".repeat(64) + '"}';
    const protoResult = await verifyReceiptJson(protoJson);
    expect(protoResult.valid).toBe(false);
    expect(protoResult.errors.some((e) => e.toLowerCase().includes("unsafe"))).toBe(true);
  });
});
