import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { openDatabase } from '../src/database.js';

async function setup(t) {
  const db = openDatabase(':memory:');
  const server = createApp(db).listen(0, '127.0.0.1');
  t.after(async () => {
    try {
      await new Promise((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
      });
    } finally {
      db.close();
    }
  });
  await once(server, 'listening');
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  async function request(path, method = 'GET', body, headers = {}) {
    const response = await fetch(baseUrl + path, {
      method,
      headers: body === undefined ? headers : { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  }

  async function fundedAccount(amountPaise) {
    const account = await request('/accounts', 'POST');
    assert.equal(account.status, 201);
    const { id } = account.body;
    assert.equal(account.body.balancePaise, 0);
    const deposit = await request(`/accounts/${id}/deposits`, 'POST', { amountPaise });
    assert.deepEqual(deposit, { status: 200, body: { id, balancePaise: amountPaise } });
    return id;
  }

  return {
    request,
    fromAccountId: await fundedAccount(1000),
    toAccountId: await fundedAccount(200),
  };
}

test('a transfer debits the sender and credits the recipient', async t => {
  const { request, fromAccountId, toAccountId } = await setup(t);
  const result = await request('/transfers', 'POST', { fromAccountId, toAccountId, amountPaise: 400 });
  const from = { id: fromAccountId, balancePaise: 600 };
  const to = { id: toAccountId, balancePaise: 600 };
  assert.deepEqual(result, { status: 200, body: { from, to } });
  assert.deepEqual(await request(`/accounts/${fromAccountId}/balance`), { status: 200, body: from });
  assert.deepEqual(await request(`/accounts/${toAccountId}/balance`), { status: 200, body: to });
});

test('an overdraft is refused and both balances stay the same', async t => {
  const { request, fromAccountId, toAccountId } = await setup(t);
  const result = await request('/transfers', 'POST', { fromAccountId, toAccountId, amountPaise: 1001 });
  assert.deepEqual(result, { status: 422, body: { error: 'INSUFFICIENT_FUNDS' } });
  assert.deepEqual(await request(`/accounts/${fromAccountId}/balance`), {
    status: 200,
    body: { id: fromAccountId, balancePaise: 1000 },
  });
  assert.deepEqual(await request(`/accounts/${toAccountId}/balance`), {
    status: 200,
    body: { id: toAccountId, balancePaise: 200 },
  });
});

test('a repeated idempotency key returns the original response without moving money again', async t => {
  const { request, fromAccountId, toAccountId } = await setup(t);
  const headers = { 'Idempotency-Key': 'transfer-1' };
  const body = { fromAccountId, toAccountId, amountPaise: 400 };

  const original = await request('/transfers', 'POST', body, headers);
  assert.deepEqual(original, {
    status: 200,
    body: {
      from: { id: fromAccountId, balancePaise: 600 },
      to: { id: toAccountId, balancePaise: 600 },
    },
  });

  await request(`/accounts/${toAccountId}/deposits`, 'POST', { amountPaise: 50 });

  const replay = await request('/transfers', 'POST', body, headers);
  assert.deepEqual(replay, original);
  assert.deepEqual(await request(`/accounts/${fromAccountId}/balance`), {
    status: 200,
    body: { id: fromAccountId, balancePaise: 600 },
  });
  assert.deepEqual(await request(`/accounts/${toAccountId}/balance`), {
    status: 200,
    body: { id: toAccountId, balancePaise: 650 },
  });
});

test('50 concurrent transfer requests conserve money and keep balances nonnegative', async t => {
  const { request, fromAccountId, toAccountId } = await setup(t);
  const thirdAccount = await request('/accounts', 'POST');
  assert.equal(thirdAccount.status, 201);
  const recipientIds = [toAccountId, thirdAccount.body.id];
  const accountIds = [fromAccountId, ...recipientIds];

  async function readBalances() {
    return Promise.all(accountIds.map(async id => {
      const response = await request(`/accounts/${id}/balance`);
      assert.equal(response.status, 200);
      return response.body.balancePaise;
    }));
  }

  const total = balances => balances.reduce((sum, balance) => sum + balance, 0);
  const before = await readBalances();

  const results = await Promise.all(Array.from({ length: 50 }, (_, index) =>
    request('/transfers', 'POST', {
      fromAccountId,
      toAccountId: recipientIds[index % recipientIds.length],
      amountPaise: 100,
    })
  ));
  const statuses = results.map(result => result.status).sort((a, b) => a - b);
  assert.deepEqual(statuses, [...Array(10).fill(200), ...Array(40).fill(422)]);

  const after = await readBalances();
  assert.equal(total(after), total(before));
  assert.ok(after.every(balance => balance >= 0), `Unexpected balances: ${after.join(', ')}`);
});


test('accounts can be created, listed and read', async t => {
  const { request } = await setup(t);
  const created = await request('/accounts', 'POST', { name: 'Savings' });
  assert.equal(created.status, 201);
  const { id } = created.body;
  assert.deepEqual(created.body, { id, name: 'Savings', balancePaise: 0 });

  const list = await request('/accounts');
  assert.equal(list.status, 200);
  assert.equal(list.body.length, 3);
  assert.ok(list.body.some(account => account.id === id && account.name === 'Savings'));

  const path = `/accounts/${id}`;
  assert.deepEqual(await request(path), { status: 200, body: created.body });
  assert.equal((await request('/accounts/999')).status, 404);
});
