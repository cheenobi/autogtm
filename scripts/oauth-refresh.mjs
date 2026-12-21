#!/usr/bin/env node
/**
 * Local OAuth / ATProto session status & token-refresh helper for AutoGTM.
 *
 * Security invariants:
 * - Reads credentials ONLY from process.env; NEVER writes tokens to git, disk, or SQLite.
 * - Prints refreshed tokens ONLY to stdout (for `eval "$(node scripts/oauth-refresh.mjs refresh ... --format shell)"`).
 * - Supports `--dry-run` (0 network calls, redacted request plan) and `status` (0 network calls).
 */

import { Buffer } from "node:buffer";
import process from "node:process";
import { URL, URLSearchParams, pathToFileURL } from "node:url";

const EXPIRING_SOON_SECONDS = 900;

export const PROVIDER_SPECS = {
  gmail: {
    tokenEnv: "AUTOGTM_GMAIL_TOKEN",
    refreshTokenEnv: "AUTOGTM_GMAIL_REFRESH_TOKEN",
    typicalTtl: "1h (Google OAuth2)",
  },
  youtube: {
    tokenEnv: "AUTOGTM_SOCIAL_YOUTUBE_TOKEN",
    refreshTokenEnv: "AUTOGTM_SOCIAL_YOUTUBE_REFRESH_TOKEN",
    typicalTtl: "1h (Google OAuth2)",
  },
  x: {
    tokenEnv: "AUTOGTM_SOCIAL_X_TOKEN",
    refreshTokenEnv: "AUTOGTM_SOCIAL_X_REFRESH_TOKEN",
    typicalTtl: "2h (X OAuth2)",
  },
  bluesky: {
    tokenEnv: "AUTOGTM_SOCIAL_BLUESKY_TOKEN",
    refreshTokenEnv: "AUTOGTM_SOCIAL_BLUESKY_REFRESH_JWT",
    typicalTtl: "2h (ATProto accessJwt)",
  },
  instagram: {
    tokenEnv: "AUTOGTM_SOCIAL_INSTAGRAM_TOKEN",
    typicalTtl: "60d (Meta long-lived)",
  },
  facebook: {
    tokenEnv: "AUTOGTM_SOCIAL_FACEBOOK_TOKEN",
    typicalTtl: "60d (Meta long-lived)",
  },
  threads: {
    tokenEnv: "AUTOGTM_SOCIAL_THREADS_TOKEN",
    typicalTtl: "60d (Threads long-lived)",
  },
  linkedin: {
    tokenEnv: "AUTOGTM_SOCIAL_LINKEDIN_TOKEN",
    refreshTokenEnv: "AUTOGTM_SOCIAL_LINKEDIN_REFRESH_TOKEN",
    typicalTtl: "60d (LinkedIn OAuth2)",
  },
  tiktok: {
    tokenEnv: "AUTOGTM_SOCIAL_TIKTOK_TOKEN",
    refreshTokenEnv: "AUTOGTM_SOCIAL_TIKTOK_REFRESH_TOKEN",
    typicalTtl: "24h (TikTok OAuth2)",
  },
  pinterest: {
    tokenEnv: "AUTOGTM_SOCIAL_PINTEREST_TOKEN",
    refreshTokenEnv: "AUTOGTM_SOCIAL_PINTEREST_REFRESH_TOKEN",
    typicalTtl: "30d (Pinterest OAuth2)",
  },
};

export function validateHttpsOrigin(raw, label) {
  const trimmed = String(raw ?? "").trim();
  const parsed = URL.parse(trimmed);
  const host = parsed?.hostname ?? "";
  const isPrivateIp = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(":");
  if (
    !parsed ||
    parsed.protocol !== "https:" ||
    parsed.origin !== trimmed ||
    parsed.username ||
    parsed.password ||
    !host ||
    isPrivateIp ||
    !/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/i.test(host) ||
    /(?:^|\.)(?:localhost|local|internal|invalid)$/i.test(host)
  ) {
    throw new Error(`Invalid HTTPS ${label} origin.`);
  }
  return parsed.origin;
}

