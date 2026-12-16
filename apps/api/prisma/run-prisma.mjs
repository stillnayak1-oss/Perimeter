import { existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const preExisting = new Set(Object.keys(process.env));
const candidates = [
  resolve(process.cwd(), '../../.env'),
  resolve(process.cwd(), '../../.env.local'),
  resolve(process.cwd(), '.env'),
  resolve(process.cwd(), '.env.local'),
];

for (const filePath of candidates) {
  if (!existsSync(filePath)) continue;
  for (const line of readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    if (preExisting.has(key)) continue;
    let val = trimmed.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

if (!process.env.DIRECT_DATABASE_URL && process.env.DATABASE_URL_UNPOOLED) {
  process.env.DIRECT_DATABASE_URL = process.env.DATABASE_URL_UNPOOLED;
}

const args = process.argv.slice(2);
const prismaBin = resolve(process.cwd(), 'node_modules/prisma/build/index.js');
const result = spawnSync(process.execPath, [prismaBin, ...args], {
  stdio: 'inherit',
  env: process.env,
});

process.exit(result.status ?? 1);
