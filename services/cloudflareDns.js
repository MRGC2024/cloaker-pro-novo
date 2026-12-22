const CF_API = 'https://api.cloudflare.com/client/v4';

function normalizeHost(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/\.$/, '')
    .split(':')[0];
}

function matchZone(hostname, zones) {
  const host = normalizeHost(hostname);
  let best = null;
  for (const zone of zones || []) {
    const name = normalizeHost(zone && zone.name);
    if (!name) continue;
    if (host === name || host.endsWith('.' + name)) {
      if (!best || name.length > best.name.length) best = { id: zone.id, name };
    }
  }
  return best;
}

function recordNameForHost(hostname, zoneName) {
  const host = normalizeHost(hostname);
  const zone = normalizeHost(zoneName);
  if (!host || !zone) return '';
  if (host === zone) return '@';
  if (host.endsWith('.' + zone)) return host.slice(0, -(zone.length + 1));
  return host;
}

async function cfFetch(token, path, options) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), (options && options.timeoutMs) || 15000);
  try {
    const res = await fetch(CF_API + path, {
      method: (options && options.method) || 'GET',
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json'
      },
      body: options && options.body ? JSON.stringify(options.body) : undefined,
      signal: ctrl.signal
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.success === false) {
      const msg = (json.errors && json.errors[0] && (json.errors[0].message || json.errors[0].code)) || ('Cloudflare HTTP ' + res.status);
      const err = new Error(String(msg));
      err.status = res.status;
      throw err;
    }
    return json;
  } catch (e) {
    if (e && (e.name === 'AbortError' || e.code === 'ABORT_ERR')) {
      const err = new Error('Timeout ao chamar a Cloudflare.');
      err.status = 0;
      throw err;
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

async function verifyCloudflareToken(token) {
  let verifyError = null;
  try {
    const json = await cfFetch(token, '/user/tokens/verify');
    const status = json.result && json.result.status;
    if (status && status !== 'active') throw new Error('Token da Cloudflare inativo.');
    return { ok: true, status: status || 'active' };
  } catch (e) {
    verifyError = e;
  }
  try {
    const zones = await listCloudflareZones(token);
    return { ok: true, status: 'active', zones: zones.length, fallback: true };
  } catch (_) {
    throw verifyError;
  }
}

async function listCloudflareZones(token) {
  const zones = [];
  let page = 1;
  while (page <= 20) {
    const json = await cfFetch(token, '/zones?per_page=50&page=' + page);
    const batch = Array.isArray(json.result) ? json.result : [];
    zones.push(...batch.map((z) => ({ id: z.id, name: z.name, status: z.status })));
    const totalPages = json.result_info && json.result_info.total_pages ? json.result_info.total_pages : 1;
    if (page >= totalPages || batch.length === 0) break;
    page += 1;
  }
  return zones;
}

async function listRecords(token, zoneId, hostname) {
  const name = normalizeHost(hostname);
  const json = await cfFetch(token, '/zones/' + zoneId + '/dns_records?per_page=100&name=' + encodeURIComponent(name));
  return Array.isArray(json.result) ? json.result : [];
}

async function deleteRecord(token, zoneId, recordId) {
  await cfFetch(token, '/zones/' + zoneId + '/dns_records/' + recordId, { method: 'DELETE' });
}

async function upsertCname(token, zoneId, hostname, target) {
  const name = normalizeHost(hostname);
  const content = normalizeHost(target);
  const existing = await listRecords(token, zoneId, name);
  for (const rec of existing) {
    const type = String(rec.type || '').toUpperCase();
    if (type === 'A' || type === 'AAAA' || type === 'CNAME') {
      if (type === 'CNAME' && normalizeHost(rec.content) === content && rec.proxied === false) continue;
      await deleteRecord(token, zoneId, rec.id);
    }
  }
  const again = await listRecords(token, zoneId, name);
  const kept = again.find((rec) => String(rec.type).toUpperCase() === 'CNAME' && normalizeHost(rec.content) === content && rec.proxied === false);
  if (kept) return { action: 'kept', id: kept.id };
  const created = await cfFetch(token, '/zones/' + zoneId + '/dns_records', {
    method: 'POST',
    body: {
      type: 'CNAME',
      name,
      content,
      ttl: 1,
      proxied: false,
      comment: 'Cloaker — DNS only até o certificado do Render'
    }
  });
  return { action: 'created', id: created.result && created.result.id };
}

async function configureCloudflareHost(token, hostname, target) {
  const zones = await listCloudflareZones(token);
  const zone = matchZone(hostname, zones);
  if (!zone) {
    return { ok: false, found: false, error: 'Este domínio não está em nenhuma zona da Cloudflare conectada.' };
  }
  const cname = await upsertCname(token, zone.id, hostname, target);
  return {
    ok: true,
    found: true,
    zone: zone.name,
    record: recordNameForHost(hostname, zone.name),
    target: normalizeHost(target),
    action: cname.action
  };
}

async function removeCloudflareHost(token, hostname, target) {
  const zones = await listCloudflareZones(token);
  const zone = matchZone(hostname, zones);
  if (!zone) return { ok: true, removed: false };
  const records = await listRecords(token, zone.id, hostname);
  let removed = 0;
  for (const rec of records) {
    if (String(rec.type).toUpperCase() === 'CNAME' && normalizeHost(rec.content) === normalizeHost(target)) {
      await deleteRecord(token, zone.id, rec.id);
      removed += 1;
    }
  }
  return { ok: true, removed: removed > 0, zone: zone.name };
}

module.exports = {
  normalizeHost,
  matchZone,
  recordNameForHost,
  verifyCloudflareToken,
  listCloudflareZones,
  configureCloudflareHost,
  removeCloudflareHost
};
