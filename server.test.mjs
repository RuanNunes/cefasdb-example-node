import assert from 'node:assert/strict';
import test from 'node:test';
import { parseProduct } from './server.mjs';

test('accepts a valid product', () => {
  assert.deepEqual(parseProduct({ id: 'pen-01', name: 'Blue pen', priceCents: 299 }),
    { id: 'pen-01', name: 'Blue pen', priceCents: 299 });
});

test('uses the path id for updates', () => {
  assert.equal(parseProduct({ id: 'ignored', name: 'Pen', priceCents: 0 }, 'pen-01').id, 'pen-01');
});

test('rejects invalid products', () => {
  for (const fields of [
    null, [], {},
    { id: 'pen 01', name: 'Pen', priceCents: 1 },
    { id: 'pen', name: '  ', priceCents: 1 },
    { id: 'pen', name: 'Pen', priceCents: '1' },
    { id: 'pen', name: 'Pen', priceCents: 1.5 },
    { id: 'pen', name: 'Pen', priceCents: -1 },
    { id: 'pen', name: 'Pen', priceCents: 1_000_000_001 },
  ]) {
    assert.throws(() => parseProduct(fields), { status: 400 }, JSON.stringify(fields));
  }
});
