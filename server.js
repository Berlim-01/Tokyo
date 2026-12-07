const express = require('express');
const path = require('path');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');
const { Pool } = require('pg');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET;
if (!process.env.DATABASE_URL || !JWT_SECRET) {
  console.error('Configure DATABASE_URL e JWT_SECRET antes de iniciar.');
  process.exit(1);
}
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false
});

app.use(helmet({ contentSecurityPolicy: {
  directives: {
    defaultSrc: ["'self'"],
    styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
    fontSrc: ["'self'", "https://fonts.gstatic.com"],
    scriptSrc: ["'self'"],
    imgSrc: ["'self'", "data:"],
    connectSrc: ["'self'"]
  }
}}));
app.use(express.json({ limit: '20kb' }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/api/auth', rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false }));

async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      name VARCHAR(32) NOT NULL,
      email VARCHAR(160) UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role VARCHAR(10) NOT NULL DEFAULT 'player',
      coins INTEGER NOT NULL DEFAULT 150,
      xp INTEGER NOT NULL DEFAULT 0,
      level INTEGER NOT NULL DEFAULT 1,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS inventory (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      item_name VARCHAR(60) NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      UNIQUE(user_id, item_name)
    );
    CREATE TABLE IF NOT EXISTS mission_completions (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      mission_id INTEGER NOT NULL,
      completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(user_id, mission_id)
    );
    CREATE TABLE IF NOT EXISTS missions (
      id SERIAL PRIMARY KEY,
      title VARCHAR(80) NOT NULL,
      description VARCHAR(240) NOT NULL,
      reward INTEGER NOT NULL,
      xp_reward INTEGER NOT NULL,
      active BOOLEAN NOT NULL DEFAULT TRUE
    );
  `);
  const count = await pool.query('SELECT COUNT(*)::int AS n FROM missions');
  if (count.rows[0].n === 0) {
    await pool.query(
      `INSERT INTO missions (title, description, reward, xp_reward) VALUES
       ('Primeiro contato', 'Conheça o painel e prepare seu personagem.', 50, 30),
       ('Plano em equipe', 'Entre no espírito de estratégia e complete seu primeiro desafio.', 90, 55),
       ('Operação noturna', 'Mostre consistência e conclua esta missão especial.', 140, 85)`
    );
  }
}

function auth(req, res, next) {
  const token = req.cookies.tokyo_session;
  if (!token) return res.status(401).json({ error: 'Entre na sua conta para continuar.' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.clearCookie('tokyo_session');
    return res.status(401).json({ error: 'Sua sessão expirou. Entre novamente.' });
  }
}
async function admin(req, res, next) {
  try {
    const result = await pool.query('SELECT role FROM users WHERE id = $1', [req.user.id]);
    if (result.rows[0]?.role !== 'admin') return res.status(403).json({ error: 'Acesso exclusivo da administração.' });
    next();
  } catch { res.status(500).json({ error: 'Não foi possível verificar a permissão.' }); }
}
function safeUser(row) {
  return { id: row.id, name: row.name, email: row.email, role: row.role, coins: row.coins, xp: row.xp, level: row.level };
}
function setSession(res, user) {
  const token = jwt.sign({ id: user.id }, JWT_SECRET, { expiresIn: '7d' });
  res.cookie('tokyo_session', token, {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production',
    maxAge: 7 * 24 * 60 * 60 * 1000
  });
}

app.get('/api/health', (_req, res) => res.json({ ok: true, app: 'TOKYO RPG', version: '2.0.0' }));

app.post('/api/auth/register', async (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (name.length < 2 || name.length > 32) return res.status(400).json({ error: 'O nome deve ter entre 2 e 32 caracteres.' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160) return res.status(400).json({ error: 'Informe um e-mail válido.' });
  if (password.length < 8 || password.length > 72) return res.status(400).json({ error: 'A senha precisa ter entre 8 e 72 caracteres.' });
  try {
    const hash = await bcrypt.hash(password, 12);
    const role = process.env.ADMIN_EMAIL && email === process.env.ADMIN_EMAIL.trim().toLowerCase() ? 'admin' : 'player';
    const result = await pool.query(
      'INSERT INTO users (name,email,password_hash,role) VALUES ($1,$2,$3,$4) RETURNING *',
      [name, email, hash, role]
    );
    setSession(res, result.rows[0]);
    res.status(201).json({ user: safeUser(result.rows[0]) });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'Este e-mail já está cadastrado.' });
    console.error(e); res.status(500).json({ error: 'Erro ao criar a conta.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  try {
    const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
    const user = result.rows[0];
    if (!user || !(await bcrypt.compare(password, user.password_hash))) return res.status(401).json({ error: 'E-mail ou senha incorretos.' });
    setSession(res, user);
    res.json({ user: safeUser(user) });
  } catch (e) { console.error(e); res.status(500).json({ error: 'Não foi possível entrar.' }); }
});

app.post('/api/auth/logout', (_req, res) => {
  res.clearCookie('tokyo_session', { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' });
  res.json({ ok: true });
});
app.get('/api/me', auth, async (req, res) => {
  const result = await pool.query('SELECT * FROM users WHERE id = $1', [req.user.id]);
  if (!result.rows[0]) return res.status(401).json({ error: 'Conta não encontrada.' });
  res.json({ user: safeUser(result.rows[0]) });
});

app.get('/api/dashboard', auth, async (req, res) => {
  const [u, missions, completed, inventory] = await Promise.all([
    pool.query('SELECT * FROM users WHERE id=$1', [req.user.id]),
    pool.query('SELECT m.*, (mc.id IS NOT NULL) AS completed FROM missions m LEFT JOIN mission_completions mc ON mc.mission_id=m.id AND mc.user_id=$1 WHERE m.active=true ORDER BY m.id', [req.user.id]),
    pool.query('SELECT COUNT(*)::int AS n FROM mission_completions WHERE user_id=$1', [req.user.id]),
    pool.query('SELECT item_name, quantity FROM inventory WHERE user_id=$1 ORDER BY item_name', [req.user.id])
  ]);
  res.json({ user: safeUser(u.rows[0]), missions: missions.rows, completedMissions: completed.rows[0].n, inventory: inventory.rows });
});

app.post('/api/missions/:id/complete', auth, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Missão inválida.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const mission = await client.query('SELECT * FROM missions WHERE id=$1 AND active=true FOR UPDATE', [id]);
    if (!mission.rows[0]) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Missão não encontrada.' }); }
    const already = await client.query('SELECT id FROM mission_completions WHERE user_id=$1 AND mission_id=$2', [req.user.id, id]);
    if (already.rows.length) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'Você já concluiu esta missão.' }); }
    await client.query('INSERT INTO mission_completions (user_id,mission_id) VALUES ($1,$2)', [req.user.id, id]);
    const updated = await client.query(
      'UPDATE users SET coins=coins+$1, xp=xp+$2, level=1+FLOOR((xp+$2)/200)::int WHERE id=$3 RETURNING *',
      [mission.rows[0].reward, mission.rows[0].xp_reward, req.user.id]
    );
    await client.query('COMMIT');
    res.json({ user: safeUser(updated.rows[0]), message: 'Missão concluída! Recompensa adicionada.' });
  } catch (e) { await client.query('ROLLBACK'); console.error(e); res.status(500).json({ error: 'Não foi possível concluir a missão.' }); }
  finally { client.release(); }
});

app.post('/api/shop/buy', auth, async (req, res) => {
  const items = { 'Kit de agente': 80, 'Dossiê secreto': 120, 'Emblema Tokyo': 200 };
  const item = String(req.body.item || '');
  const price = items[item];
  if (!price) return res.status(400).json({ error: 'Item inválido.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const user = await client.query('UPDATE users SET coins=coins-$1 WHERE id=$2 AND coins >= $1 RETURNING *', [price, req.user.id]);
    if (!user.rows[0]) { await client.query('ROLLBACK'); return res.status(400).json({ error: 'Moedas insuficientes.' }); }
    await client.query(
      `INSERT INTO inventory (user_id,item_name,quantity) VALUES ($1,$2,1)
       ON CONFLICT (user_id,item_name) DO UPDATE SET quantity=inventory.quantity+1`,
      [req.user.id, item]
    );
    await client.query('COMMIT');
    res.json({ user: safeUser(user.rows[0]), message: `${item} comprado!` });
  } catch (e) { await client.query('ROLLBACK'); console.error(e); res.status(500).json({ error: 'Falha na compra.' }); }
  finally { client.release(); }
});

app.get('/api/ranking', auth, async (_req, res) => {
  const result = await pool.query('SELECT name,level,xp FROM users ORDER BY level DESC,xp DESC LIMIT 10');
  res.json({ ranking: result.rows });
});

app.get('/api/admin/overview', auth, admin, async (_req, res) => {
  const [users, missions] = await Promise.all([
    pool.query('SELECT id,name,email,role,coins,level,created_at FROM users ORDER BY created_at DESC LIMIT 100'),
    pool.query('SELECT * FROM missions ORDER BY id')
  ]);
  res.json({ users: users.rows, missions: missions.rows });
});
app.patch('/api/admin/users/:id/coins', auth, admin, async (req, res) => {
  const id = Number(req.params.id), amount = Number(req.body.amount);
  if (!Number.isInteger(id) || !Number.isInteger(amount) || amount < -10000 || amount > 10000 || amount === 0)
    return res.status(400).json({ error: 'Informe uma quantidade inteira entre -10000 e 10000, diferente de zero.' });
  const result = await pool.query('UPDATE users SET coins=GREATEST(0,coins+$1) WHERE id=$2 RETURNING id,name,coins', [amount, id]);
  if (!result.rows[0]) return res.status(404).json({ error: 'Jogador não encontrado.' });
  res.json({ player: result.rows[0] });
});
app.post('/api/admin/missions', auth, admin, async (req, res) => {
  const title = String(req.body.title || '').trim(), description = String(req.body.description || '').trim();
  const reward = Number(req.body.reward), xp = Number(req.body.xp);
  if (title.length < 3 || title.length > 80 || description.length < 5 || description.length > 240 ||
      !Number.isInteger(reward) || reward < 0 || reward > 5000 || !Number.isInteger(xp) || xp < 0 || xp > 5000)
    return res.status(400).json({ error: 'Confira os dados da missão.' });
  const result = await pool.query('INSERT INTO missions (title,description,reward,xp_reward) VALUES ($1,$2,$3,$4) RETURNING *', [title,description,reward,xp]);
  res.status(201).json({ mission: result.rows[0] });
});
app.patch('/api/admin/missions/:id/toggle', auth, admin, async (req, res) => {
  const result = await pool.query('UPDATE missions SET active=NOT active WHERE id=$1 RETURNING *', [Number(req.params.id)]);
  if (!result.rows[0]) return res.status(404).json({ error: 'Missão não encontrada.' });
  res.json({ mission: result.rows[0] });
});

app.get('*', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

initDb().then(() => app.listen(PORT, () => console.log(`TOKYO RPG rodando na porta ${PORT}`)))
  .catch(err => { console.error('Falha ao iniciar banco:', err); process.exit(1); });
