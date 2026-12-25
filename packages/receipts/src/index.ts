import { canonicalJson, sha256Hex } from "../../delegation-gateway/src/canonical.ts";
import type { JsonValue } from "../../delegation-gateway/src/types.ts";

export type ReceiptKind = "disclosure-receipt" | "peer-disclosure" | "unknown";

export interface ReceiptSummary {
  decision: string;
  peerOrigin: string;
  timestamp: string;
  sharedCount: number;
  withheldCount: number;
}

export interface ReceiptVerificationResult {
  valid: boolean;
  kind: ReceiptKind;
  wrappedPeerResult: boolean;
  expectedDigest?: string;
  actualDigest?: string;
  summary?: ReceiptSummary;
  trustBoundaryNote: string;
  errors: string[];
}

export const TRUST_BOUNDARY_NOTE =
  "Hash verification confirms local integrity against tampering of the recorded receipt fields, not publisher identity, remote execution, or cryptographic non-repudiation.";

const BLOCKED_KEYS = new Set(["__proto__", "prototype", "constructor"]);
const HEX_64_RE = /^[a-f0-9]{64}$/;
const VALID_DATA_CLASSES = new Set(["public", "personal", "sensitive"]);
const VALID_DISPOSITIONS = new Set(["shared", "withheld"]);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function findUnsafeKey(value: unknown, path = "$"): string | null {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      const hit = findUnsafeKey(value[i], `${path}[${i}]`);
      if (hit) return hit;
    }
    return null;
  }
  if (value !== null && typeof value === "object") {
    for (const key of Object.getOwnPropertyNames(value)) {
      if (BLOCKED_KEYS.has(key)) {
        return `Unsafe property name "${key}" at ${path}.`;
      }
      const hit = findUnsafeKey((value as Record<string, unknown>)[key], `${path}.${key}`);
      if (hit) return hit;
    }
  }
  return null;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function detectKind(record: Record<string, unknown>): ReceiptKind {
  if (record.kind === "peer-disclosure" && typeof record.receiptId === "string") {
    return "peer-disclosure";
  }
  if (typeof record.requestId === "string" && typeof record.agentName === "string") {
    return "disclosure-receipt";
  }
  return "unknown";
}

function validateReceiptStructure(record: Record<string, unknown>): {
  kind: ReceiptKind;
  errors: string[];
  sharedCount: number;
  withheldCount: number;
} {
  const errors: string[] = [];
  const kind = detectKind(record);

  if (record.version !== 1) {
    errors.push("Receipt version must be 1.");
  }
  if (typeof record.receiptDigest !== "string" || !HEX_64_RE.test(record.receiptDigest)) {
    errors.push("Receipt must include a valid 64-character lowercase SHA-256 receiptDigest.");
  }
  if (typeof record.peerOrigin !== "string") {
    errors.push("Receipt is missing peerOrigin.");
  }
  if (!isNonEmptyString(record.payloadDigest)) {
    errors.push("Receipt is missing payloadDigest.");
  }
  if (!isNonEmptyString(record.timestamp) || !Number.isFinite(Date.parse(record.timestamp))) {
    errors.push("Receipt is missing a valid ISO timestamp.");
  }

  if (kind === "disclosure-receipt") {
    if (!isNonEmptyString(record.requestId)) errors.push("DisclosureReceipt is missing requestId.");
    if (!isNonEmptyString(record.peerNetworkUrl)) errors.push("DisclosureReceipt is missing peerNetworkUrl.");
    if (!isNonEmptyString(record.manifestDigest)) errors.push("DisclosureReceipt is missing manifestDigest.");
    if (!isNonEmptyString(record.agentName)) errors.push("DisclosureReceipt is missing agentName.");
    if (!isNonEmptyString(record.capabilityName)) errors.push("DisclosureReceipt is missing capabilityName.");
    if (!isNonEmptyString(record.schemaVersion)) errors.push("DisclosureReceipt is missing schemaVersion.");
    if (!isNonEmptyString(record.purpose)) errors.push("DisclosureReceipt is missing purpose.");
    if (record.effect !== "read" && record.effect !== "write" && record.effect !== "irreversible") {
      errors.push("DisclosureReceipt has an invalid effect.");
    }
    if (record.decision !== "approved" && record.decision !== "rejected") {
      errors.push("DisclosureReceipt decision must be 'approved' or 'rejected'.");
    }
  } else if (kind === "peer-disclosure") {
    if (!isNonEmptyString(record.receiptId)) errors.push("Peer disclosure receipt is missing receiptId.");
    if (record.decision !== "approved" && record.decision !== "declined") {
      errors.push("Peer disclosure receipt decision must be 'approved' or 'declined'.");
    }
    if (!Array.isArray(record.sharedPaths) || !Array.isArray(record.withheldPaths)) {
      errors.push("Peer disclosure receipt must include sharedPaths and withheldPaths arrays.");
    }
  } else {
    errors.push("Unrecognized receipt format: expected DisclosureReceipt or peer-disclosure receipt.");
  }

  let sharedCount = 0;
  let withheldCount = 0;
  if (!Array.isArray(record.fields)) {
    errors.push("Receipt must include a fields array.");
  } else {
    record.fields.forEach((entry, index) => {
      if (!isPlainRecord(entry)) {
        errors.push(`Receipt fields[${index}] must be an object.`);
        return;
      }
      if (!isNonEmptyString(entry.path)) errors.push(`Receipt fields[${index}] is missing path.`);
      if (!isNonEmptyString(entry.label)) errors.push(`Receipt fields[${index}] is missing label.`);
      if (typeof entry.dataClass !== "string" || !VALID_DATA_CLASSES.has(entry.dataClass)) {
        errors.push(`Receipt fields[${index}] has invalid dataClass.`);
      }
      if (typeof entry.disposition !== "string" || !VALID_DISPOSITIONS.has(entry.disposition)) {
        errors.push(`Receipt fields[${index}] has invalid disposition.`);
      } else if (entry.disposition === "shared") {
        sharedCount += 1;
      } else {
        withheldCount += 1;
      }
    });
  }

  return { kind, errors, sharedCount, withheldCount };
}

