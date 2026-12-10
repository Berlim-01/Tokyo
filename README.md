# TOKYO RPG 3.0

Projeto simples para Node.js/Render. A interface fica em `public/`, o servidor em `server.js` e a trilha MP3 já está em `public/audio/tenho-medo-reverb.mp3`.

## Rodar localmente
1. Instale Node.js.
2. Execute `npm install`.
3. Execute `npm start`.
4. Abra `http://localhost:3000`.

## Render
Crie um Web Service ligado ao repositório. Build command: `npm install`. Start command: `npm start`.

O progresso do jogo fica salvo no navegador do jogador (localStorage). A pesquisa de músicas abre resultados do YouTube em nova aba. A reprodução automática com som pode ser bloqueada pelo navegador; nesse caso, toque em Tocar uma vez.

A pasta `public/audio` precisa ser mantida ao enviar o projeto.