export function inspectToken(token, nowMs = Date.now()) {
  const trimmed = String(token ?? "").trim();
  if (!trimmed) {
    return { state: "missing", format: "none", issuedAt: null, expiresAt: null, remainingSeconds: null };
  }
  const parts = trimmed.split(".");
  if (parts.length === 3 && parts.every(part => /^[A-Za-z0-9_-]+$/.test(part))) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
      if (payload && typeof payload === "object" && !Array.isArray(payload)) {
        const exp = typeof payload.exp === "number" && Number.isFinite(payload.exp) ? payload.exp : undefined;
        const iat = typeof payload.iat === "number" && Number.isFinite(payload.iat) ? payload.iat : undefined;
        if (exp !== undefined) {
          const remainingSeconds = Math.floor(exp - nowMs / 1000);
          const state = remainingSeconds <= 0
            ? "expired"
            : remainingSeconds <= EXPIRING_SOON_SECONDS
              ? "expiring-soon"
              : "valid-jwt";
          return {
            state,
            format: "jwt",
            issuedAt: iat !== undefined ? new Date(iat * 1000).toISOString() : null,
            expiresAt: new Date(exp * 1000).toISOString(),
            remainingSeconds,
          };
        }
      }
    } catch {
      // Fall through to opaque token.
    }
  }
  return { state: "opaque", format: "opaque", issuedAt: null, expiresAt: null, remainingSeconds: null };
}

export function collectStatus(env = process.env, filterProvider = undefined, nowMs = Date.now()) {
  const canonical = filterProvider === "email" ? "gmail" : filterProvider?.toLowerCase();
  const entries = Object.entries(PROVIDER_SPECS).filter(([name]) => !canonical || name === canonical);
  if (canonical && entries.length === 0) {
    throw new Error(`Unknown provider: ${filterProvider}`);
  }
  const providers = entries.map(([provider, spec]) => ({
    provider,
    tokenEnv: spec.tokenEnv,
    typicalTtl: spec.typicalTtl,
    ...inspectToken(env[spec.tokenEnv], nowMs),
  }));
  return {
    checkedAt: new Date(nowMs).toISOString(),
    providerReads: 0,
    providers,
  };
}

