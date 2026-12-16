import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const TABLE = 'products';
const ID = /^[A-Za-z0-9._-]{1,64}$/;
const MAX_PRICE_CENTS = 1_000_000_000;
const MAX_NAME_LENGTH = 200;
const MAX_BODY_BYTES = 64 * 1024;

const cefasUrl = (process.env.CEFAS_URL ?? 'http://127.0.0.1:8080').replace(/\/+$/, '');
const host = process.env.HOST ?? '127.0.0.1';
const port = Number(process.env.PORT ?? 8084);

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const invalid = () => new HttpError(400, 'Invalid product');
const notFound = () => new HttpError(404, 'Product not found');

async function cefas(path, payload) {
  try {
    const response = await fetch(`${cefasUrl}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(5000),
    });
    if (response.status !== 200) {
      await response.body?.cancel();
      return { status: response.status };
    }
    return { status: 200, body: await response.json() };
  } catch (error) {
    console.error(`CefasDB ${path} failed:`, error.message);
    throw new HttpError(502, 'CefasDB request failed');
  }
}

function unexpected(status) {
  return new HttpError(502, `CefasDB returned HTTP ${status}`);
}

const key = (id) => ({ id: { S: id } });

async function write(product, condition) {
  const { status } = await cefas('/v1/PutItem', {
    table: TABLE,
    condition,
    item: { id: { S: product.id }, name: { S: product.name }, priceCents: { N: String(product.priceCents) } },
  });
  if (status !== 200 && status !== 412) throw unexpected(status);
  return status === 200;
}

async function readProduct(id) {
  const { status, body } = await cefas('/v1/GetItem', { table: TABLE, key: key(id), consistency: 'strong' });
  if (status !== 200 || typeof body?.found !== 'boolean') throw unexpected(status);
  if (!body.found) throw notFound();
  const name = body.item?.name?.S;
  const priceCents = Number(body.item?.priceCents?.N);
  if (typeof name !== 'string' || !Number.isSafeInteger(priceCents)) {
    throw new HttpError(502, 'Invalid stored product');
  }
  return { id, name, priceCents };
}

async function deleteProduct(id) {
  const { status } = await cefas('/v1/DeleteItem', { table: TABLE, key: key(id), condition: 'attribute_exists(id)' });
  if (status === 412) throw notFound();
  if (status !== 200) throw unexpected(status);
}

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw invalid();
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw invalid();
  }
}

export function parseProduct(fields, id = fields?.id) {
  if (fields === null || typeof fields !== 'object' || Array.isArray(fields)) throw invalid();
  const { name, priceCents } = fields;
  if (typeof id !== 'string' || !ID.test(id)
      || typeof name !== 'string' || name.trim() === '' || [...name].length > MAX_NAME_LENGTH
      || !Number.isInteger(priceCents) || priceCents < 0 || priceCents > MAX_PRICE_CENTS) {
    throw invalid();
  }
  return { id, name, priceCents };
}

function send(res, status, body) {
  if (body === undefined) {
    res.writeHead(status).end();
    return;
  }
  const payload = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) });
  res.end(payload);
}

async function ready(res) {
  try {
    const response = await fetch(`${cefasUrl}/readyz`, { signal: AbortSignal.timeout(3000) });
    await response.body?.cancel();
    if (response.ok) return send(res, 204);
  } catch {
    // Reported as not ready below.
  }
  send(res, 503, { error: 'CefasDB is not ready' });
}

async function route(req, res) {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (pathname === '/readyz' && req.method === 'GET') return ready(res);
  if (pathname === '/products') {
    if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
    const product = parseProduct(await readJson(req));
    if (!(await write(product, 'attribute_not_exists(id)'))) throw new HttpError(409, 'Product already exists');
    res.setHeader('location', `/products/${product.id}`);
    return send(res, 201, product);
  }
  const match = /^\/products\/([^/]+)$/.exec(pathname);
  if (!match) return send(res, 404, { error: 'Not found' });
  if (!['GET', 'PUT', 'DELETE'].includes(req.method)) return send(res, 405, { error: 'Method not allowed' });
  let id;
  try {
    id = decodeURIComponent(match[1]);
  } catch {
    id = '';
  }
  if (!ID.test(id)) throw notFound();
  if (req.method === 'GET') return send(res, 200, await readProduct(id));
  if (req.method === 'DELETE') {
    await deleteProduct(id);
    return send(res, 204);
  }
  const product = parseProduct(await readJson(req), id);
  if (!(await write(product, 'attribute_exists(id)'))) throw notFound();
  return send(res, 200, product);
}

async function createTable() {
  const { status } = await cefas('/v1/tables', { name: TABLE, keySchema: { pk: 'id' } });
  if (status !== 201 && status !== 409) throw new Error(`CefasDB table creation returned HTTP ${status}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await createTable();
  const server = createServer((req, res) => {
    route(req, res).catch((error) => {
      if (error instanceof HttpError) return send(res, error.status, { error: error.message });
      console.error(error);
      send(res, 500, { error: 'Internal error' });
    });
  });
  server.listen(port, host, () => console.log(`Listening on http://${host}:${port}`));
  process.on('SIGTERM', () => server.close());
}
