import { WalletError } from '../services/wallet.service.js';

export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err instanceof WalletError) {
    return res.status(err.status).json({ error: err.code });
  }
  if (err.status >= 400 && err.status < 500) {
    return res.status(400).json({ error: 'INVALID_REQUEST' });
  }
  console.error(err);
  return res.status(500).json({ error: 'INTERNAL_ERROR' });
}