function needEnv(env, name) {
  const value = env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

export function buildRefreshRequest(providerInput, env = process.env) {
  const provider = providerInput === "email" ? "gmail" : String(providerInput ?? "").trim().toLowerCase();
  switch (provider) {
    case "gmail":
    case "youtube": {
      const refreshKey = provider === "gmail" ? "AUTOGTM_GMAIL_REFRESH_TOKEN" : "AUTOGTM_SOCIAL_YOUTUBE_REFRESH_TOKEN";
      const tokenEnv = PROVIDER_SPECS[provider].tokenEnv;
      const body = new URLSearchParams({
        grant_type: "refresh_token",
        client_id: needEnv(env, "AUTOGTM_GOOGLE_CLIENT_ID"),
        client_secret: needEnv(env, "AUTOGTM_GOOGLE_CLIENT_SECRET"),
        refresh_token: needEnv(env, refreshKey),
      });
      return {
        provider,
        flow: "google-oauth2-refresh",
        url: "https://oauth2.googleapis.com/token",
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
        body: body.toString(),
        extract: data => ({ [tokenEnv]: String(data.access_token ?? "") }),
        requiredEnv: ["AUTOGTM_GOOGLE_CLIENT_ID", "AUTOGTM_GOOGLE_CLIENT_SECRET", refreshKey],
      };
    }
    case "x": {
      const clientId = needEnv(env, "AUTOGTM_SOCIAL_X_CLIENT_ID");
      const clientSecret = env.AUTOGTM_SOCIAL_X_CLIENT_SECRET?.trim();
      const refreshToken = needEnv(env, "AUTOGTM_SOCIAL_X_REFRESH_TOKEN");
      const params = new URLSearchParams({ grant_type: "refresh_token", refresh_token: refreshToken });
      const headers = { "content-type": "application/x-www-form-urlencoded", accept: "application/json" };
      if (clientSecret) {
        headers.authorization = "Basic " + Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
      } else {
        params.set("client_id", clientId);
      }
      return {
        provider,
        flow: "x-oauth2-refresh",
        url: "https://api.x.com/2/oauth2/token",
        method: "POST",
        headers,
        body: params.toString(),
        extract: data => ({
          AUTOGTM_SOCIAL_X_TOKEN: String(data.access_token ?? ""),
          ...(typeof data.refresh_token === "string" && data.refresh_token
            ? { AUTOGTM_SOCIAL_X_REFRESH_TOKEN: data.refresh_token }
            : {}),
        }),
        requiredEnv: ["AUTOGTM_SOCIAL_X_CLIENT_ID", "AUTOGTM_SOCIAL_X_REFRESH_TOKEN"],
      };
    }
    case "bluesky": {
      const pds = env.AUTOGTM_SOCIAL_BLUESKY_PDS?.trim()
        ? validateHttpsOrigin(env.AUTOGTM_SOCIAL_BLUESKY_PDS, "Bluesky PDS")
        : "https://bsky.social";
      const refreshJwt = env.AUTOGTM_SOCIAL_BLUESKY_REFRESH_JWT?.trim();
      if (refreshJwt) {
        return {
          provider,
          flow: "atproto-refresh-session",
          url: `${pds}/xrpc/com.atproto.server.refreshSession`,
          method: "POST",
          headers: { authorization: `Bearer ${refreshJwt}`, accept: "application/json" },
          body: undefined,
          extract: data => ({
            AUTOGTM_SOCIAL_BLUESKY_TOKEN: String(data.accessJwt ?? ""),
            ...(typeof data.refreshJwt === "string" && data.refreshJwt
              ? { AUTOGTM_SOCIAL_BLUESKY_REFRESH_JWT: data.refreshJwt }
              : {}),
          }),
          requiredEnv: ["AUTOGTM_SOCIAL_BLUESKY_REFRESH_JWT"],
        };
      }
      const identifier = needEnv(env, "AUTOGTM_SOCIAL_BLUESKY_HANDLE");
      const password = needEnv(env, "AUTOGTM_SOCIAL_BLUESKY_APP_PASSWORD");
      return {
        provider,
        flow: "atproto-create-session",
        url: `${pds}/xrpc/com.atproto.server.createSession`,
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ identifier, password }),
        extract: data => ({
          AUTOGTM_SOCIAL_BLUESKY_TOKEN: String(data.accessJwt ?? ""),
          ...(typeof data.refreshJwt === "string" && data.refreshJwt
            ? { AUTOGTM_SOCIAL_BLUESKY_REFRESH_JWT: data.refreshJwt }
            : {}),
        }),
        requiredEnv: ["AUTOGTM_SOCIAL_BLUESKY_HANDLE", "AUTOGTM_SOCIAL_BLUESKY_APP_PASSWORD"],
      };
    }
    case "instagram":
    case "facebook": {
      const tokenEnv = PROVIDER_SPECS[provider].tokenEnv;
      const params = new URLSearchParams({
        grant_type: "fb_exchange_token",
        client_id: needEnv(env, "AUTOGTM_META_APP_ID"),
        client_secret: needEnv(env, "AUTOGTM_META_APP_SECRET"),
        fb_exchange_token: needEnv(env, tokenEnv),
      });
      return {
        provider,
        flow: "meta-exchange-token",
        url: `https://graph.facebook.com/v27.0/oauth/access_token?${params.toString()}`,
        method: "GET",
        headers: { accept: "application/json" },
        body: undefined,
        extract: data => ({ [tokenEnv]: String(data.access_token ?? "") }),
        requiredEnv: ["AUTOGTM_META_APP_ID", "AUTOGTM_META_APP_SECRET", tokenEnv],
      };
    }
    case "threads": {
      const params = new URLSearchParams({
        grant_type: "th_refresh_token",
        access_token: needEnv(env, "AUTOGTM_SOCIAL_THREADS_TOKEN"),
      });
      return {
        provider,
        flow: "threads-refresh-token",
        url: `https://graph.threads.net/refresh_access_token?${params.toString()}`,
        method: "GET",
        headers: { accept: "application/json" },
        body: undefined,
        extract: data => ({ AUTOGTM_SOCIAL_THREADS_TOKEN: String(data.access_token ?? "") }),
        requiredEnv: ["AUTOGTM_SOCIAL_THREADS_TOKEN"],
      };
    }
    case "linkedin": {
      const body = new URLSearchParams({
        grant_type: "refresh_token",
        client_id: needEnv(env, "AUTOGTM_SOCIAL_LINKEDIN_CLIENT_ID"),
        client_secret: needEnv(env, "AUTOGTM_SOCIAL_LINKEDIN_CLIENT_SECRET"),
        refresh_token: needEnv(env, "AUTOGTM_SOCIAL_LINKEDIN_REFRESH_TOKEN"),
      });
      return {
        provider,
        flow: "linkedin-oauth2-refresh",
        url: "https://www.linkedin.com/oauth/v2/accessToken",
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
        body: body.toString(),
        extract: data => ({
          AUTOGTM_SOCIAL_LINKEDIN_TOKEN: String(data.access_token ?? ""),
          ...(typeof data.refresh_token === "string" && data.refresh_token
            ? { AUTOGTM_SOCIAL_LINKEDIN_REFRESH_TOKEN: data.refresh_token }
            : {}),
        }),
        requiredEnv: [
          "AUTOGTM_SOCIAL_LINKEDIN_CLIENT_ID",
          "AUTOGTM_SOCIAL_LINKEDIN_CLIENT_SECRET",
          "AUTOGTM_SOCIAL_LINKEDIN_REFRESH_TOKEN",
        ],
      };
    }
    case "tiktok": {
      const body = new URLSearchParams({
        grant_type: "refresh_token",
        client_key: needEnv(env, "AUTOGTM_SOCIAL_TIKTOK_CLIENT_KEY"),
        client_secret: needEnv(env, "AUTOGTM_SOCIAL_TIKTOK_CLIENT_SECRET"),
        refresh_token: needEnv(env, "AUTOGTM_SOCIAL_TIKTOK_REFRESH_TOKEN"),
      });
      return {
        provider,
        flow: "tiktok-oauth2-refresh",
        url: "https://open.tiktokapis.com/v2/oauth/token/",
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
        body: body.toString(),
        extract: data => ({
          AUTOGTM_SOCIAL_TIKTOK_TOKEN: String(data.access_token ?? ""),
          ...(typeof data.refresh_token === "string" && data.refresh_token
            ? { AUTOGTM_SOCIAL_TIKTOK_REFRESH_TOKEN: data.refresh_token }
            : {}),
        }),
        requiredEnv: [
          "AUTOGTM_SOCIAL_TIKTOK_CLIENT_KEY",
          "AUTOGTM_SOCIAL_TIKTOK_CLIENT_SECRET",
          "AUTOGTM_SOCIAL_TIKTOK_REFRESH_TOKEN",
        ],
      };
    }
    case "pinterest": {
      const clientId = needEnv(env, "AUTOGTM_SOCIAL_PINTEREST_CLIENT_ID");
      const clientSecret = needEnv(env, "AUTOGTM_SOCIAL_PINTEREST_CLIENT_SECRET");
      const body = new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: needEnv(env, "AUTOGTM_SOCIAL_PINTEREST_REFRESH_TOKEN"),
      });
      return {
        provider,
        flow: "pinterest-oauth2-refresh",
        url: "https://api.pinterest.com/v5/oauth/token",
        method: "POST",
        headers: {
          "content-type": "application/x-www-form-urlencoded",
          accept: "application/json",
          authorization: "Basic " + Buffer.from(`${clientId}:${clientSecret}`).toString("base64"),
        },
        body: body.toString(),
        extract: data => ({
          AUTOGTM_SOCIAL_PINTEREST_TOKEN: String(data.access_token ?? ""),
          ...(typeof data.refresh_token === "string" && data.refresh_token
            ? { AUTOGTM_SOCIAL_PINTEREST_REFRESH_TOKEN: data.refresh_token }
            : {}),
        }),
        requiredEnv: [
          "AUTOGTM_SOCIAL_PINTEREST_CLIENT_ID",
          "AUTOGTM_SOCIAL_PINTEREST_CLIENT_SECRET",
          "AUTOGTM_SOCIAL_PINTEREST_REFRESH_TOKEN",
        ],
      };
    }
    default:
      throw new Error(`Unsupported refresh provider: ${providerInput}`);
  }
}

