class WalletError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

function requirePositiveInteger(value) {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new WalletError(400, 'INVALID_REQUEST');
  }
}

function requireName(value) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new WalletError(400, 'INVALID_REQUEST');
  }
  return value.trim();
}

function createWallet(db) {
  const accountFields = 'id, name, balance AS balancePaise';
  const insert = db.prepare('INSERT INTO accounts (name) VALUES (?) RETURNING ' + accountFields);
  const list = db.prepare('SELECT ' + accountFields + ' FROM accounts ORDER BY id');
  const findAccount = db.prepare('SELECT ' + accountFields + ' FROM accounts WHERE id = ?');
  const find = db.prepare('SELECT id, balance AS balancePaise FROM accounts WHERE id = ?');
  const credit = db.prepare(`
    UPDATE accounts SET balance = balance + ?
    WHERE id = ? AND balance <= ?
    RETURNING id, balance AS balancePaise
  `);
  const debit = db.prepare(`
    UPDATE accounts SET balance = balance - ?
    WHERE id = ? AND balance >= ?
    RETURNING id, balance AS balancePaise
  `);

  const findResponse = db.prepare('SELECT status, body FROM transfer_responses WHERE key = ?');
  const saveResponse = db.prepare('INSERT INTO transfer_responses (key, status, body) VALUES (?, ?, ?)');

  function getBalance(id) {
    requirePositiveInteger(id);
    const account = find.get(id);
    if (!account) throw new WalletError(404, 'ACCOUNT_NOT_FOUND');
    return account;
  }

  function addFunds(id, amountPaise) {
    const account = credit.get(amountPaise, id, Number.MAX_SAFE_INTEGER - amountPaise);
    if (!account) {
      getBalance(id);
      throw new WalletError(409, 'BALANCE_LIMIT_EXCEEDED');
    }
    return account;
  }

  const transfer = db.transaction((fromAccountId, toAccountId, amountPaise) => {
    requirePositiveInteger(fromAccountId);
    requirePositiveInteger(toAccountId);
    requirePositiveInteger(amountPaise);
    if (fromAccountId === toAccountId) throw new WalletError(400, 'INVALID_REQUEST');

    getBalance(fromAccountId);
    getBalance(toAccountId);
    const from = debit.get(amountPaise, fromAccountId, amountPaise);
    if (!from) throw new WalletError(422, 'INSUFFICIENT_FUNDS');
    const to = addFunds(toAccountId, amountPaise);
    return { from, to };
  });

  const transferWithKey = db.transaction((key, fromAccountId, toAccountId, amountPaise) => {
    const saved = findResponse.get(key);
    if (saved) return { status: saved.status, body: JSON.parse(saved.body) };

    let response;
    try {
      // The nested transaction rolls back any balance changes before we save a refusal.
      response = { status: 200, body: transfer(fromAccountId, toAccountId, amountPaise) };
    } catch (error) {
      if (!(error instanceof WalletError)) throw error;
      response = { status: error.status, body: { error: error.code } };
    }
    saveResponse.run(key, response.status, JSON.stringify(response.body));
    return response;
  });

  return {
    createAccount(name) {
      if (name !== undefined) return insert.get(requireName(name));
      const { id, balancePaise } = insert.get(null);
      return { id, balancePaise };
    },
    listAccounts: () => list.all(),
    getAccount(id) {
      requirePositiveInteger(id);
      const account = findAccount.get(id);
      if (!account) throw new WalletError(404, 'ACCOUNT_NOT_FOUND');
      return account;
    },
    getBalance,
    deposit(id, amountPaise) {
      requirePositiveInteger(id);
      requirePositiveInteger(amountPaise);
      return addFunds(id, amountPaise);
    },
    transfer: transfer.immediate,
    transferWithKey: transferWithKey.immediate,
  };
}

export { createWallet, WalletError };
