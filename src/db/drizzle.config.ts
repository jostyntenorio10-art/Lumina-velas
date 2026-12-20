import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';

dotenv.config();

const connectionUrl =
  process.env['DATABASE_URL']?.trim() ||
  process.env['POSTGRES_URL']?.trim() ||
  process.env['SUPABASE_DB_URL']?.trim() ||
  process.env['POSTGRES_URL_NON_POOLING']?.trim();

const dbCredentials = connectionUrl
  ? {
      url: connectionUrl,
      ssl: /@(localhost|127\.0\.0\.1)(:|\/|$)/i.test(connectionUrl)
        ? false
        : { rejectUnauthorized: false },
    }
  : (() => {
      const sqlHost = process.env['SQL_HOST'];
      const sqlDbName = process.env['SQL_DB_NAME'];
      const user = process.env['SQL_ADMIN_USER'];
      const password = process.env['SQL_ADMIN_PASSWORD'];

      if (!sqlHost)
        throw new Error('DATABASE_URL or SQL_HOST must be set in environment variables.');
      if (!sqlDbName)
        throw new Error('DATABASE_URL or SQL_DB_NAME must be set in environment variables.');
      if (!user)
        throw new Error('DATABASE_URL or SQL_ADMIN_USER must be set in environment variables.');
      if (!password)
        throw new Error('DATABASE_URL or SQL_ADMIN_PASSWORD must be set in environment variables.');

      return {
        host: sqlHost,
        user,
        password,
        database: sqlDbName,
        ssl: false,
      };
    })();

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials,
  verbose: true,
});
