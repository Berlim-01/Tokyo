const express = require('express');
const path = require('path');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { Pool } = require('pg');
const { randomUUID } = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;

if (!process.env.DATABASE_URL) {
  console.error('Configure DATABASE_URL no Render.');
  process.exit(1);
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production'
    ? { rejectUnauthorized: false }
    : false
});

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "https:"],
      frameSrc: ["'self'"],
      mediaSrc: ["'self'", "https:"],
      connectSrc: ["'self'"]
    }
  }
}));
app.use(express.json({ limit: '20kb' }));

const apiLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 150,
  standardHeaders: true,
  legacyHeaders: false
});
app.use('/api', apiLimit);
app.use(express.static(path.join(__dirname, 'public')));

function validarId(id) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id || ''));
}

function safeCharacter(c) {
  return {
    id: c.id,
    name: c.name,
    class: c.class,
    specialty: c.specialty,
    coins: c.coins,
    xp: c.xp,
    level: c.level,
    battle_wins: c.battle_wins || 0,
    created_at: c.created_at
  };
}

async function buscarPersonagem(id) {
  const result = await pool.query('SELECT * FROM characters WHERE id=$1', [id]);
  return result.rows[0];
}

async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS characters (
      id UUID PRIMARY KEY,
      name VARCHAR(20) NOT NULL,
      class VARCHAR(30) NOT NULL,
      specialty VARCHAR(30) NOT NULL,
      coins INTEGER NOT NULL DEFAULT 100,
      xp INTEGER NOT NULL DEFAULT 0,
      level INTEGER NOT NULL DEFAULT 1,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    ALTER TABLE characters ADD COLUMN IF NOT EXISTS battle_wins INTEGER NOT NULL DEFAULT 0;

    CREATE TABLE IF NOT EXISTS missions (
      id SERIAL PRIMARY KEY,
      title VARCHAR(80) NOT NULL,
      description VARCHAR(240) NOT NULL,
      reward INTEGER NOT NULL,
      xp_reward INTEGER NOT NULL,
      active BOOLEAN NOT NULL DEFAULT TRUE
    );

    CREATE TABLE IF NOT EXISTS character_inventory (
      id SERIAL PRIMARY KEY,
      character_id UUID NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
      item_name VARCHAR(60) NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      UNIQUE(character_id, item_name)
    );

    CREATE TABLE IF NOT EXISTS character_missions (
      id SERIAL PRIMARY KEY,
      character_id UUID NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
      mission_id INTEGER NOT NULL REFERENCES missions(id),
      completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(character_id, mission_id)
    );

    CREATE TABLE IF NOT EXISTS battles (
      id UUID PRIMARY KEY,
      character_id UUID NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
      enemy_name VARCHAR(60) NOT NULL,
      enemy_hp INTEGER NOT NULL,
      enemy_max_hp INTEGER NOT NULL,
      player_hp INTEGER NOT NULL,
      player_max_hp INTEGER NOT NULL,
      status VARCHAR(12) NOT NULL DEFAULT 'active',
      turn INTEGER NOT NULL DEFAULT 1,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    ALTER TABLE battles ADD COLUMN IF NOT EXISTS enemy_attack INTEGER NOT NULL DEFAULT 12;
  `);

  const count = await pool.query('SELECT COUNT(*)::int AS n FROM missions');
  if (count.rows[0].n === 0) {
    await pool.query(`
      INSERT INTO missions (title, description, reward, xp_reward)
      VALUES
      ('Primeiro contato','Conheça o painel e prepare seu personagem.',50,30),
      ('Plano em equipe','Complete seu primeiro desafio.',90,55),
      ('Operação noturna','Conclua esta missão especial.',140,85)
    `);
  }
  console.log('Banco TOKYO RPG preparado.');
}


app.get('/api/music/search', async (req, res) => {
  const term = String(req.query.q || '').trim().slice(0, 100);
  if (term.length < 2) {
    return res.status(400).json({ error: 'Digite pelo menos 2 caracteres para pesquisar.' });
  }
  try {
    const url = new URL('https://itunes.apple.com/search');
    url.searchParams.set('term', term);
    url.searchParams.set('entity', 'song');
    url.searchParams.set('limit', '12');
    url.searchParams.set('country', 'br');
    const response = await fetch(url, { headers: { 'User-Agent': 'TOKYO-RPG/3.0' } });
    if (!response.ok) throw new Error('Serviço de música indisponível.');
    const payload = await response.json();
    const tracks = (payload.results || []).map(track => ({
      id: track.trackId,
      title: track.trackName,
      artist: track.artistName,
      album: track.collectionName || '',
      artwork: track.artworkUrl100 || '',
      previewUrl: track.previewUrl || '',
      trackUrl: track.trackViewUrl || ''
    }));
    return res.json({ ok: true, results: tracks });
  } catch (error) {
    console.error('MUSIC SEARCH:', error);
    return res.status(502).json({ error: 'Não foi possível pesquisar músicas agora. Tente novamente.' });
  }
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, app: 'TOKYO RPG', version: '3.0.0', system: 'ONLINE' });
});

app.post('/api/characters', async (req, res) => {
  const name = String(req.body.name || '').trim();
  const characterClass = String(req.body.class || '');
  const specialty = String(req.body.specialty || '');
  const classes = ['Estrategista', 'Especialista', 'Explorador', 'Líder'];
  const specialties = ['Inteligência', 'Tecnologia', 'Negociação', 'Resistência'];

  if (name.length < 2 || name.length > 20) {
    return res.status(400).json({ error: 'Nome deve ter entre 2 e 20 caracteres.' });
  }
  if (!classes.includes(characterClass)) {
    return res.status(400).json({ error: 'Classe inválida.' });
  }
  if (!specialties.includes(specialty)) {
    return res.status(400).json({ error: 'Especialidade inválida.' });
  }

  try {
    const result = await pool.query(
      `INSERT INTO characters (id,name,class,specialty)
       VALUES ($1,$2,$3,$4) RETURNING *`,
      [randomUUID(), name, characterClass, specialty]
    );
    return res.status(201).json({
      ok: true,
      message: 'Personagem criado!',
      character: safeCharacter(result.rows[0])
    });
  } catch (error) {
    console.error('CREATE CHARACTER:', error);
    return res.status(500).json({ error: 'Erro ao criar personagem.' });
  }
});

app.get('/api/characters/:id', async (req, res) => {
  const id = req.params.id;
  if (!validarId(id)) return res.status(400).json({ error: 'Identificador inválido.' });

  try {
    const character = await buscarPersonagem(id);
    if (!character) return res.status(404).json({ error: 'Personagem não encontrado.' });

    const [missions, completed, inventory] = await Promise.all([
      pool.query(`
        SELECT m.id,m.title,m.description,m.reward,m.xp_reward,
        (cm.id IS NOT NULL) AS completed
        FROM missions m
        LEFT JOIN character_missions cm
          ON cm.mission_id=m.id AND cm.character_id=$1
        WHERE m.active=true ORDER BY m.id
      `, [id]),
      pool.query('SELECT COUNT(*)::int AS n FROM character_missions WHERE character_id=$1', [id]),
      pool.query('SELECT item_name,quantity FROM character_inventory WHERE character_id=$1 ORDER BY item_name', [id])
    ]);

    return res.json({
      ok: true,
      character: safeCharacter(character),
      missions: missions.rows,
      completedMissions: completed.rows[0].n,
      inventory: inventory.rows
    });
  } catch (error) {
    console.error('LOAD CHARACTER:', error);
    return res.status(500).json({ error: 'Erro ao carregar personagem.' });
  }
});

app.get('/api/missions', async (_req, res) => {
  try {
    const result = await pool.query('SELECT * FROM missions WHERE active=true ORDER BY id');
    return res.json({ missions: result.rows });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Erro ao carregar missões.' });
  }
});

app.post('/api/characters/:id/missions/:missionId/complete', async (req, res) => {
  const id = req.params.id;
  const missionId = Number(req.params.missionId);
  if (!validarId(id) || !Number.isInteger(missionId) || missionId < 1) {
    return res.status(400).json({ error: 'Dados inválidos.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const character = await client.query('SELECT * FROM characters WHERE id=$1 FOR UPDATE', [id]);
    if (!character.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Personagem não encontrado.' });
    }

    const mission = await client.query('SELECT * FROM missions WHERE id=$1 AND active=true', [missionId]);
    if (!mission.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Missão não encontrada.' });
    }

    const already = await client.query(
      'SELECT id FROM character_missions WHERE character_id=$1 AND mission_id=$2',
      [id, missionId]
    );
    if (already.rows.length) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Missão já concluída.' });
    }

    await client.query(
      'INSERT INTO character_missions (character_id,mission_id) VALUES ($1,$2)',
      [id, missionId]
    );

    const reward = mission.rows[0].reward;
    const xp = mission.rows[0].xp_reward;
    const updated = await client.query(`
      UPDATE characters
      SET coins=coins+$1, xp=xp+$2, level=1+FLOOR((xp+$2)/200)::int
      WHERE id=$3 RETURNING *
    `, [reward, xp, id]);

    await client.query('COMMIT');
    return res.json({ ok: true, message: 'Missão concluída!', character: safeCharacter(updated.rows[0]) });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('COMPLETE MISSION:', error);
    return res.status(500).json({ error: 'Erro ao concluir missão.' });
  } finally {
    client.release();
  }
});

app.post('/api/characters/:id/shop/buy', async (req, res) => {
  const id = req.params.id;
  if (!validarId(id)) return res.status(400).json({ error: 'Personagem inválido.' });

  const prices = { 'Kit de agente': 80, 'Dossiê secreto': 120, 'Emblema Tokyo': 200 };
  const item = String(req.body.item || '');
  const price = prices[item];
  if (!price) return res.status(400).json({ error: 'Item inválido.' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const character = await client.query(
      'UPDATE characters SET coins=coins-$1 WHERE id=$2 AND coins >= $1 RETURNING *',
      [price, id]
    );
    if (!character.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(400).json({ error: 'Personagem não encontrado ou créditos insuficientes.' });
    }

    await client.query(`
      INSERT INTO character_inventory (character_id,item_name,quantity)
      VALUES ($1,$2,1)
      ON CONFLICT (character_id,item_name)
      DO UPDATE SET quantity=character_inventory.quantity+1
    `, [id, item]);

    await client.query('COMMIT');
    return res.json({ ok: true, message: 'Compra realizada!', character: safeCharacter(character.rows[0]) });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('SHOP:', error);
    return res.status(500).json({ error: 'Falha na compra.' });
  } finally {
    client.release();
  }
});

app.get('/api/ranking', async (_req, res) => {
  try {
    const result = await pool.query(`
      SELECT name,class,level,xp,battle_wins
      FROM characters
      ORDER BY level DESC,xp DESC,battle_wins DESC,created_at ASC
      LIMIT 20
    `);
    return res.json({ ranking: result.rows });
  } catch (error) {
    console.error('RANKING:', error);
    return res.status(500).json({ error: 'Erro ao carregar ranking.' });
  }
});

const enemies = [
  { name: 'Berlim', hp: 105, attack: 13 },
  { name: 'Professor', hp: 120, attack: 15 },
  { name: 'Nairobi', hp: 95, attack: 12 },
  { name: 'Denver', hp: 115, attack: 16 },
  { name: 'Rio', hp: 90, attack: 11 },
  { name: 'Helsinki', hp: 145, attack: 18 },
  { name: 'Palermo', hp: 135, attack: 17 },
  { name: 'Guarda de Elite', hp: 125, attack: 16 },
  { name: 'Agente Rival', hp: 85, attack: 10 },
  { name: 'Chefe da Operação', hp: 165, attack: 20 }
];

app.get('/api/characters/:id/battle', async (req, res) => {
  const id = req.params.id;
  if (!validarId(id)) return res.status(400).json({ error: 'Identificador inválido.' });
  try {
    const result = await pool.query(
      `SELECT * FROM battles WHERE character_id=$1
       ORDER BY created_at DESC LIMIT 1`, [id]
    );
    return res.json({ battle: result.rows[0] || null });
  } catch (error) {
    console.error('GET BATTLE:', error);
    return res.status(500).json({ error: 'Erro ao consultar combate.' });
  }
});

app.post('/api/characters/:id/battle/start', async (req, res) => {
  const id = req.params.id;
  if (!validarId(id)) return res.status(400).json({ error: 'Identificador inválido.' });
  try {
    const character = await buscarPersonagem(id);
    if (!character) return res.status(404).json({ error: 'Personagem não encontrado.' });

    const active = await pool.query(
      `SELECT * FROM battles WHERE character_id=$1 AND status='active'
       ORDER BY created_at DESC LIMIT 1`, [id]
    );
    if (active.rows[0]) return res.json({ battle: active.rows[0], message: 'Você já tem um combate em andamento.' });

    const wins = Number(character.battle_wins || 0);
    const enemyTemplate = enemies[Math.floor(Math.random() * enemies.length)];
    const scaling = Math.min(45, Math.floor(wins / 2) * 5 + Math.max(0, Number(character.level) - 1) * 2);
    const enemyHp = enemyTemplate.hp + Math.floor(Math.random() * 31) + scaling;
    const enemyAttack = enemyTemplate.attack + Math.floor(Math.random() * 7) + Math.floor(scaling / 12);
    const hp = 100 + Number(character.level) * 10;
    const result = await pool.query(`
      INSERT INTO battles
      (id,character_id,enemy_name,enemy_hp,enemy_max_hp,enemy_attack,player_hp,player_max_hp,status,turn)
      VALUES ($1,$2,$3,$4,$4,$5,$6,$6,'active',1) RETURNING *
    `, [randomUUID(), id, enemyTemplate.name, enemyHp, enemyAttack, hp]);
    return res.status(201).json({ battle: result.rows[0], message: 'Combate iniciado!' });
  } catch (error) {
    console.error('START BATTLE:', error);
    return res.status(500).json({ error: 'Não foi possível iniciar o combate.' });
  }
});

app.post('/api/characters/:id/battle/action', async (req, res) => {
  const id = req.params.id;
  const action = String(req.body.action || '');
  if (!validarId(id) || !['attack', 'defend'].includes(action)) {
    return res.status(400).json({ error: 'Ação inválida.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const battleResult = await client.query(
      `SELECT * FROM battles WHERE character_id=$1 AND status='active'
       ORDER BY created_at DESC LIMIT 1 FOR UPDATE`, [id]
    );
    const battle = battleResult.rows[0];
    if (!battle) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Nenhum combate ativo.' });
    }

    const enemyAttack = Number(battle.enemy_attack || 12);
    let enemyHp = battle.enemy_hp;
    let playerHp = battle.player_hp;
    let message = '';

    if (action === 'attack') {
      const damage = 18 + Math.floor(Math.random() * 13);
      enemyHp = Math.max(0, enemyHp - damage);
      message = `Você realizou uma ação estratégica e causou ${damage} pontos de dano.`;
    } else {
      message = 'Você se preparou e reduziu o impacto da próxima ação rival.';
    }

    if (enemyHp <= 0) {
      await client.query(
        `UPDATE battles SET enemy_hp=0,status='won',turn=turn+1 WHERE id=$1`, [battle.id]
      );
      const updated = await client.query(`
        UPDATE characters
        SET coins=coins+(100+level*10), xp=xp+75,
            level=1+FLOOR((xp+75)/200)::int,
            battle_wins=battle_wins+1
        WHERE id=$1 RETURNING *
      `, [id]);
      await client.query('COMMIT');
      return res.json({
        battle: { ...battle, enemy_hp: 0, player_hp: playerHp, status: 'won' },
        character: safeCharacter(updated.rows[0]),
        message: message + ' Vitória! Você recebeu créditos e XP.'
      });
    }

    const reduction = action === 'defend' ? 0.45 : 1;
    const enemyDamage = Math.max(1, Math.floor(enemyAttack * reduction));
    playerHp = Math.max(0, playerHp - enemyDamage);
    const status = playerHp <= 0 ? 'lost' : 'active';

    const updatedBattle = await client.query(`
      UPDATE battles
      SET enemy_hp=$1,player_hp=$2,status=$3,turn=turn+1
      WHERE id=$4 RETURNING *
    `, [enemyHp, playerHp, status, battle.id]);

    await client.query('COMMIT');
    return res.json({
      battle: updatedBattle.rows[0],
      message: message + (status === 'lost'
        ? ' A rodada terminou. Você pode iniciar um novo combate.'
        : ` O rival respondeu. Seu personagem perdeu ${enemyDamage} pontos de energia.`)
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('BATTLE ACTION:', error);
    return res.status(500).json({ error: 'Erro ao processar ação do combate.' });
  } finally {
    client.release();
  }
});

// Fallback para a página principal (compatível com Express 4 e 5).
app.use((req, res, next) => {
  if (req.method !== 'GET' || req.path.startsWith('/api/')) return next();
  return res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.use((err, _req, res, _next) => {
  console.error('ERRO NÃO TRATADO:', err);
  res.status(500).json({ error: 'Erro interno do servidor.' });
});

initDb()
  .then(() => {
    app.listen(PORT, () => console.log(`TOKYO RPG 3.0 rodando na porta ${PORT}`));
  })
  .catch(error => {
    console.error('Falha ao iniciar banco:', error);
    process.exit(1);
  });
