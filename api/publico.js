const { json, sb, signedUrl, codigo, pixPayload, log } = require('./_lib');
module.exports = async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'GET') {
      const cod = (url.searchParams.get('codigo') || '').trim().toUpperCase();
      const [arenas, quadras, planos, cfg] = await Promise.all([
        sb('arenas?select=id,nome,cidade,logo_url,whatsapp&suspensa=eq.false'),
        sb('quadras?select=id,arena_id,nome,modalidade,localizacao,janela_segundos,segundos_apos,preco_video,gratis&ativa=eq.true'),
        sb('planos?select=*&ativo=eq.true&order=preco'),
        sb('configuracoes?chave=eq.pix&select=valor')]);
      let partida = null;
      if (cod) { const p = await sb('partidas?codigo=eq.' + encodeURIComponent(cod) + '&ativa=eq.true&select=*'); partida = p[0] || null; }
      let filtro = 'status=in.(pronto,pendente,erro)';
      if (partida) filtro = 'status=in.(pronto,pendente,erro)&or=(gratis.eq.true,partida_id.eq.' + partida.id + ')';
      const momentos = await sb('momentos?select=id,quadra_id,partida_id,titulo,origem,status,gratis,preco,acionado_em,duracao_segundos,storage_path,janela_segundos,downloads&' + filtro + '&order=acionado_em.desc&limit=60');
      for (const m of momentos) { const liberado=m.gratis||(partida&&m.partida_id===partida.id); m.video_url=(m.status==='pronto'&&liberado)?await signedUrl(m.storage_path):null; delete m.storage_path; }
      return json(res, 200, { ok: true, arenas, quadras, planos, partida: partida ? { id: partida.id, quadra_id: partida.quadra_id, titulo: partida.titulo } : null, momentos, pix_chave: (cfg[0]&&cfg[0].valor&&cfg[0].valor.chave)||'' });
    }
    const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    if (b.acao === 'golaco') {
      const q = (await sb('quadras?id=eq.' + b.quadra_id + '&ativa=eq.true&select=*'))[0];
      if (!q) return json(res, 404, { ok: false, erro: 'Quadra não encontrada' });
      const recentes = await sb('momentos?quadra_id=eq.' + q.id + '&status=eq.pendente&acionado_em=gte.' + new Date(Date.now() - 10000).toISOString() + '&select=id');
      if (recentes.length) return json(res, 200, { ok: true, momento_id: recentes[0].id, repetido: true, mensagem: 'Momento já solicitado, processando…' });
      let partida_id = null;
      if (b.codigo) { const p = await sb('partidas?codigo=eq.' + encodeURIComponent(String(b.codigo).toUpperCase()) + '&select=id'); partida_id = p[0] ? p[0].id : null; }
      const m = (await sb('momentos', { method: 'POST', body: { quadra_id: q.id, partida_id, origem: 'celular', janela_segundos: q.janela_segundos, segundos_apos: q.segundos_apos, gratis: q.gratis, preco: q.preco_video, jogador_nome: b.nome || '', whatsapp: b.whatsapp || '' } }))[0];
      await log('golaco', 'Quadra ' + q.nome);
      return json(res, 200, { ok: true, momento_id: m.id, mensagem: 'Golaço salvo! Recuperando os últimos ' + q.janela_segundos + ' segundos.' });
    }
    if (b.acao === 'pedido') {
      const m = (await sb('momentos?id=eq.' + b.momento_id + '&status=eq.pronto&select=*'))[0];
      if (!m) return json(res, 404, { ok: false, erro: 'Vídeo não encontrado' });
      if (m.gratis) return json(res, 200, { ok: true, gratis: true, video_url: await signedUrl(m.storage_path) });
      const ref = 'AR' + codigo(10);
      const p = (await sb('pedidos', { method: 'POST', body: { momento_id: m.id, item: m.titulo||'Vídeo do lance', nome: b.nome || '', whatsapp: b.whatsapp || '', valor: m.preco, referencia: ref } }))[0];
      const cfg = (await sb('configuracoes?chave=eq.pix&select=valor'))[0];
      return json(res, 200, { ok: true, pedido_id: p.id, valor: m.preco, pix_copia_cola: pixPayload(cfg && cfg.valor, m.preco, ref), mensagem: 'Pague no Pix e aguarde a arena confirmar. Você recebe um código de acesso.' });
    }
    if (b.acao === 'jogador') {
      const ex = await sb('jogadores?whatsapp=eq.' + encodeURIComponent(b.whatsapp||'') + '&select=id');
      if (!ex.length) await sb('jogadores', { method:'POST', body:{ nome:b.nome||'', whatsapp:b.whatsapp||'', email:b.email||'' } });
      return json(res,200,{ok:true});
    }
    if (b.acao === 'download') {
      const m=(await sb('momentos?id=eq.'+b.momento_id+'&select=downloads'))[0];
      if(m) await sb('momentos?id=eq.'+b.momento_id,{method:'PATCH',body:{downloads:(m.downloads||0)+1}});
      return json(res,200,{ok:true});
    }
    if (b.acao === 'pedido_plano') {
      const pl=(await sb('planos?id=eq.'+b.plano_id+'&select=*'))[0];
      if(!pl) return json(res,404,{ok:false,erro:'Plano não encontrado'});
      const ref='AR'+codigo(10);
      const p=(await sb('pedidos',{method:'POST',body:{plano_id:pl.id,item:pl.nome,nome:b.nome||'',whatsapp:b.whatsapp||'',valor:pl.preco,referencia:ref}}))[0];
      const cfg=(await sb('configuracoes?chave=eq.pix&select=valor'))[0];
      return json(res,200,{ok:true,pedido_id:p.id,valor:pl.preco,pix_copia_cola:pixPayload(cfg&&cfg.valor,pl.preco,ref)});
    }
    if (b.acao === 'acesso') {
      const p = (await sb('pedidos?codigo_acesso=eq.' + encodeURIComponent(String(b.codigo || '').toUpperCase()) + '&status=eq.confirmado&select=*'))[0];
      if (!p) return json(res, 404, { ok: false, erro: 'Código inválido ou pagamento ainda não confirmado' });
      const m = (await sb('momentos?id=eq.' + p.momento_id + '&select=*'))[0];
      return json(res, 200, { ok: true, momento: m, video_url: await signedUrl(m.storage_path) });
    }
    return json(res, 400, { ok: false, erro: 'Ação inválida' });
  } catch (e) { return json(res, 500, { ok: false, erro: e.message }); }
};
