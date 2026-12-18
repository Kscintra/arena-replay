# Arena Replay — Vercel + Supabase + Recorder no notebook

Sistema de momentos esportivos: jogador aperta o **Botão do Golaço** (celular ou botão físico ESP32), o **Recorder** no notebook da arena corta os últimos segundos do buffer da câmera RTSP e o vídeo aparece para o jogador baixar/compartilhar. Sem vídeos simulados: sem câmera/Recorder, o momento fica pendente e o painel aceita upload manual de MP4.

## Estrutura
- `index.html` — área do jogador (PWA): quadra, código/QR da partida, Botão do Golaço, meus momentos, código de compra, planos.
- `arena/index.html` — Painel da Arena (PIN): arenas, quadras, câmeras RTSP/ONVIF, botões ESP32, partidas, momentos + upload MP4, pedidos Pix, chave Pix.
- `admin/index.html` — Admin (PIN próprio): tudo do painel + planos/preços e logs. (Suspensão de arena via API `suspender_arena`.)
- `api/publico.js` — jogador: estado, golaço (anti-repetição 10s), pedido Pix, acesso por código.
- `api/painel.js` — PIN + CRUD + confirmar Pix (gera código do comprador) + upload assinado.
- `api/recorder.js` — Recorder/ESP32 com header `x-recorder-token`: pendentes, heartbeat, trigger do botão, upload assinado, confirmar/erro.
- `schema.sql` — tabelas, planos nos preços do pedido, RLS sem policies públicas, bucket privado `clips`.
- `recorder/` — programa do notebook (Node ≥18 + FFmpeg, sem dependências).

## Deploy (quando autorizar — nada foi publicado ainda)
1. **Supabase**: criar projeto `arena-replay` em sa-east-1 e rodar `schema.sql` no SQL Editor.
   - ⚠️ Plano Free permite **2 projetos ativos** e hoje já há `sistema-barbearia` (NexAgenda) e `ipa-prime` ativos, com `leilao-centavos` pausado. Para criar o do Arena Replay: pausar um deles ou fazer upgrade Pro.
2. **GitHub**: subir esta pasta (sem `recorder/config.json` nem `recorder/buffers/`).
3. **Vercel**: importar o repo e cadastrar as envs (valores só na Vercel, nunca no código/chat):
   - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
   - `SESSION_SECRET` (aleatório forte)
   - `ARENA_PIN` (PIN do Painel da Arena), `ADMIN_PIN` (PIN do Admin)
   - `RECORDER_TOKEN` (token que o Recorder e o ESP32 usam)
4. Deploy e testar: `/` jogador, `/arena/`, `/admin/`.

## Recorder no notebook da arena
1. Instalar Node.js ≥18 e FFmpeg; deixar o notebook ligado e na mesma rede das câmeras.
2. Copiar a pasta `recorder/` para o notebook.
3. Copiar `config.example.json` para `config.json` e preencher: `apiUrl` do site, `recorderToken` igual à env da Vercel, e cada câmera com `quadraId` (UUID mostrado no painel) e URL RTSP da câmera (`rtsp://usuario:senha@IP:554/stream1` — quem gera é a câmera IP; Wi-Fi só modelos com RTSP, ex. Intelbras/Hikvision/Dahua).
4. Rodar `iniciar.bat` (Windows) ou `./iniciar.sh`. Ele mantém buffer circular de segmentos de 2s por câmera, consulta acionamentos a cada 3s, espera os segundos após o lance, junta o clipe com FFmpeg, envia ao Supabase Storage e confirma na API. Sem internet, tenta de novo no ciclo seguinte (buffer local continua).
5. **Botão ESP32**: POST JSON `{"codigo_dispositivo":"ESP-..."}` (código gerado no painel) para `http://IP-DO-NOTEBOOK:8787/trigger` na rede local, ou direto para `POST /api/recorder` com header `x-recorder-token` e `{"acao":"trigger","codigo_dispositivo":"ESP-..."}`.

## Pagamento
Pedido por vídeo com Pix copia e cola (chave cadastrada no painel) e confirmação manual da arena, que gera o código de acesso individual do comprador — mesmo modelo honesto do NexAgenda hoje. Mercado Pago automático é etapa futura (precisa conta/credenciais do dono).

## Privacidade/LGPD
Vídeos em bucket privado, acesso só por URL assinada temporária; jogador vê grátis, os da partida cujo código digitou e o que comprou. Retenção padrão de 30 dias (`expira_em`); avisar na arena que há gravação. IA (detecção de gol etc.) é módulo futuro, não incluído.


## Paridade com o card
Antes do deploy desta versão, rodar `migracao-paridade.sql` uma vez no SQL Editor do Supabase (colunas/tabela jogadores). Interface igual ao card: Jogador só vê a pílula Jogador; Arena/Admin atrás do PIN com as três pílulas.

## 3 PWAs instaláveis (ícones diferentes)
- **Jogador** `/` — ícone play verde; manifest `/manifest.webmanifest`, SW `/sw.js` (escopo `/`).
- **Arena** (dono da quadra) `/arena/` — ícone quadra; manifest `/arena/manifest.webmanifest`, SW `/arena/sw.js` (escopo `/arena/`).
- **Admin** (dono da plataforma) `/admin/` — ícone engrenagem; manifest `/admin/manifest.webmanifest`, SW `/admin/sw.js` (escopo `/admin/`).
Cada um instala separado na tela inicial (botão "📲 Instalar app"; iPhone: Compartilhar → Adicionar à Tela de Início). SWs cacheiam só a casca da própria área, nunca `/api/`.
