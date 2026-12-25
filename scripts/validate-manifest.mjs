import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const BLOCKED_KEYS = new Set(["__proto__", "prototype", "constructor"]);
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

function isPlainRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function findUnsafeKey(value, path = "$") {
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
      const hit = findUnsafeKey(value[key], `${path}.${key}`);
      if (hit) return hit;
    }
  }
  return null;
}

function validateUrlString(raw, label, { allowRelative = false } = {}) {
  const errors = [];
  if (typeof raw !== "string" || !raw.trim()) {
    errors.push(`${label} must be a non-empty string.`);
    return errors;
  }
  if (allowRelative && !raw.includes("://")) {
    if (raw.includes("?") || raw.includes("#")) {
      errors.push(`${label} must not contain query strings or fragments.`);
    }
    return errors;
  }
  let url;
  try {
    url = new URL(raw);
  } catch {
    errors.push(`${label} is not a valid URL: ${raw}`);
    return errors;
  }
  if (url.protocol !== "https:" && !(url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname))) {
    errors.push(`${label} must use HTTPS outside local loopback development: ${raw}`);
  }
  if (url.username || url.password || url.search || url.hash) {
    errors.push(`${label} must not contain credentials, query strings, or fragments: ${raw}`);
  }
  return errors;
}

export function validateManifestObject(manifest) {
  const errors = [];
  const unsafe = findUnsafeKey(manifest);
  if (unsafe) {
    return { valid: false, brand: null, networkCount: 0, allowedPeers: [], errors: [unsafe] };
  }
  if (!isPlainRecord(manifest)) {
    return {
      valid: false,
      brand: null,
      networkCount: 0,
      allowedPeers: [],
      errors: ["Manifest root must be a JSON object."],
    };
  }

  if (typeof manifest.brand !== "string" || !manifest.brand.trim()) {
    errors.push("Manifest must include a non-empty string 'brand'.");
  }

  if (!Array.isArray(manifest.networks) || manifest.networks.length === 0) {
    errors.push("Manifest must include a non-empty 'networks' array.");
  } else {
    manifest.networks.forEach((net, index) => {
      if (!isPlainRecord(net)) {
        errors.push(`networks[${index}] must be an object.`);
        return;
      }
      if (typeof net.name !== "string" || !net.name.trim()) {
        errors.push(`networks[${index}] must include a non-empty 'name'.`);
      }
      if (typeof net.front_man !== "string" || !net.front_man.trim()) {
        errors.push(`networks[${index}] must include a non-empty 'front_man'.`);
      }
      if (net.hocon !== undefined && (typeof net.hocon !== "string" || !net.hocon.trim())) {
        errors.push(`networks[${index}].hocon must be a non-empty string when provided.`);
      }
    });
  }

  const allowedPeers = [];
  if (manifest.allowed_peers !== undefined) {
    if (!Array.isArray(manifest.allowed_peers)) {
      errors.push("Manifest 'allowed_peers' must be an array when provided.");
    } else {
      manifest.allowed_peers.forEach((peer, index) => {
        if (typeof peer !== "string") {
          errors.push(`allowed_peers[${index}] must be a string.`);
          return;
        }
        allowedPeers.push(peer);
        errors.push(...validateUrlString(peer, `allowed_peers[${index}]`));
      });
    }
  }

  if (manifest.linking !== undefined) {
    if (!isPlainRecord(manifest.linking)) {
      errors.push("Manifest 'linking' must be an object when provided.");
    } else {
      if (Array.isArray(manifest.linking.exports)) {
        manifest.linking.exports.forEach((exp, index) => {
          if (isPlainRecord(exp) && exp.url !== undefined) {
            errors.push(...validateUrlString(exp.url, `linking.exports[${index}].url`, { allowRelative: true }));
          }
        });
      }
      if (Array.isArray(manifest.linking.imports)) {
        manifest.linking.imports.forEach((imp, index) => {
          if (typeof imp === "string") {
            errors.push(...validateUrlString(imp, `linking.imports[${index}]`));
          } else if (isPlainRecord(imp) && imp.url !== undefined) {
            errors.push(...validateUrlString(imp.url, `linking.imports[${index}].url`));
          }
        });
      }
    }
  }

  return {
    valid: errors.length === 0,
    brand: typeof manifest.brand === "string" ? manifest.brand : null,
    networkCount: Array.isArray(manifest.networks) ? manifest.networks.length : 0,
    allowedPeers,
    errors,
  };
}

export function validateManifestFile(targetPath) {
  const resolved = resolve(targetPath);
  let manifestPath = resolved;
  try {
    if (statSync(resolved).isDirectory()) {
      manifestPath = resolve(resolved, "agent-manifest.json");
    }
  } catch {
    return {
      valid: false,
      path: manifestPath,
      brand: null,
      networkCount: 0,
      allowedPeers: [],
      errors: [`Path does not exist: ${manifestPath}`],
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch (error) {
    return {
      valid: false,
      path: manifestPath,
      brand: null,
      networkCount: 0,
      allowedPeers: [],
      errors: [`Could not parse JSON at ${manifestPath}: ${error instanceof Error ? error.message : String(error)}`],
    };
  }

  return { path: manifestPath, ...validateManifestObject(parsed) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const target = process.argv[2] || "apps/trustmesh-site/public/agent-manifest.json";
  const result = validateManifestFile(target);
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.valid ? 0 : 1);
}
