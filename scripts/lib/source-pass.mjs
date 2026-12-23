// Unreachable-source fallback for the live Source Manifest check.
import { chicagoISO } from "./chicago-date.mjs";
// Live check first. Quote mismatches, 404/410 and never-passed sources always block.
// Fallback (loud warning, re-check every run) only for 403, any 5xx, timeouts, and certificate errors:
//  - t179 safety net (the owner's standing rule): a source that is unreachable (any 5xx, or a timeout) may fall back for
//    90 days from its last pass (was 30).
//  - 403 and certificate errors keep the 30-day limit.
// The real last-pass ("last checked") date is always reported, never refreshed by a fallback.
export const FALLBACK_MAX_DAYS = 30;
export const UNREACHABLE_MAX_DAYS = 90;
export const maxFallbackDays = (kind) => (kind === "timeout" || /^http_5\d\d$/.test(kind) ? UNREACHABLE_MAX_DAYS : FALLBACK_MAX_DAYS);
export const fallbackEndsAt = (lastPassedAt, kind) => { const t = Date.parse(lastPassedAt); return Number.isFinite(t) ? new Date(t + maxFallbackDays(kind) * 864e5).toISOString() : null; };

export function classifyFailure({ status, errorMessage = "", quoteMissing = false } = {}) {
  if (quoteMissing) return { kind: "quote_mismatch", fallbackEligible: false };
  if (status === 404 || status === 410) return { kind: `http_${status}`, fallbackEligible: false };
  const msg = String(errorMessage || "");
  if (/timeout|TimeoutError|aborted/i.test(msg)) return { kind: "timeout", fallbackEligible: true };
  if (/certificate|CERT_|UNABLE_TO_VERIFY|SSL|TLS|local issuer/i.test(msg)) return { kind: "certificate", fallbackEligible: true };
  if (status === 403) return { kind: "http_403", fallbackEligible: true };
  if (typeof status === "number" && status >= 500 && status <= 599) return { kind: `http_${status}`, fallbackEligible: true };
  if (status === "error" || status == null) return { kind: "fetch_error", fallbackEligible: /timeout|certificate|CERT_|UNABLE_TO_VERIFY|SSL|TLS|local issuer|aborted/i.test(msg) };
  if (typeof status === "number" && status !== 200) return { kind: `http_${status}`, fallbackEligible: false };
  return { kind: "ok", fallbackEligible: false };
}

export function lastPassAgeDays(lastPassedAt, now = new Date()) {
  if (!lastPassedAt) return null;
  const t = Date.parse(lastPassedAt);
  if (!Number.isFinite(t)) return null;
  return (now.getTime() - t) / 864e5;
}

export function decideSourceCheck({ status, errorMessage = "", quoteMissing = false, lastPassedAt = null, now = new Date() } = {}) {
  if (!quoteMissing && status === 200) {
    return { outcome: "pass", updateLastPassed: true, warning: null, error: null };
  }
  const fail = classifyFailure({ status, errorMessage, quoteMissing });
  if (!fail.fallbackEligible) {
    const why = fail.kind === "quote_mismatch" ? "quote mismatch"
      : fail.kind === "http_404" || fail.kind === "http_410" ? `${fail.kind.replace("http_", "HTTP ")} (page gone; no fallback)`
      : fail.kind.startsWith("http_") ? fail.kind.replace("http_", "HTTP ")
      : fail.kind;
    return { outcome: "block", updateLastPassed: false, warning: null, error: why, failureKind: fail.kind };
  }
  const age = lastPassAgeDays(lastPassedAt, now);
  if (age == null) {
    return { outcome: "block", updateLastPassed: false, warning: null, error: `${fail.kind}: unreachable and no successful last-pass record`, failureKind: fail.kind };
  }
  const maxDays = maxFallbackDays(fail.kind);
  if (age >= maxDays) {
    return { outcome: "block", updateLastPassed: false, warning: null, error: `${fail.kind}: last pass ${lastPassedAt} is ${Math.floor(age)} day(s) old (max ${maxDays - 1})`, failureKind: fail.kind, lastPassedAt, maxDays };
  }
  const endsAt = fallbackEndsAt(lastPassedAt, fail.kind);
  return {
    outcome: "fallback",
    updateLastPassed: false,
    warning: `FALLBACK: unreachable source accepted on last successful check under ${maxDays} days. URL failure=${fail.kind}; lastPassed=${lastPassedAt}; ageDays=${age.toFixed(2)}; fallbackEnds=${chicagoISO(new Date(endsAt))}. Re-check required on every run.`,
    error: null,
    failureKind: fail.kind,
    lastPassedAt,
    maxDays,
    fallbackEndsAt: endsAt,
  };
}

// Per-source last-passed store (manifest/source-last-passed.json). Every source that passes a live check is
// recorded and saved to disk immediately, so a later failing source, a crash or an early exit can't lose it.
import { readFileSync as _rf, writeFileSync as _wf, existsSync as _ex, renameSync as _mv } from "node:fs";
export function loadLastPassed(path) {
  const s = _ex(path) ? JSON.parse(_rf(path, "utf8")) : { schema_version: 1, sources: {} };
  if (!s.sources) s.sources = {};
  return s;
}
export function saveLastPassed(path, store) {
  const tmp = `${path}.tmp-${process.pid}`;
  _wf(tmp, JSON.stringify({ schema_version: 1, note: "Per-source last successful live quote check (ISO 8601, America/Chicago offset).", sources: store.sources }, null, 2) + "\n");
  _mv(tmp, path);
}
export function recordPass(path, store, url, at = new Date()) {
  // t158: record the instant with an America/Chicago offset, not a UTC "Z" suffix.
  store.sources[url] = chicagoISO(at);
  saveLastPassed(path, store);
  return store.sources[url];
}
