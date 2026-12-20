import type { Request, Response } from 'express';
import { createApp } from './src/app.ts';

let cachedApp: ReturnType<typeof createApp> | null = null;

export default function handler(req: Request, res: Response) {
  try {
    if (!cachedApp) {
      cachedApp = createApp();
    }
    return cachedApp(req, res);
  } catch (err) {
    console.error('Vercel handler fatal error:', err);
    if (!res.headersSent) {
      res.status(500).json({
        error: 'Error interno al inicializar el servidor API.',
      });
    }
  }
}
