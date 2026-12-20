import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function getConnectionUrl(): string | undefined {
  const candidates = [
    process.env['DATABASE_URL'],
    process.env['POSTGRES_URL'],
    process.env['SUPABASE_DB_URL'],
    process.env['POSTGRES_URL_NON_POOLING'],
  ];
  for (const val of candidates) {
    const trimmed = val?.trim();
    if (trimmed && /^postgres(ql)?:\/\//i.test(trimmed)) {
      return trimmed;
    }
  }
  return undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    const connectionString = getConnectionUrl();
    const isServerless = Boolean(process.env['VERCEL']);
    const maxConnections = isServerless ? 3 : 10;

    if (connectionString) {
      const isLocalHost =
        /@(localhost|127\.0\.0\.1)(:|\/|$)/i.test(connectionString);
      const sslModeDisable = /[?&]sslmode=disable/i.test(connectionString);

      global._postgresPool = new Pool({
        connectionString,
        ssl:
          isLocalHost || sslModeDisable
            ? false
            : { rejectUnauthorized: false },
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
