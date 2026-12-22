const RENDER_API = 'https://api.render.com/v1';

function renderConfig() {
  return {
    apiKey: (process.env.RENDER_API_KEY || '').trim(),
    serviceId: (process.env.RENDER_SERVICE_ID || '').trim()
  };
}

function extractCustomDomain(row) {
  if (!row || typeof row !== 'object') return null;
  if (row.customDomain && typeof row.customDomain === 'object') return row.customDomain;
  if (row.name || row.id) return row;
  return null;
}

function extractCustomDomains(payload) {
  if (!payload) return [];
  if (Array.isArray(payload)) return payload.map(extractCustomDomain).filter(Boolean);
  if (Array.isArray(payload.customDomains)) return payload.customDomains.map(extractCustomDomain).filter(Boolean);
  const one = extractCustomDomain(payload);
  return one ? [one] : [];
}

async function renderFetch(apiKey, path, options) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), (options && options.timeoutMs) || 15000);
  try {
    const res = await fetch(RENDER_API + path, {
      method: (options && options.method) || 'GET',
      headers: {
        Authorization: 'Bearer ' + apiKey,
        Accept: 'application/json',
        'Content-Type': 'application/json'
      },
      body: options && options.body ? JSON.stringify(options.body) : undefined,
      signal: ctrl.signal
    });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch (_) { json = null; }
    return { ok: res.ok, status: res.status, json, text };
  } catch (e) {
    const aborted = e && (e.name === 'AbortError' || e.code === 'ABORT_ERR');
    return { ok: false, status: 0, json: null, text: aborted ? 'Timeout ao chamar o Render.' : (e.message || 'Erro de rede ao chamar o Render.') };
  } finally {
    clearTimeout(timer);
  }
}

function renderError(out, fallback) {
  return (out.json && (out.json.message || out.json.error || out.json.id)) || out.text || fallback;
}

async function listRenderDomains(apiKey, serviceId) {
  const domains = [];
  let cursor = '';
  for (let page = 0; page < 20; page += 1) {
    const qs = new URLSearchParams({ limit: '100' });
    if (cursor) qs.set('cursor', cursor);
    const out = await renderFetch(apiKey, '/services/' + encodeURIComponent(serviceId) + '/custom-domains?' + qs.toString());
    if (!out.ok) return { ok: false, domains: [], error: renderError(out, 'Falha ao listar domínios no Render') };
    const batch = extractCustomDomains(out.json);
    domains.push(...batch);
    const rows = Array.isArray(out.json) ? out.json : [];
    const next = rows.length ? rows[rows.length - 1].cursor : '';
    if (!next || rows.length < 100) break;
    cursor = next;
  }
  return { ok: true, domains };
}

async function addRenderDomain(apiKey, serviceId, domain) {
  const name = String(domain || '').trim().toLowerCase();
  const out = await renderFetch(apiKey, '/services/' + encodeURIComponent(serviceId) + '/custom-domains', {
    method: 'POST',
    body: { name }
  });
  if (out.ok || out.status === 201) {
    const created = extractCustomDomains(out.json);
    const match = created.find((d) => String(d.name || '').toLowerCase() === name) || created[0] || { name };
    return { ok: true, domain: match, already: false, created };
  }
  const message = renderError(out, 'Não foi possível publicar o domínio no Render');
  if (out.status === 409 || /already|exist/i.test(message)) {
    const listed = await listRenderDomains(apiKey, serviceId);
    const found = (listed.domains || []).find((d) => String(d.name || '').toLowerCase() === name);
    return { ok: true, domain: found || { name }, already: true };
  }
  return { ok: false, error: message };
}

async function verifyRenderDomain(apiKey, serviceId, domain) {
  const out = await renderFetch(
    apiKey,
    '/services/' + encodeURIComponent(serviceId) + '/custom-domains/' + encodeURIComponent(domain) + '/verify',
    { method: 'POST' }
  );
  if (out.status === 202 || out.ok) return { ok: true };
  return { ok: false, error: renderError(out, 'Verificação ainda pendente') };
}

async function getRenderDomain(apiKey, serviceId, domain) {
  const out = await renderFetch(
    apiKey,
    '/services/' + encodeURIComponent(serviceId) + '/custom-domains/' + encodeURIComponent(domain)
  );
  if (!out.ok) return { ok: false, error: renderError(out, 'Domínio não encontrado no Render') };
  const found = extractCustomDomains(out.json)[0] || extractCustomDomain(out.json);
  return found ? { ok: true, domain: found } : { ok: false, error: 'Resposta inesperada do Render' };
}

async function removeRenderDomain(apiKey, serviceId, domain) {
  const out = await renderFetch(
    apiKey,
    '/services/' + encodeURIComponent(serviceId) + '/custom-domains/' + encodeURIComponent(domain),
    { method: 'DELETE' }
  );
  if (out.ok || out.status === 404 || out.status === 204) {
    return { ok: true, state: out.status === 404 ? 'absent' : 'removed' };
  }
  return { ok: false, state: 'failed', error: renderError(out, 'Falha ao remover no Render') };
}

async function verifyRenderCredentials(apiKey, serviceId) {
  const listed = await listRenderDomains(apiKey, serviceId);
  if (!listed.ok) return { ok: false, error: listed.error };
  return { ok: true, count: (listed.domains || []).length };
}

module.exports = {
  renderConfig,
  extractCustomDomains,
  listRenderDomains,
  addRenderDomain,
  verifyRenderDomain,
  getRenderDomain,
  removeRenderDomain,
  verifyRenderCredentials
};
