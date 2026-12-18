const crypto = require('crypto');
const SB = () => (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const KEY = () => process.env.SUPABASE_SERVICE_ROLE_KEY || '';
function json(res, code, obj) { res.statusCode = code; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(obj)); }
async function sb(path, opts = {}) {
  const r = await fetch(SB() + '/rest/v1/' + path, { method: opts.method || 'GET',
    headers: { apikey: KEY(), Authorization: 'Bearer ' + KEY(), 'Content-Type': 'application/json', Prefer: opts.prefer || 'return=representation' },
    body: opts.body ? JSON.stringify(opts.body) : undefined });
  const t = await r.text(); let d = null; try { d = t ? JSON.parse(t) : null; } catch { d = t; }
  if (!r.ok) throw new Error('Supabase ' + r.status + ': ' + (d && d.message ? d.message : t));
  return d;
}
async function signedUrl(path, expires = 3600) {
  if (!path) return '';
  const r = await fetch(SB() + '/storage/v1/object/sign/clips/' + path, { method: 'POST',
    headers: { apikey: KEY(), Authorization: 'Bearer ' + KEY(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ expiresIn: expires }) });
  const d = await r.json().catch(() => ({}));
  return d.signedURL ? SB() + '/storage/v1' + d.signedURL : '';
}
async function uploadUrl(path) {
  const r = await fetch(SB() + '/storage/v1/object/upload/sign/clips/' + path, { method: 'POST',
    headers: { apikey: KEY(), Authorization: 'Bearer ' + KEY(), 'Content-Type': 'application/json' }, body: '{}' });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || !d.url) throw new Error('Não foi possível gerar upload do vídeo');
  return SB() + '/storage/v1' + d.url;
}
function secret() { return process.env.SESSION_SECRET || 'troque-session-secret'; }
function token(area) {
  const payload = Buffer.from(JSON.stringify({ area, exp: Date.now() + 12 * 3600e3 })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret()).update(payload).digest('base64url');
  return payload + '.' + sig;
}
function auth(req) {
  const h = req.headers.authorization || ''; const t = h.replace(/^Bearer\s+/i, '');
  const [p, s] = t.split('.'); if (!p || !s) return null;
  const ok = crypto.timingSafeEqual(Buffer.from(s), Buffer.from(crypto.createHmac('sha256', secret()).update(p).digest('base64url')));
  if (!ok) return null;
  const d = JSON.parse(Buffer.from(p, 'base64url').toString());
  return d.exp > Date.now() ? d : null;
}
function pinOk(pin, area) {
  const esperado = area === 'admin' ? (process.env.ADMIN_PIN || process.env.ARENA_PIN || '') : (process.env.ARENA_PIN || '');
  return !!esperado && String(pin || '') === String(esperado);
}
function recorderOk(req) {
  const esperado = process.env.RECORDER_TOKEN || '';
  return !!esperado && (req.headers['x-recorder-token'] || '') === esperado;
}
function codigo(n = 6) { return crypto.randomBytes(n).toString('hex').slice(0, n).toUpperCase(); }
async function log(tipo, mensagem) { try { await sb('logs', { method: 'POST', body: { tipo, mensagem: String(mensagem || '').slice(0, 500) } }); } catch {} }
// Pix copia e cola (EMV) simples
function emv(id, v) { return id + String(v.length).padStart(2, '0') + v; }
function crc16(str) { let c = 0xffff; for (let i = 0; i < str.length; i++) { c ^= str.charCodeAt(i) << 8; for (let j = 0; j < 8; j++) c = c & 0x8000 ? (c << 1) ^ 0x1021 : c << 1; c &= 0xffff; } return c.toString(16).toUpperCase().padStart(4, '0'); }
function pixPayload(cfg, valor, ref) {
  if (!cfg || !cfg.chave) return '';
  const nome = (cfg.nome || 'ARENA REPLAY').normalize('NFD').replace(/[\u0300-\u036f]/g, '').slice(0, 25).toUpperCase();
  const cidade = (cfg.cidade || 'JAU').normalize('NFD').replace(/[\u0300-\u036f]/g, '').slice(0, 15).toUpperCase();
  const mai = emv('00', 'br.gov.bcb.pix') + emv('01', cfg.chave);
  let p = emv('00', '01') + emv('26', mai) + emv('52', '0000') + emv('53', '986') +
    emv('54', Number(valor).toFixed(2)) + emv('58', 'BR') + emv('59', nome) + emv('60', cidade) +
    emv('62', emv('05', String(ref || 'ARENA').slice(0, 25))) + '6304';
  return p + crc16(p);
}
module.exports = { json, sb, signedUrl, uploadUrl, token, auth, pinOk, recorderOk, codigo, log, pixPayload };