export function formatShellExports(exportsMap) {
  const escapeSingle = value => "'" + String(value).replaceAll("'", "'\\''") + "'";
  return Object.entries(exportsMap)
    .map(([key, value]) => {
      if (!/^[A-Z0-9_]+$/.test(key)) throw new Error(`Invalid export key: ${key}`);
      return `export ${key}=${escapeSingle(value)}`;
    })
    .join("\n");
}

export async function refreshProvider(provider, options = {}) {
  const env = options.env ?? process.env;
  const dryRun = Boolean(options.dryRun);
  const fetchImpl = options.fetch ?? globalThis.fetch;
  const plan = buildRefreshRequest(provider, env);
  const parsedUrl = new URL(plan.url);
  if (dryRun) {
    return {
      dryRun: true,
      provider: plan.provider,
      flow: plan.flow,
      method: plan.method,
      endpoint: parsedUrl.origin + parsedUrl.pathname,
      requiredEnvPresent: plan.requiredEnv,
    };
  }
  const response = await fetchImpl(plan.url, {
    method: plan.method,
    headers: plan.headers,
    ...(plan.body !== undefined ? { body: plan.body } : {}),
    redirect: "error",
    signal: globalThis.AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new Error(`${plan.provider} token refresh failed (HTTP ${response.status}).`);
  }
  const data = await response.json();
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error(`${plan.provider} returned a non-object refresh payload.`);
  }
  const exportsMap = plan.extract(data);
  const primaryValue = Object.values(exportsMap)[0];
  if (!primaryValue) {
    throw new Error(`${plan.provider} refresh response did not contain an access token.`);
  }
  const expiresIn = typeof data.expires_in === "number" && Number.isFinite(data.expires_in) ? data.expires_in : null;
  return {
    dryRun: false,
    provider: plan.provider,
    flow: plan.flow,
    expiresIn,
    exports: exportsMap,
  };
}

