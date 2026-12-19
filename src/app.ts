import cookieParser from 'cookie-parser';
import cors, { type CorsOptions } from 'cors';
import express from 'express';
import mongoSanitize from 'express-mongo-sanitize';
import helmet from 'helmet';
import hpp from 'hpp';
import mongoose from 'mongoose';
import pinoHttp from 'pino-http';
import { env } from './config/env';
import { errorHandler } from './middlewares/errorHandler';
import { notFound } from './middlewares/notFound';
import { ipLimiter } from './middlewares/rateLimiter';
import { requestId } from './middlewares/requestId';
import routes from './routes';
import docsRoutes from './routes/docs.routes';
import { AppError } from './utils/AppError';
import { logger } from './utils/logger';

export function createApp() {
  const app = express();
  const allowedOrigins = env.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);

  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY);

  app.use(requestId);
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as unknown as { requestId: string }).requestId,
      autoLogging: { ignore: (req) => req.url === '/health' },
    }),
  );
  // Serve API docs before the general Helmet CSP; this router applies a
  // documentation-only policy so Swagger UI's CDN assets can load.
  app.use('/api-docs', docsRoutes);
  app.use(helmet());
  const corsOptions: CorsOptions = {
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id', 'Idempotent-Replayed', 'RateLimit', 'RateLimit-Policy', 'Retry-After'],
  };

  // Allow the API's own origin (Swagger UI runs on the API host) as well as
  // configured frontend origins. Compare normalized origins to handle default
  // ports and equivalent URL spellings without allowing unrelated sites.
  app.use(
    cors((req, callback) => {
      const origin = req.get('Origin');
      if (!origin) return callback(null, { ...corsOptions, origin: false }); // non-browser clients need no CORS headers

      let sameOrigin = false;
      try {
        const requestOrigin = new URL(`${req.protocol}://${req.get('host')}`).origin;
        sameOrigin = new URL(origin).origin === requestOrigin;
      } catch {
        // Invalid Origin or Host values are rejected below.
      }

      if (allowedOrigins.includes(origin) || sameOrigin) {
        return callback(null, { ...corsOptions, origin: true });
      }

      callback(new AppError(403, 'Origin not allowed by CORS', 'CORS_FORBIDDEN'));
    }),
  );

  app.get('/health', (_req, res) => {
    const up = mongoose.connection.readyState === 1;
    res.status(up ? 200 : 503).json({ status: up ? 'ok' : 'degraded', db: up ? 'connected' : 'disconnected' });
  });

  app.use(ipLimiter);
  app.use(express.json({ limit: '10kb' }));
  app.use(cookieParser());
  app.use(mongoSanitize()); // strips $ and . operators (NoSQL injection)
  app.use(hpp()); // HTTP parameter pollution

  app.use('/api/v1', routes);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
