import express from 'express';
import { sql } from 'drizzle-orm';
import { db, getConnectionUrlInfo } from './db/index.ts';
import { publicRoutes } from './routes/publicRoutes.ts';
import { adminRoutes } from './routes/adminRoutes.ts';
import { getPublicPaymentConfig } from './services/paymentService.ts';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  // Capture rawBody for webhook or audit verification if needed
  app.use(
    express.json({
      limit: '1mb',
      verify: (req, _res, buf) => {
        (req as unknown as { rawBody?: string }).rawBody = buf.toString('utf8');
      },
    })
  );

  // Safe secret-free healthcheck
  app.get('/api/health', async (_req, res) => {
    const connInfo = getConnectionUrlInfo();
    const hasSqlHost = Boolean(process.env['SQL_HOST']?.trim());
    let dbConnected = false;
    let dbErrorCode: string | null = null;
    try {
      await db.execute(sql`SELECT 1 AS ok`);
      dbConnected = true;
    } catch (err) {
      const e = err as { code?: string; name?: string };
      dbErrorCode =
        e?.code ||
        e?.name ||
        (!connInfo.source && !hasSqlHost ? 'MISSING_DB_CONFIG' : 'DB_ERROR');
    }
    const paymentConfig = getPublicPaymentConfig();
    res.json({
      ok: dbConnected,
      service: 'lumina-velas-ecommerce',
      dbConnected,
      dbErrorCode,
      dbSource: connInfo.source ?? (hasSqlHost ? 'SQL_HOST' : null),
      payphoneConfigured: paymentConfig.payphoneConfigured,
      payphoneBoxConfigured: paymentConfig.payphoneBoxConfigured,
    });
  });

  app.use('/api', publicRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Ruta de API no encontrada.' });
  });

  return app;
}
