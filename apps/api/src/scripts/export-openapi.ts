import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { buildApp } from '../app.js';
import { loadEnv } from '../config/env.js';

async function main() {
  const env = loadEnv({
    ...process.env,
    NODE_ENV: 'test',
  });
  const app = await buildApp({ env, disableRateLimit: true });
  await app.ready();
  const spec = app.swagger();
  const outPath = resolve(process.cwd(), '../../docs/openapi.json');
  await writeFile(outPath, JSON.stringify(spec, null, 2), 'utf8');
  await app.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
