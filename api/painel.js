const { json, sb, signedUrl, uploadUrl, token, auth, pinOk, codigo, log } = require('./_lib');
const TABELAS = ['arenas', 'quadras', 'cameras', 'botoes', 'partidas', 'planos', 'momentos'];
module.exports = async (req, res) => {
  try {
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    if (b.acao === 'login') {
      const area = b.area === 'admin' ? 'admin' : 'arena';
      if (!pinOk(b.pin, area)) return json(res, 401, { ok: false, erro: 'PIN inválido' });
      return json(res, 200, { ok: true, token: token(area), area });
    }
    const sessao = auth(req);
    if (!sessao) return json(res, 401, { ok: false, erro: 'Faça login com o PIN' });
    if (b.acao === 'listar') {
      const [arenas, quadras, cameras, botoes, partidas, momentos, pedidos, planos, cfg, logs, recorders, jogadores] = await Promise.all([
        sb('arenas?select=*&order=criado_em'), sb('quadras?select=*&order=criado_em'), sb('cameras?select=*'),
        sb('botoes?select=*'), sb('partidas?select=*&order=criado_em.desc&limit=50'),
        sb('momentos?select=*&order=acionado_em.desc&limit=100'), sb('pedidos?select=*&order=criado_em.desc&limit=100'),
        sb('planos?select=*&order=preco'), sb('configuracoes?select=*'),
        sessao.area === 'admin' ? sb('logs?select=*&order=criado_em.desc&limit=50') : Promise.resolve([]),
        sb('recorders?select=*'), sb('jogadores?select=*&order=criado_em.desc')]);
      for (const m of momentos) if (m.status === 'pronto') m.video_url = await signedUrl(m.storage_path);
      return json(res, 200, { ok: true, area: sessao.area, arenas, quadras, cameras, botoes, partidas, momentos, pedidos, planos, configuracoes: cfg, logs, recorders, jogadores });
    }
    if (b.acao === 'salvar' && TABELAS.includes(b.tabela)) {
      if (b.tabela === 'planos' && sessao.area !== 'admin') return json(res, 403, { ok: false, erro: 'Só o Admin edita planos' });
      const dados = { ...(b.dados || {}) };
      if (b.tabela === 'partidas' && !dados.codigo) dados.codigo = codigo(6);
      if (b.tabela === 'botoes' && !dados.codigo_dispositivo) dados.codigo_dispositivo = 'ESP-' + codigo(8);
      const r = dados.id
        ? await sb(b.tabela + '?id=eq.' + dados.id, { method: 'PATCH', body: dados })
        : await sb(b.tabela, { method: 'POST', body: dados });
      await log('salvar', b.tabela);
      return json(res, 200, { ok: true, registro: r[0] });
    }
    if (b.acao === 'excluir' && [...TABELAS, 'momentos'].includes(b.tabela)) {
      await sb(b.tabela + '?id=eq.' + b.id, { method: 'DELETE', prefer: 'return=minimal' });
      return json(res, 200, { ok: true });
    }
    if (b.acao === 'suspender_arena') {
      if (sessao.area !== 'admin') return json(res, 403, { ok: false, erro: 'Só o Admin suspende arena' });
      await sb('arenas?id=eq.' + b.id, { method: 'PATCH', body: { suspensa: !!b.suspensa } });
      return json(res, 200, { ok: true });
    }
    if (b.acao === 'confirmar_pedido') {
      const cod = codigo(8);
      const r = await sb('pedidos?id=eq.' + b.id + '&status=eq.pendente', { method: 'PATCH', body: { status: 'confirmado', codigo_acesso: cod, confirmado_em: new Date().toISOString() } });
      if (!r.length) return json(res, 400, { ok: false, erro: 'Pedido já tratado' });
      return json(res, 200, { ok: true, codigo_acesso: cod });
    }
    if (b.acao === 'recusar_pedido') { await sb('pedidos?id=eq.' + b.id, { method: 'PATCH', body: { status: 'recusado' } }); return json(res, 200, { ok: true }); }
    if (b.acao === 'upload_url') {
      const path = 'momentos/' + b.momento_id + '.mp4';
      return json(res, 200, { ok: true, path, url: await uploadUrl(path) });
    }
    if (b.acao === 'confirmar_clip') {
      await sb('momentos?id=eq.' + b.momento_id, { method: 'PATCH', body: { status: 'pronto', storage_path: b.path, duracao_segundos: b.duracao || null, titulo: b.titulo || undefined, pronto_em: new Date().toISOString() } });
      return json(res, 200, { ok: true });
    }
    if (b.acao === 'salvar_config') {
      if (sessao.area !== 'admin' && String(b.chave).startsWith('ai_')) return json(res,403,{ok:false,erro:'Só o Admin'});
      await sb('configuracoes',{method:'POST',prefer:'resolution=merge-duplicates,return=representation',body:{chave:b.chave,valor:b.valor}});
      return json(res,200,{ok:true});
    }
    if (b.acao === 'atualizar_momento') {
      const dados={}; for(const k of ['titulo','gratis','preco','status']) if(k in b) dados[k]=b[k];
      await sb('momentos?id=eq.'+b.id,{method:'PATCH',body:dados}); return json(res,200,{ok:true});
    }
    if (b.acao === 'heartbeat') {
      await sb('cameras?quadra_id=eq.'+b.quadra_id,{method:'PATCH',body:{online:true,ultimo_sinal:new Date().toISOString()}});
      await log('recorder','Heartbeat quadra '+b.quadra_id); return json(res,200,{ok:true});
    }
    if (b.acao === 'salvar_pix') {
      await sb('configuracoes', { method: 'POST', prefer: 'resolution=merge-duplicates,return=representation', body: { chave: 'pix', valor: b.pix } });
      return json(res, 200, { ok: true });
    }
    return json(res, 400, { ok: false, erro: 'Ação inválida' });
  } catch (e) { return json(res, 500, { ok: false, erro: e.message }); }
};
