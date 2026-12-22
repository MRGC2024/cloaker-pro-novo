function hostOnly(value) {
  return String(value || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '')
    .replace(/\.$/, '')
    .split(':')[0]
    .toLowerCase();
}

function isPublishHost(host) {
  return /\.railway\.app$/i.test(host) || /\.onrender\.com$/i.test(host);
}

function getCnameTarget() {
  const candidates = [
    process.env.APP_CNAME_TARGET,
    process.env.RENDER_EXTERNAL_HOSTNAME,
    process.env.RAILWAY_STATIC_URL
  ];
  for (const candidate of candidates) {
    const host = hostOnly(candidate);
    if (host && isPublishHost(host)) return host;
  }
  return '';
}

function getHostingMode(cnameTarget) {
  const host = hostOnly(cnameTarget || getCnameTarget());
  if (/\.onrender\.com$/i.test(host) || process.env.RENDER === 'true') return 'render';
  if (/\.railway\.app$/i.test(host)) return 'railway';
  return host ? 'custom' : 'none';
}

function isValidHostname(value) {
  const host = hostOnly(value);
  if (!host || host.length > 253) return false;
  if (host === 'localhost' || /^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return false;
  return /^(?=.{1,253}$)(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/i.test(host);
}

module.exports = { hostOnly, isPublishHost, getCnameTarget, getHostingMode, isValidHostname };
