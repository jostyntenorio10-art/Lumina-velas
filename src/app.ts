import express from 'express';
import { publicRoutes } from './routes/publicRoutes.ts';
import { adminRoutes } from './routes/adminRoutes.ts';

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

  // Healthcheck
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'lumina-velas-ecommerce' });
  });

  app.use('/api', publicRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Ruta de API no encontrada.' });
  });

  return app;
}
