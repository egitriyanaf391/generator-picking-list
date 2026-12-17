import express, { type Router } from 'express';
import { errorHandler, routeNotFound } from './http/error-handler.js';
import { requestId } from './http/request-id.js';
import { createApiRouter } from './routes/index.js';

/**
 * Membuat aplikasi Express. Router /api bisa diinjeksi supaya test bisa memasang route uji.
 */
export function createApp(apiRouter: Router = createApiRouter()): express.Express {
  const app = express();
  app.disable('x-powered-by');

  app.use(requestId);
  app.use('/api', apiRouter);
  app.use(routeNotFound);
  app.use(errorHandler);

  return app;
}
