const { sealSecret, openSecret } = require('./secretBox');

const KEY_CLOUDFLARE = 'cloudflare_api_token_enc';
const KEY_RENDER = 'render_api_key_enc';

async function getSetting(db, key) {
  const row = await db.get('SELECT value FROM settings WHERE key = ?', [key]);
  return row && row.value != null ? String(row.value) : '';
}

async function upsertSetting(db, key, value) {
  const v = value != null ? String(value) : '';
  if (db.usePg) {
    await db.run(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
      [key, v]
    );
    return;
  }
  await db.run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [key, v]);
}

async function clearSetting(db, key) {
  await db.run('DELETE FROM settings WHERE key = ?', [key]);
}

function renderServiceId() {
  return String(process.env.RENDER_SERVICE_ID || '').trim();
}

async function loadIntegrations(db) {
  const cloudflareToken = openSecret(await getSetting(db, KEY_CLOUDFLARE))
    || String(process.env.CLOUDFLARE_API_TOKEN || '').trim();
  const renderApiKey = openSecret(await getSetting(db, KEY_RENDER))
    || String(process.env.RENDER_API_KEY || '').trim();
  const serviceId = renderServiceId();
  return {
    cloudflareToken,
    renderApiKey,
    renderServiceId: serviceId,
    cloudflareConnected: !!cloudflareToken,
    renderKeySaved: !!renderApiKey,
    renderServiceConfigured: !!serviceId,
    renderConnected: !!(renderApiKey && serviceId)
  };
}

async function saveCloudflareToken(db, token) {
  await upsertSetting(db, KEY_CLOUDFLARE, sealSecret(token));
}

async function clearCloudflareToken(db) {
  await clearSetting(db, KEY_CLOUDFLARE);
}

async function saveRenderApiKey(db, apiKey) {
  await upsertSetting(db, KEY_RENDER, sealSecret(apiKey));
}

async function clearRenderApiKey(db) {
  await clearSetting(db, KEY_RENDER);
}

function publicIntegrationStatus(integrations, hosting) {
  return {
    hosting: hosting || 'none',
    cloudflareConnected: !!integrations.cloudflareConnected,
    renderConnected: !!integrations.renderConnected,
    renderKeySaved: !!integrations.renderKeySaved,
    renderServiceConfigured: !!integrations.renderServiceConfigured
  };
}

module.exports = {
  loadIntegrations,
  saveCloudflareToken,
  clearCloudflareToken,
  saveRenderApiKey,
  clearRenderApiKey,
  publicIntegrationStatus
};
