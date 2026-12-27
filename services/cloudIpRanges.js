/**
 * Faixas oficiais de nuvem (AWS + Google Cloud) para identificar revisão
 * rodando em datacenter. Baixa as listas públicas dos provedores na
 * subida do servidor e renova a cada 24h; em falha, mantém a última
 * lista boa (ou nenhuma, sem quebrar o servidor).
 *
 * A busca é binária sobre intervalos numéricos ordenados — sem rede
 * por requisição e sem depender do ISP da geo (que vem vazio atrás da
 * Cloudflare).
 */
const AWS_RANGES_URL = 'https://ip-ranges.amazonaws.com/ip-ranges.json';
const GCP_RANGES_URL = 'https://www.gstatic.com/ipranges/cloud.json';
const REFRESH_MS = 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 15000;

let intervals = []; // [{ start, end }] ordenado por start (números IPv4)
let loadedAt = 0;
let timer = null;

function ipv4ToNum(ip) {
  const parts = String(ip || '').split('.');
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    const v = Number(p);
    if (!Number.isInteger(v) || v < 0 || v > 255) return null;
    n = n * 256 + v;
  }
  return n;
}

function cidrToInterval(cidr) {
  const [base, bitsRaw] = String(cidr || '').split('/');
  const start = ipv4ToNum(base);
  if (start === null) return null;
  const bits = bitsRaw === undefined ? 32 : parseInt(bitsRaw, 10);
  if (!Number.isInteger(bits) || bits < 0 || bits > 32) return null;
  const size = Math.pow(2, 32 - bits);
  const aligned = Math.floor(start / size) * size;
  return { start: aligned, end: aligned + size - 1 };
}

/** Constrói intervalos ordenados e sem sobreposição a partir de CIDRs. */
function buildIntervals(cidrs) {
  const raw = [];
  for (const c of cidrs || []) {
    const iv = cidrToInterval(c);
    if (iv) raw.push(iv);
  }
  raw.sort((a, b) => a.start - b.start || a.end - b.end);
  const merged = [];
  for (const iv of raw) {
    const last = merged[merged.length - 1];
    if (last && iv.start <= last.end + 1) {
      if (iv.end > last.end) last.end = iv.end;
    } else {
      merged.push({ ...iv });
    }
  }
  return merged;
}

function isInIntervals(list, ip) {
  const n = ipv4ToNum(String(ip || '').replace(/^::ffff:/, ''));
  if (n === null || !list || list.length === 0) return false;
  let lo = 0;
  let hi = list.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const iv = list[mid];
    if (n < iv.start) hi = mid - 1;
    else if (n > iv.end) lo = mid + 1;
    else return true;
  }
  return false;
}

async function fetchJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function refreshCloudIpRanges() {
  const cidrs = [];
  try {
    const aws = await fetchJson(AWS_RANGES_URL);
    for (const p of aws.prefixes || []) {
      if (p && (p.service === 'AMAZON' || p.service === 'EC2') && p.ip_prefix) cidrs.push(p.ip_prefix);
    }
  } catch (e) {
    console.warn('[CloudRanges] AWS:', e.message);
  }
  try {
    const gcp = await fetchJson(GCP_RANGES_URL);
    for (const p of gcp.prefixes || []) {
      if (p && p.ipv4Prefix) cidrs.push(p.ipv4Prefix);
    }
  } catch (e) {
    console.warn('[CloudRanges] GCP:', e.message);
  }
  if (cidrs.length === 0) return false;
  intervals = buildIntervals(cidrs);
  loadedAt = Date.now();
  console.log(`[CloudRanges] ${intervals.length} intervalos de nuvem carregados.`);
  return true;
}

function startCloudIpRanges() {
  refreshCloudIpRanges().catch(() => {});
  if (!timer) {
    timer = setInterval(() => refreshCloudIpRanges().catch(() => {}), REFRESH_MS);
    if (timer.unref) timer.unref();
  }
}

function isCloudIp(ip) {
  return isInIntervals(intervals, ip);
}

module.exports = {
  startCloudIpRanges,
  refreshCloudIpRanges,
  isCloudIp,
  _buildIntervals: buildIntervals,
  _isInIntervals: isInIntervals,
  _getLoadedAt: () => loadedAt
};
