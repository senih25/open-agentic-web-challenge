import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { validateManifestFile, validateManifestObject } from "../../../scripts/validate-manifest.mjs";

const root = process.cwd();

describe("TrustMesh standalone manifest validator (#15)", () => {
  it("accepts committed partner manifest, valid minimal fixture, and built site manifests when present", () => {
    const partnerConfig = validateManifestFile(resolve(root, "config/networks/partner-agent-manifest.json"));
    expect(partnerConfig.valid).toBe(true);
    expect(partnerConfig.errors).toEqual([]);

    const minimal = validateManifestFile(resolve(root, "packages/conformance/fixtures/valid-minimal-manifest.json"));
    expect(minimal.valid).toBe(true);
    expect(minimal.errors).toEqual([]);

    for (const builtRel of [
      "apps/trustmesh-site/public/agent-manifest.json",
      "apps/partner-demo-site/public/agent-manifest.json",
    ]) {
      const builtPath = resolve(root, builtRel);
      if (existsSync(builtPath)) {
        const res = validateManifestFile(builtPath);
        expect(res.valid).toBe(true);
        expect(res.errors).toEqual([]);
      }
    }
  });

  it("rejects non-loopback HTTP peer URLs and missing front_man fixtures", () => {
    const httpPeer = validateManifestFile(
      resolve(root, "packages/conformance/fixtures/invalid-http-peer-manifest.json"),
    );
    expect(httpPeer.valid).toBe(false);
    expect(httpPeer.errors.some((e: string) => e.toLowerCase().includes("https"))).toBe(true);

    const missingFrontMan = validateManifestFile(
      resolve(root, "packages/conformance/fixtures/invalid-missing-frontman-manifest.json"),
    );
    expect(missingFrontMan.valid).toBe(false);
    expect(missingFrontMan.errors.some((e: string) => e.toLowerCase().includes("front_man"))).toBe(true);
  });

  it("rejects credentialed/query/fragment URLs and prototype-pollution keys", () => {
    const badUrl = validateManifestObject({
      brand: "Bad URL",
      networks: [{ name: "net", front_man: "agent", hocon: "./net.json" }],
      allowed_peers: ["https://user:pass@partner.example/path?q=1#frag"],
    });
    expect(badUrl.valid).toBe(false);
    expect(badUrl.errors.length).toBeGreaterThan(0);

    const proto = validateManifestObject(
      JSON.parse('{"brand":"Proto","networks":[{"name":"net","front_man":"agent"}],"__proto__":{"x":1}}'),
    );
    expect(proto.valid).toBe(false);
    expect(proto.errors.some((e: string) => e.toLowerCase().includes("unsafe"))).toBe(true);
  });

  it("runs as a CLI exiting 0 on valid manifests and 1 on invalid fixtures", () => {
    const validOut = execFileSync(
      process.execPath,
      [resolve(root, "scripts/validate-manifest.mjs"), resolve(root, "packages/conformance/fixtures/valid-minimal-manifest.json")],
      { encoding: "utf8" },
    );
    expect(JSON.parse(validOut).valid).toBe(true);

    expect(() =>
      execFileSync(
        process.execPath,
        [resolve(root, "scripts/validate-manifest.mjs"), resolve(root, "packages/conformance/fixtures/invalid-http-peer-manifest.json")],
        { encoding: "utf8" },
      ),
    ).toThrow();
  });
});
