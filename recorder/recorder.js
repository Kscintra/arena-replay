#!/usr/bin/env node
// Arena Replay Recorder — roda no notebook/mini PC da arena.
// Mantém buffer circular RTSP por câmera (FFmpeg, segmentos de 2s),
// recebe acionamentos (API na nuvem ou botão ESP32 na rede local),
// corta os últimos segundos e envia o MP4 para a plataforma.
const fs = require('fs'); const path = require('path'); const http = require('http');
const { spawn, execFile } = require('child_process');
const cfgPath = path.join(__dirname, 'config.json');
if (!fs.existsSync(cfgPath)) { console.error('Copie config.example.json para config.json e preencha.'); process.exit(1); }
const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
const FFMPEG = cfg.ffmpeg || 'ffmpeg';
const buffersDir = path.join(__dirname, 'buffers');
fs.mkdirSync(buffersDir, { recursive: true });
const headers = { 'Content-Type': 'application/json', 'x-recorder-token': cfg.recorderToken };
async function api(acao, body) {
  const r = await fetch(cfg.apiUrl.replace(/\/$/, '') + '/api/recorder' + (body ? '' : '?acao=' + acao),
    { method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify({ acao, ...body }) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.ok === false) throw new Error(d.erro || 'API ' + r.status);
  return d;
}
function iniciarBuffer(cam) {
  const dir = path.join(buffersDir, cam.quadraId); fs.mkdirSync(dir, { recursive: true });
  const args = ['-rtsp_transport', 'tcp', '-i', cam.rtsp, '-c', 'copy', '-f', 'segment',
    '-segment_time', '2', '-segment_wrap', '60', '-reset_timestamps', '1',
    '-strftime', '1', path.join(dir, '%Y%m%d%H%M%S.mp4')];
  const p = spawn(FFMPEG, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  p.stderr.on('data', () => {});
  p.on('exit', () => { console.log('Câmera caiu, reconectando em 5s:', cam.nome || cam.quadraId); setTimeout(() => iniciarBuffer(cam), 5000); });
  console.log('Buffer iniciado:', cam.nome || cam.quadraId);
  return p;
}
function segmentosNaJanela(quadraId, inicioMs, fimMs) {
  const dir = path.join(buffersDir, quadraId);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter(f => f.endsWith('.mp4')).sort()
    .map(f => ({ f: path.join(dir, f), t: fs.statSync(path.join(dir, f)).mtimeMs }))
    .filter(s => s.t >= inicioMs - 4000 && s.t <= fimMs + 4000).map(s => s.f);
}
function juntar(segmentos, saida) {
  return new Promise((resolve, reject) => {
    const lista = saida + '.txt';
    fs.writeFileSync(lista, segmentos.map(s => "file '" + s.replace(/'/g, "'\\''") + "'").join('\n'));
    execFile(FFMPEG, ['-y', '-f', 'concat', '-safe', '0', '-i', lista, '-c', 'copy', '-movflags', '+faststart', saida],
      err => { fs.rmSync(lista, { force: true }); err ? reject(err) : resolve(); });
  });
}
const processando = new Set();
async function processar(momento) {
  if (processando.has(momento.id)) return; processando.add(momento.id);
  try {
    await api('processando', { momento_id: momento.id });
    const acionado = new Date(momento.acionado_em).getTime();
    const espera = acionado + (momento.segundos_apos || 0) * 1000 + 2500 - Date.now();
    if (espera > 0) await new Promise(r => setTimeout(r, espera));
    const segs = segmentosNaJanela(momento.quadra_id, acionado - momento.janela_segundos * 1000, acionado + (momento.segundos_apos || 0) * 1000);
    if (!segs.length) throw new Error('Sem segmentos no buffer (câmera offline?)');
    const saida = path.join(buffersDir, 'clip-' + momento.id + '.mp4');
    await juntar(segs, saida);
    const up = await api('upload_url', { momento_id: momento.id });
    const r = await fetch(up.url, { method: 'PUT', headers: { 'Content-Type': 'video/mp4' }, body: fs.readFileSync(saida) });
    if (!r.ok) throw new Error('Upload falhou: ' + r.status);
    await api('confirmar', { momento_id: momento.id, path: up.path, duracao: momento.janela_segundos + (momento.segundos_apos || 0) });
    fs.rmSync(saida, { force: true });
    console.log('Momento pronto:', momento.id);
  } catch (e) {
    console.error('Erro no momento', momento.id, e.message);
    await api('erro', { momento_id: momento.id, mensagem: e.message }).catch(() => {});
  } finally { processando.delete(momento.id); }
}
async function ciclo() {
  try {
    await api('heartbeat', { nome: cfg.nome || 'Recorder notebook' });
    const d = await api('pendentes');
    for (const m of d.momentos) if (cfg.cameras.some(c => c.quadraId === m.quadra_id)) processar(m);
  } catch (e) { console.error('Sem internet/API, tentando de novo:', e.message); }
}
// Botão ESP32 na rede local: POST http://IP-DO-NOTEBOOK:8787/trigger {"codigo_dispositivo":"ESP-..."}
http.createServer(async (req, res) => {
  if (req.url === '/health') { res.end(JSON.stringify({ ok: true })); return; }
  if (req.method === 'POST' && req.url === '/trigger') {
    let body = ''; req.on('data', c => body += c); req.on('end', async () => {
      try { const d = await api('trigger', JSON.parse(body || '{}')); res.end(JSON.stringify(d)); ciclo(); }
      catch (e) { res.statusCode = 400; res.end(JSON.stringify({ ok: false, erro: e.message })); }
    }); return;
  }
  res.statusCode = 404; res.end('{}');
}).listen(cfg.portaLocal || 8787, () => console.log('Recorder ouvindo botão ESP32 na porta', cfg.portaLocal || 8787));
for (const cam of cfg.cameras) iniciarBuffer(cam);
ciclo(); setInterval(ciclo, 3000);
