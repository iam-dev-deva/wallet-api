import { Router } from 'express';
import { WalletError } from '../services/wallet.service.js';

function accountId(value) {
  if (!/^[1-9][0-9]*$/.test(value)) {
    throw new WalletError(400, 'INVALID_REQUEST');
  }
  return Number(value);
}

export function createAccountsRouter(wallet) {
  const router = Router();

  router.post('/', (req, res) => {
    res.status(201).json(wallet.createAccount(req.body?.name));
  });

  router.get('/', (req, res) => {
    res.json(wallet.listAccounts());
  });

  router.get('/:id', (req, res) => {
    res.json(wallet.getAccount(accountId(req.params.id)));
  });

  router.get('/:id/balance', (req, res) => {
    res.json(wallet.getBalance(accountId(req.params.id)));
  });

  router.post('/:id/deposits', (req, res) => {
    res.json(wallet.deposit(accountId(req.params.id), req.body?.amountPaise));
  });

  return router;
}
