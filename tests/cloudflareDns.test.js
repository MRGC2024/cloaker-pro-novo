const test = require('node:test');
const assert = require('node:assert/strict');
const { matchZone, recordNameForHost, normalizeHost } = require('../services/cloudflareDns');
const { sealSecret, openSecret } = require('../services/secretBox');
const { getCnameTarget, getHostingMode, isValidHostname } = require('../services/cnameTarget');
const { extractCustomDomains } = require('../services/renderDomains');

test('matchZone escolhe a zona mais específica', () => {
  const zones = [
    { id: '1', name: 'com.br' },
    { id: '2', name: 'loja.com.br' },
    { id: '3', name: 'outra.com' }
  ];
  assert.deepEqual(matchZone('go.loja.com.br', zones), { id: '2', name: 'loja.com.br' });
  assert.deepEqual(matchZone('loja.com.br', zones), { id: '2', name: 'loja.com.br' });
  assert.equal(matchZone('fora.net', zones), null);
});

test('recordNameForHost usa @ no domínio raiz', () => {
  assert.equal(recordNameForHost('loja.com.br', 'loja.com.br'), '@');
  assert.equal(recordNameForHost('go.loja.com.br', 'loja.com.br'), 'go');
  assert.equal(normalizeHost('https://Go.Loja.com.br/path'), 'go.loja.com.br');
});

test('sealSecret e openSecret preservam o token', () => {
  const sealed = sealSecret('cf-token-exemplo');
  assert.notEqual(sealed, 'cf-token-exemplo');
  assert.equal(openSecret(sealed), 'cf-token-exemplo');
  assert.equal(openSecret('lixo'), '');
});

test('getCnameTarget aceita host do Render e ignora domínio custom', () => {
  const prev = {
    APP_CNAME_TARGET: process.env.APP_CNAME_TARGET,
    RENDER_EXTERNAL_HOSTNAME: process.env.RENDER_EXTERNAL_HOSTNAME,
    RAILWAY_STATIC_URL: process.env.RAILWAY_STATIC_URL,
    RENDER: process.env.RENDER
  };
  process.env.APP_CNAME_TARGET = 'https://painel.exemplo.com';
  process.env.RENDER_EXTERNAL_HOSTNAME = 'cloaker-pro.onrender.com';
  delete process.env.RAILWAY_STATIC_URL;
  assert.equal(getCnameTarget(), 'cloaker-pro.onrender.com');
  assert.equal(getHostingMode('cloaker-pro.onrender.com'), 'render');
  for (const [key, value] of Object.entries(prev)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

test('isValidHostname recusa caminho e IP', () => {
  assert.equal(isValidHostname('go.loja.com.br'), true);
  assert.equal(isValidHostname('https://go.loja.com.br/r/1'), true);
  assert.equal(isValidHostname('localhost'), false);
  assert.equal(isValidHostname('127.0.0.1'), false);
});

test('extractCustomDomains lê lista e criação do Render', () => {
  const listed = extractCustomDomains([
    { customDomain: { id: 'cdm_1', name: 'go.loja.com', verificationStatus: 'unverified' }, cursor: 'abc' }
  ]);
  assert.equal(listed[0].name, 'go.loja.com');
  const created = extractCustomDomains([
    { id: 'cdm_2', name: 'loja.com', verificationStatus: 'unverified' },
    { id: 'cdm_3', name: 'www.loja.com', verificationStatus: 'unverified' }
  ]);
  assert.equal(created.length, 2);
  assert.equal(created[0].name, 'loja.com');
});
