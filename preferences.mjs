const endpoint = (process.env.CEFAS_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');
const table = 'node_preferences';

async function post(path, payload, expected) {
  const response = await fetch(`${endpoint}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(5000),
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
  console.log(JSON.stringify({ saved: await load('demo-user'), missing: await load('not-seeded') }));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
