import express from 'express';
import swaggerUi from 'swagger-ui-express';
import { errorHandler } from './middleware/errorHandler.js';
import openapi from './openapi.json' with { type: 'json' };
import { createAccountsRouter } from './routes/accounts.js';
import { createTransfersRouter } from './routes/transfers.js';
import { createWallet } from './services/wallet.service.js';

export function createApp(db) {
  const app = express();
  const wallet = createWallet(db);
  app.use(express.json());

  app.get('/', (req, res) => {
    res.status(201).json('Server is running');
  });

  app.get('/openapi.json', (req, res) => res.json(openapi));
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapi));

  app.use('/accounts', createAccountsRouter(wallet));
  app.use('/transfers', createTransfersRouter(wallet));

  app.use((req, res) => {
    res.status(404).json({ error: 'ROUTE_NOT_FOUND' });
  });
  app.use(errorHandler);

  return app;
}
