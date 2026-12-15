import { createServer } from 'node:http';

const endpoint = (process.env.CEFAS_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');
const table = 'node_preferences';

async function post(path, payload, expected) {
  const response = await fetch(`${endpoint}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(3000),
  });
  if (!expected.includes(response.status)) {
    const detail = await response.text();
    throw new Error(`${path}: HTTP ${response.status} ${detail.trim()}`);
  }
  return response;
}

async function save(id, { theme, emailDigest }) {
  await (await post('/v1/PutItem', {
    table,
    item: { id: { S: id }, preferences: { M: { theme: { S: theme }, emailDigest: { BOOL: emailDigest } } } },
  }, [200])).text();
}

async function load(id) {
  const response = await post('/v1/GetItem', {
    table, key: { id: { S: id } }, consistency: 'strong',
  }, [200]);
  const { found, item } = await response.json();
  if (found === false) return null;
  const preferences = item?.preferences?.M;
  if (found !== true || typeof preferences?.theme?.S !== 'string' || typeof preferences?.emailDigest?.BOOL !== 'boolean') {
    throw new Error('/v1/GetItem: invalid preferences document');
  }
  return { theme: preferences.theme.S, emailDigest: preferences.emailDigest.BOOL };
}

async function main() {
  await (await post('/v1/tables', { name: table, keySchema: { pk: 'id' } }, [201, 409])).text();
  await save('demo-user', { theme: 'dark', emailDigest: false });
  if (process.argv[2] !== '--serve') {
    console.log(JSON.stringify(await example()));
    return;
  }

  const server = createServer(async (request, response) => {
    if (request.url !== '/preferences') {
      response.writeHead(404).end();
      return;
    }
    if (request.method !== 'GET') {
      response.writeHead(405, { allow: 'GET' }).end();
      return;
    }
    try {
      const result = await example();
      response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(result));
    } catch (error) {
      console.error('Preferences lookup failed:', error);
      response.writeHead(503, { 'content-type': 'text/plain' }).end('CefasDB read failed');
    }
  });
  server.listen(8080, '0.0.0.0', () => console.log('Serving preferences on :8080'));
}

async function example() {
  const [saved, missing] = await Promise.all([load('demo-user'), load('not-seeded')]);
  return { saved, missing };
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
