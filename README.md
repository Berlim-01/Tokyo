# TOKYO RPG 3.0 — início

## Rodar localmente
1. Instale Node.js 20 ou superior.
2. No terminal, dentro da pasta do projeto: `npm install`
3. Defina `DEV_PASSWORD` e `SESSION_SECRET` como variáveis de ambiente.
4. Rode `npm start` e abra `http://localhost:3000`.

Exemplo Linux/macOS:
```bash
DEV_PASSWORD='uma-senha-forte' SESSION_SECRET='uma-chave-aleatoria-longa' npm start
```

## Render
- Serviço: Web Service / Node.
- Build command: `npm install`
- Start command: `npm start`
- Variáveis obrigatórias: `DEV_PASSWORD`, `SESSION_SECRET`.
- Para dados persistentes, conecte um PostgreSQL e defina `DATABASE_URL`.
- Para uploads persistentes, monte um Persistent Disk em `/var/data` e defina `UPLOAD_DIR=/var/data/uploads`, `DATA_DIR=/var/data`.
- `NODE_ENV=production`.

## Importante
Este pacote é uma base nova do site, não uma migração da database antiga. Não substitua a versão publicada antes de fazer backup e confirmar o formato da database atual. Sem `DATABASE_URL`, o modo local usa JSON; no Render, o disco do serviço pode ser efêmero.

O MP3 `public/audio/tenho-medo-reverb.mp3` é a trilha de fundo padrão. O site tenta iniciar a reprodução ao abrir; navegadores móveis podem bloquear autoplay com som, então o botão de reprodução permanece disponível. A seção “Pesquisar músicas” abre os resultados da pesquisa no YouTube em uma nova aba; ela não baixa nem incorpora automaticamente as músicas pesquisadas. O Painel DEV ainda pode trocar a trilha de fundo enviando outro arquivo de áudio.

O perfil configurado é https://www.instagram.com/jeffeewx/.
