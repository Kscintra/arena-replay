// Arena Replay — 3 PWAs separados: Jogador /, Arena /arena/, Admin /admin/
(function(){
  var area=(document.body&&document.body.dataset.area)||'jogador';
  var cfg={jogador:{sw:'/sw.js',scope:'/',nome:'Arena Replay Jogador'},
           arena:{sw:'/arena/sw.js',scope:'/arena/',nome:'Arena Replay Arena'},
           admin:{sw:'/admin/sw.js',scope:'/admin/',nome:'Arena Replay Admin'}}[area];
  if(!cfg)return;
  if('serviceWorker' in navigator){
    window.addEventListener('load',function(){navigator.serviceWorker.register(cfg.sw,{scope:cfg.scope}).catch(function(){});});
  }
  var standalone=window.matchMedia('(display-mode: standalone)').matches||window.navigator.standalone;
  if(standalone)return;
  var deferred=null,btn=null;
  function showBtn(onClick){
    if(btn)return;
    btn=document.createElement('button');
    btn.type='button';btn.textContent='📲 Instalar app';
    btn.style.cssText='position:fixed;right:14px;bottom:86px;z-index:9999;background:#B6FF00;color:#101010;border:0;border-radius:999px;padding:12px 18px;font:700 15px system-ui;box-shadow:0 6px 24px rgba(0,0,0,.45);cursor:pointer';
    btn.addEventListener('click',onClick);
    document.body.appendChild(btn);
  }
  window.addEventListener('beforeinstallprompt',function(e){
    e.preventDefault();deferred=e;
    showBtn(function(){if(!deferred)return;deferred.prompt();deferred.userChoice.then(function(){deferred=null;if(btn){btn.remove();btn=null;}});});
  });
  window.addEventListener('appinstalled',function(){if(btn){btn.remove();btn=null;}});
  var ios=/iphone|ipad|ipod/i.test(navigator.userAgent);
  if(ios){
    showBtn(function(){alert('Instalar '+cfg.nome+':\n1) Toque em Compartilhar\n2) Adicionar à Tela de Início\n3) Adicionar');});
  }
})();