async function main(argv) {
  const args = [...argv];
  const command = args.shift();
  if (!command || command === "--help" || command === "-h") {
    process.stdout.write(
      [
        "AutoGTM Local OAuth / Session Helper (zero disk/SQLite secret persistence)",
        "",
        "Usage:",
        "  node scripts/oauth-refresh.mjs status [provider]",
        "  node scripts/oauth-refresh.mjs refresh <provider> [--format shell|json] [--dry-run]",
        "",
        "Providers: gmail, youtube, x, bluesky, instagram, facebook, threads, linkedin, tiktok, pinterest",
      ].join("\n") + "\n",
    );
    return;
  }
  if (command === "status") {
    const provider = args.find(arg => !arg.startsWith("-"));
    process.stdout.write(JSON.stringify(collectStatus(process.env, provider), null, 2) + "\n");
    return;
  }
  if (command === "refresh") {
    const provider = args.find(arg => !arg.startsWith("-"));
    if (!provider) throw new Error("Specify a provider to refresh.");
    const dryRun = args.includes("--dry-run");
    const formatIndex = args.indexOf("--format");
    const format = formatIndex >= 0 ? args[formatIndex + 1] : "json";
    if (format !== "json" && format !== "shell") throw new Error("Use --format json or --format shell.");
    const result = await refreshProvider(provider, { dryRun });
    if (dryRun || format === "json") {
      process.stdout.write(JSON.stringify(result, null, 2) + "\n");
    } else {
      process.stdout.write(formatShellExports(result.exports) + "\n");
    }
    return;
  }
  throw new Error(`Unknown command: ${command}`);
}

const isEntry = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isEntry) {
  main(process.argv.slice(2)).catch(error => {
    process.stderr.write(JSON.stringify({ error: error instanceof Error ? error.message : String(error) }) + "\n");
    process.exitCode = 1;
  });
}
