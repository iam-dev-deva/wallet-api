import { existsSync } from 'node:fs';
import { createApp } from './app.js';
import { openDatabase } from './database.js';

if (existsSync('.env')) process.loadEnvFile();

const configuredPort = process.env.PORT ?? '3000';
const port = Number(configuredPort);
if (!/^\d+$/.test(configuredPort) || port > 65535) {
  console.error('PORT must be an integer from 0 to 65535.');
  process.exit(1);
}

const db = openDatabase(process.env.WALLET_DB_PATH);
const server = createApp(db).listen(port);

server.once('listening', () => {
  console.log(`Wallet API listening on port ${server.address().port}`);
});

server.once('error', error => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Port ${port} is already in use. Stop the existing server or choose another PORT in .env.`);
  } else {
    console.error(error);
  }
  db.close();
  process.exitCode = 1;
});
