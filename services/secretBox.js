const crypto = require('crypto');

function boxKey() {
  const secret = process.env.SESSION_SECRET || 'cloaker-pro-secret-change-in-production';
  return crypto.createHash('sha256').update(String(secret)).digest();
}

function sealSecret(plain) {
  const text = String(plain || '');
  if (!text) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', boxKey(), iv);
  const enc = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, enc]).toString('base64');
}

function openSecret(sealed) {
  const raw = String(sealed || '').trim();
  if (!raw) return '';
  try {
    const buf = Buffer.from(raw, 'base64');
    if (buf.length < 29) return '';
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const enc = buf.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', boxKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
  } catch (_) {
    return '';
  }
}

module.exports = { sealSecret, openSecret };
