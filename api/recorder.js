const { json, sb, uploadUrl, recorderOk, log } = require('./_lib');
// API do Recorder (notebook na arena) e do botão ESP32.
// Header obrigatório: x-recorder-token = RECORDER_TOKEN (env da Vercel e config.json do Recorder)
module.exports = async (req, res) => {
  try {
    if (!recorderOk(req)) return json(res, 401, { ok: false, erro: 'Token do Recorder inválido' });
    const url = new URL(req.url, 'http://x');
    if (req.method === 'GET' && url.searchParams.get('acao') === 'pendentes') {
      const momentos = await sb('momentos?status=eq.pendente&select=id,quadra_id,janela_segundos,segundos_apos,acionado_em&order=acionado_em&limit=20');
      const quadras = await sb('quadras?select=id,nome');
      const cameras = await sb('cameras?select=id,quadra_id,nome,rtsp_url,fps,qualidade');
      return json(res, 200, { ok: true, momentos, quadras, cameras });
    }
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    if (b.acao === 'heartbeat') {
      await sb('recorders', { method: 'POST', body: { nome: b.nome || 'Recorder', online: true, ultimo_sinal: new Date().toISOString() } }).catch(() => {});
      if (Array.isArray(b.cameras_online)) for (const id of b.cameras_online)
        await sb('cameras?id=eq.' + id, { method: 'PATCH', body: { online: true, ultimo_sinal: new Date().toISOString() } }).catch(() => {});
      return json(res, 200, { ok: true });
    }
    if (b.acao === 'trigger') { // botão físico ESP32 (via Recorder ou direto)
      const botao = (await sb('botoes?codigo_dispositivo=eq.' + encodeURIComponent(b.codigo_dispositivo || '') + '&select=*'))[0];
      if (!botao) return json(res, 404, { ok: false, erro: 'Botão não cadastrado' });
      const q = (await sb('quadras?id=eq.' + botao.quadra_id + '&select=*'))[0];
      const recentes = await sb('momentos?quadra_id=eq.' + q.id + '&status=eq.pendente&acionado_em=gte.' + new Date(Date.now() - 10000).toISOString() + '&select=id');
      if (recentes.length) return json(res, 200, { ok: true, momento_id: recentes[0].id, repetido: true });
      const partida = (await sb('partidas?quadra_id=eq.' + q.id + '&ativa=eq.true&order=criado_em.desc&limit=1&select=id'))[0];
      const m = (await sb('momentos', { method: 'POST', body: { quadra_id: q.id, partida_id: partida ? partida.id : null, origem: 'botao', janela_segundos: q.janela_segundos, segundos_apos: q.segundos_apos, gratis: q.gratis, preco: q.preco_video } }))[0];
      await sb('botoes?id=eq.' + botao.id, { method: 'PATCH', body: { online: true, ultimo_sinal: new Date().toISOString() } }).catch(() => {});
      await log('botao', q.nome);
      return json(res, 200, { ok: true, momento_id: m.id });
    }
    if (b.acao === 'processando') { await sb('momentos?id=eq.' + b.momento_id, { method: 'PATCH', body: { status: 'processando' } }); return json(res, 200, { ok: true }); }
    if (b.acao === 'upload_url') {
      const path = 'momentos/' + b.momento_id + '.mp4';
      return json(res, 200, { ok: true, path, url: await uploadUrl(path) });
    }
    if (b.acao === 'confirmar') {
      await sb('momentos?id=eq.' + b.momento_id, { method: 'PATCH', body: { status: 'pronto', storage_path: b.path, duracao_segundos: b.duracao || null, pronto_em: new Date().toISOString() } });
      await log('clip_pronto', b.momento_id);
      return json(res, 200, { ok: true });
    }
    if (b.acao === 'erro') { await sb('momentos?id=eq.' + b.momento_id, { method: 'PATCH', body: { status: 'erro' } }); await log('clip_erro', b.mensagem || ''); return json(res, 200, { ok: true }); }
    return json(res, 400, { ok: false, erro: 'Ação inválida' });
  } catch (e) { return json(res, 500, { ok: false, erro: e.message }); }
};
