import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export type StoredTikTokTokens = {
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: number | null;
  refreshExpiresAt: number | null;
  updatedAt: number;
};

type RedisResponse<T> = {
  result?: T;
  error?: string;
};

type EncryptedTokenEnvelope = {
  version: 1;
  algorithm: "aes-256-gcm";
  iv: string;
  ciphertext: string;
  authTag: string;
};

const TOKEN_KEY = "social-analytics:tiktok:tokens:v1";
const LOCK_KEY = "social-analytics:tiktok:refresh-lock:v1";
const LOCK_TTL_SECONDS = 30;

function redisConfig() {
  const url = (process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL)?.replace(/\/+$/, "");
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  return url && token ? { url, token } : null;
}

export function hasTikTokTokenStore() {
  return Boolean(redisConfig());
}

function tokenEncryptionKey(): Buffer {
  const encoded = process.env.TIKTOK_TOKEN_ENCRYPTION_KEY?.trim();
  if (!encoded) throw new Error("Server configuration is missing TIKTOK_TOKEN_ENCRYPTION_KEY.");
  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32) throw new Error("TIKTOK_TOKEN_ENCRYPTION_KEY must be a base64-encoded 32-byte key.");
  return key;
}

function encryptTokens(tokens: StoredTikTokTokens): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", tokenEncryptionKey(), iv);
  cipher.setAAD(Buffer.from(TOKEN_KEY));
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(tokens), "utf8"),
    cipher.final(),
  ]);
  const envelope: EncryptedTokenEnvelope = {
    version: 1,
    algorithm: "aes-256-gcm",
    iv: iv.toString("base64"),
    ciphertext: ciphertext.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
  };
  return JSON.stringify(envelope);
}

function decryptTokens(value: string): StoredTikTokTokens {
  const envelope = JSON.parse(value) as Partial<EncryptedTokenEnvelope>;
  if (
    envelope.version !== 1
    || envelope.algorithm !== "aes-256-gcm"
    || !envelope.iv
    || !envelope.ciphertext
    || !envelope.authTag
  ) {
    throw new Error("Stored value is not a supported encrypted token envelope.");
  }
  const decipher = createDecipheriv(
    "aes-256-gcm",
    tokenEncryptionKey(),
    Buffer.from(envelope.iv, "base64"),
  );
  decipher.setAAD(Buffer.from(TOKEN_KEY));
  decipher.setAuthTag(Buffer.from(envelope.authTag, "base64"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(envelope.ciphertext, "base64")),
    decipher.final(),
  ]).toString("utf8");
  return JSON.parse(plaintext) as StoredTikTokTokens;
}

async function redisCommand<T>(command: Array<string | number>): Promise<T> {
  const config = redisConfig();
  if (!config) throw new Error("TikTok token storage is not configured.");

  const response = await fetch(config.url, {
    method: "POST",
    cache: "no-store",
    headers: {
      Authorization: `Bearer ${config.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(10_000),
  });
  const payload = await response.json() as RedisResponse<T>;
  if (!response.ok || payload.error) {
    throw new Error(payload.error || `Token storage failed with HTTP ${response.status}.`);
  }
  return payload.result as T;
}

export async function readTikTokTokens(): Promise<StoredTikTokTokens | null> {
  if (!hasTikTokTokenStore()) return null;
  const value = await redisCommand<string | null>(["GET", TOKEN_KEY]);
  if (!value) return null;

  try {
    const parsed = decryptTokens(value) as Partial<StoredTikTokTokens>;
    if (!parsed.accessToken || !parsed.refreshToken || typeof parsed.updatedAt !== "number") {
      throw new Error("Stored TikTok credentials are incomplete.");
    }
    return {
      accessToken: parsed.accessToken,
      refreshToken: parsed.refreshToken,
      accessExpiresAt: parsed.accessExpiresAt ?? null,
      refreshExpiresAt: parsed.refreshExpiresAt ?? null,
      updatedAt: parsed.updatedAt,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Stored TikTok credentials are invalid: ${message}`);
  }
}

export async function writeTikTokTokens(tokens: StoredTikTokTokens): Promise<void> {
  if (!hasTikTokTokenStore()) {
    if (process.env.VERCEL === "1" || process.env.TIKTOK_TOKEN_STORE_REQUIRED === "true") {
      throw new Error("Durable TikTok token storage is required. Connect Upstash Redis to this Vercel project.");
    }
    return;
  }
  await redisCommand<string>(["SET", TOKEN_KEY, encryptTokens(tokens)]);
}

export async function acquireTikTokRefreshLock(owner: string): Promise<boolean> {
  if (!hasTikTokTokenStore()) return true;
  const result = await redisCommand<string | null>(["SET", LOCK_KEY, owner, "NX", "EX", LOCK_TTL_SECONDS]);
  return result === "OK";
}

export async function releaseTikTokRefreshLock(owner: string): Promise<void> {
  if (!hasTikTokTokenStore()) return;
  await redisCommand<number>([
    "EVAL",
    "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
    1,
    LOCK_KEY,
    owner,
  ]);
}
