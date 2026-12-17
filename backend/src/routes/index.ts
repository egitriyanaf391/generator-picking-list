import { Router } from 'express';
import { orderRoutes } from './orders.js';
import { pickingListRoutes } from './picking-lists.js';
import { productRoutes } from './products.js';

/** Router untuk semua endpoint di bawah /api (docs/api-contract.md, nomor 1–16). */
export function createApiRouter(): Router {
  const router = Router();
  router.use(orderRoutes());
  router.use(productRoutes());
  router.use(pickingListRoutes());
  return router;
}
