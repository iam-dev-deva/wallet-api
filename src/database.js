import Database from 'better-sqlite3';

const accountColumns = `
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  balance INTEGER NOT NULL DEFAULT 0
    CHECK (balance BETWEEN 0 AND 9007199254740991)
`;

export function openDatabase(filename = 'wallet.sqlite') {
  const db = new Database(filename);
  const migrate = db.transaction(() => {
    db.exec(`
      CREATE TABLE IF NOT EXISTS accounts (${accountColumns}) STRICT;
      CREATE TABLE IF NOT EXISTS transfer_responses (
        key TEXT PRIMARY KEY NOT NULL,
        status INTEGER NOT NULL,
        body TEXT NOT NULL
      ) STRICT;
    `);

    if (!db.pragma('table_info(accounts)').some(column => column.name === 'name')) {
      db.exec(`
        ALTER TABLE accounts RENAME TO legacy_accounts;
        CREATE TABLE accounts (${accountColumns}) STRICT;
        INSERT INTO accounts (id, balance) SELECT id, balance FROM legacy_accounts;
        DROP TABLE legacy_accounts;
      `);
    }
  });

  try {
    migrate.immediate();
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
