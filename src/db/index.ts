import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export function getConnectionUrlInfo(): {
  url: string | undefined;
  source: string | null;
} {
  const keys = [
    'POSTGRES_URL',
    'DATABASE_URL',
    'SUPABASE_DB_URL',
    'POSTGRES_PRISMA_URL',
    'STORAGE_POSTGRES_URL',
    'STORAGE_DATABASE_URL',
    'POSTGRES_URL_NON_POOLING',
  ];
  for (const key of keys) {
    const trimmed = process.env[key]?.trim();
    if (trimmed && /^postgres(ql)?:\/\//i.test(trimmed)) {
      return { url: trimmed, source: key };
    }
  }
  return { url: undefined, source: null };
}

function sanitizeConnectionUrlForPg(rawUrl: string): {
  connectionString: string;
  useSsl: boolean;
} {
  const isLocalHost = /@(localhost|127\.0\.0\.1)(:|\/|$)/i.test(rawUrl);
  const sslModeDisable = /[?&]sslmode=disable/i.test(rawUrl);

  if (isLocalHost || sslModeDisable) {
    return { connectionString: rawUrl, useSsl: false };
  }

  try {
    const parsed = new URL(rawUrl);
    // node-postgres overrides ssl:{rejectUnauthorized:false} when sslmode is present in the URL,
    // which causes SELF_SIGNED_CERT_IN_CHAIN errors on Supabase/Vercel managed Postgres.
    parsed.searchParams.delete('sslmode');
    parsed.searchParams.delete('sslcert');
    parsed.searchParams.delete('sslkey');
    parsed.searchParams.delete('sslrootcert');
    return { connectionString: parsed.toString(), useSsl: true };
  } catch {
    return { connectionString: rawUrl, useSsl: true };
  }
}

export const createPool = () => {
  if (!global._postgresPool) {
    const { url: rawUrl } = getConnectionUrlInfo();
    const isServerless = Boolean(process.env['VERCEL']);
    const maxConnections = isServerless ? 3 : 10;

    if (rawUrl) {
      const { connectionString, useSsl } = sanitizeConnectionUrlForPg(rawUrl);
      global._postgresPool = new Pool({
        connectionString,
        ssl: useSsl ? { rejectUnauthorized: false } : false,
        max: maxConnections,
        connectionTimeoutMillis: 15000,
      });
    } else {
      global._postgresPool = new Pool({
        host: process.env['SQL_HOST'],
        user: process.env['SQL_USER'],
        password: process.env['SQL_PASSWORD'],
        database: process.env['SQL_DB_NAME'],
        max: maxConnections,
        connectionTimeoutMillis: 15000,
      });
    }

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });
