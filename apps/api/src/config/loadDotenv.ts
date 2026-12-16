import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Loads `.env` and `.env.local` files from workspace/app roots without
 * overwriting variables already present in `process.env`.
 */
export function loadDotenvFiles(): void {
  if (process.env.NODE_ENV === 'test') return;

  const candidates = [
    resolve(process.cwd(), '../../.env'),
    resolve(process.cwd(), '../../.env.local'),
    resolve(process.cwd(), '.env'),
    resolve(process.cwd(), '.env.local'),
  ];

  // Track keys that came from .env files so .env.local can override .env,
  // while externally injected process.env (Render/Docker/CI) always wins.
  const preExisting = new Set(Object.keys(process.env));

  for (const filePath of candidates) {
    if (!existsSync(filePath)) continue;
    const raw = readFileSync(filePath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      if (preExisting.has(key)) continue;
      let val = trimmed.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      process.env[key] = val;
    }
  }

  // Bridge Neon's DATABASE_URL_UNPOOLED <-> Prisma's DIRECT_DATABASE_URL
  if (!process.env.DIRECT_DATABASE_URL && process.env.DATABASE_URL_UNPOOLED) {
    process.env.DIRECT_DATABASE_URL = process.env.DATABASE_URL_UNPOOLED;
  }
  if (!process.env.DATABASE_URL_UNPOOLED && process.env.DIRECT_DATABASE_URL) {
    process.env.DATABASE_URL_UNPOOLED = process.env.DIRECT_DATABASE_URL;
  }
}