/**
 * Verify a parsed receipt object (either a standalone receipt or an exported
 * `{ disclosureReceipt, peerResult }` bundle).
 */
export async function verifyReceiptObject(input: unknown): Promise<ReceiptVerificationResult> {
  const unsafeReason = findUnsafeKey(input);
  if (unsafeReason) {
    return {
      valid: false,
      kind: "unknown",
      wrappedPeerResult: false,
      trustBoundaryNote: TRUST_BOUNDARY_NOTE,
      errors: [unsafeReason],
    };
  }

  if (!isPlainRecord(input)) {
    return {
      valid: false,
      kind: "unknown",
      wrappedPeerResult: false,
      trustBoundaryNote: TRUST_BOUNDARY_NOTE,
      errors: ["Receipt input must be a JSON object."],
    };
  }

  const wrappedPeerResult = isPlainRecord(input.disclosureReceipt);
  const target = wrappedPeerResult ? input.disclosureReceipt : input;
  if (!isPlainRecord(target)) {
    return {
      valid: false,
      kind: "unknown",
      wrappedPeerResult,
      trustBoundaryNote: TRUST_BOUNDARY_NOTE,
      errors: ["Wrapped disclosureReceipt must be a JSON object."],
    };
  }

  const { kind, errors, sharedCount, withheldCount } = validateReceiptStructure(target);
  if (errors.length > 0) {
    return {
      valid: false,
      kind,
      wrappedPeerResult,
      trustBoundaryNote: TRUST_BOUNDARY_NOTE,
      errors,
    };
  }

  const expectedDigest = target.receiptDigest as string;
  const { receiptDigest: _ignored, ...unsigned } = target;
  let actualDigest: string;
  try {
    actualDigest = await sha256Hex(canonicalJson(unsigned as JsonValue));
  } catch (error) {
    return {
      valid: false,
      kind,
      wrappedPeerResult,
      expectedDigest,
      trustBoundaryNote: TRUST_BOUNDARY_NOTE,
      errors: [error instanceof Error ? error.message : "Could not canonicalize receipt."],
    };
  }

  const digestMatches = actualDigest === expectedDigest;
  if (!digestMatches) {
    errors.push("Receipt digest mismatch: fields were modified or reordered after signing.");
  }

  return {
    valid: digestMatches,
    kind,
    wrappedPeerResult,
    expectedDigest,
    actualDigest,
    summary: {
      decision: String(target.decision),
      peerOrigin: String(target.peerOrigin),
      timestamp: String(target.timestamp),
      sharedCount,
      withheldCount,
    },
    trustBoundaryNote: TRUST_BOUNDARY_NOTE,
    errors,
  };
}

/** Parse and verify a raw receipt JSON string offline. */
export async function verifyReceiptJson(rawJson: string): Promise<ReceiptVerificationResult> {
  if (!isNonEmptyString(rawJson)) {
    return {
      valid: false,
      kind: "unknown",
      wrappedPeerResult: false,
      trustBoundaryNote: TRUST_BOUNDARY_NOTE,
      errors: ["Provide a receipt JSON string to verify."],
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (error) {
    return {
      valid: false,
      kind: "unknown",
      wrappedPeerResult: false,
      trustBoundaryNote: TRUST_BOUNDARY_NOTE,
      errors: [`Invalid JSON: ${error instanceof Error ? error.message : "parse error"}`],
    };
  }

  return verifyReceiptObject(parsed);
}
