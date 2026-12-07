# TOKYO RPG V2.0

Jogo web demonstrativo com cadastro, personagem, carteira virtual, missões, inventário, ranking e painel administrativo.

## Requisitos
- Node.js 20+
- PostgreSQL
- Conta em um serviço de hospedagem (o `render.yaml` prepara uma implantação no Render)

## Executar localmente
1. Instale Node.js e PostgreSQL.
2. Crie um banco chamado `tokyo_rpg`.
3. Copie `.env.example` para `.env` e ajuste `DATABASE_URL`, `JWT_SECRET` e `ADMIN_EMAIL`.
4. No terminal, dentro da pasta do projeto:
   ```bash
   npm install
   npm start
   ```
5. Abra `http://localhost:3000`.

## Publicar no Render
1. Envie esta pasta para um repositório GitHub.
2. No Render, escolha **New > Blueprint** e conecte o repositório.
3. O Render lerá `render.yaml` e criará o serviço e banco de dados.
4. Preencha `ADMIN_EMAIL` com o mesmo e-mail que será usado na primeira conta administrativa.
5. Faça o deploy. Abra o endereço gerado pelo Render.

**Importante:** confira os preços e limites atuais do Render antes de confirmar. O plano gratuito de banco pode ter limitações e não é indicado para guardar dados importantes por longo prazo. Para produção, configure backups e um banco com persistência adequada.

## Administrador
A conta cujo e-mail corresponder exatamente a `ADMIN_EMAIL` recebe o papel de administrador ao se cadastrar. Cadastre essa conta primeiro e mantenha o e-mail privado. Não compartilhe senhas nem tokens.

## Segurança e escopo
- Senhas são armazenadas com hash bcrypt.
- Sessão usa cookie HttpOnly e JWT.
- Rotas administrativas verificam o papel no banco.
- O jogo usa créditos fictícios sem valor monetário real.
- Este projeto é uma base inicial: antes de abrir ao público, adicione verificação de e-mail, recuperação de senha, proteção contra abuso, monitoramento e política de privacidade.
- Não existe integração com WhatsApp ou Spotify nesta versão.
