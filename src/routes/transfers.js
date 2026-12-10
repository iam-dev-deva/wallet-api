import { Router } from 'express';
import { WalletError } from '../services/wallet.service.js';

export function createTransfersRouter(wallet) {
  const router = Router();

  router.post('/', (req, res) => {
    const { fromAccountId, toAccountId, amountPaise } = req.body ?? {};
    const key = req.get('Idempotency-Key');
    if (key === undefined) {
      return res.json(wallet.transfer(fromAccountId, toAccountId, amountPaise));
    }
    if (!key.trim()) throw new WalletError(400, 'INVALID_REQUEST');

    const response = wallet.transferWithKey(key, fromAccountId, toAccountId, amountPaise);
    return res.status(response.status).json(response.body);
  });

  return router;
}
