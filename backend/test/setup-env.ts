import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { toTestDatabaseUrl } from './helpers/db.js';

// Test memakai variabel yang sama dengan aplikasi (.env di root), tetapi selalu diarahkan ke database _test.
const envFile = fileURLToPath(new URL('../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
if (process.env.DATABASE_URL) process.env.DATABASE_URL = toTestDatabaseUrl(process.env.DATABASE_URL);
