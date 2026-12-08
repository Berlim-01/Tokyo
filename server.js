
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
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      scriptSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: ["'self'"]
    }
  }
}));

app.use(express.json({ limit: '20kb' }));
app.use(express.static(path.join(__dirname, 'public')));

const apiLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 100,
  standardHeaders: true,
  legacyHeaders: false
});

app.use('/api', apiLimit);

// BANCO DE DADOS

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
  `);

  const count = await pool.query(
    'SELECT COUNT(*)::int AS n FROM missions'
  );

  if (count.rows[0].n === 0) {
    await pool.query(`
      INSERT INTO missions
      (title, description, reward, xp_reward)
      VALUES
      ('Primeiro contato',
       'Conheça o painel e prepare seu personagem.',
       50, 30),

      ('Plano em equipe',
       'Complete seu primeiro desafio.',
       90, 55),

      ('Operação noturna',
       'Conclua esta missão especial.',
       140, 85)
    `);
  }

  console.log('Banco TOKYO RPG preparado.');
}

// UTILIDADES

function validarId(id) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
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
    created_at: c.created_at
  };
}

async function buscarPersonagem(id) {
  const result = await pool.query(
    'SELECT * FROM characters WHERE id=$1',
    [id]
  );
  return result.rows[0];
}

// STATUS

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    app: 'TOKYO RPG',
    version: '2.0.0',
    system: 'CHARACTER SYSTEM'
  });
});

// CRIAR PERSONAGEM

app.post('/api/characters', async (req, res) => {

  const name = String(req.body.name || '').trim();
  const characterClass = String(req.body.class || '');
  const specialty = String(req.body.specialty || '');

  const classes = [
    'Estrategista',
    'Especialista',
    'Explorador',
    'Líder'
  ];

  const specialties = [
    'Inteligência',
    'Tecnologia',
    'Negociação',
    'Resistência'
  ];

  if (name.length < 2 || name.length > 20) {
    return res.status(400).json({
      error: 'Nome deve ter entre 2 e 20 caracteres.'
    });
  }

  if (!classes.includes(characterClass)) {
    return res.status(400).json({
      error: 'Classe inválida.'
    });
  }

  if (!specialties.includes(specialty)) {
    return res.status(400).json({
      error: 'Especialidade inválida.'
    });
  }

  try {
    const id = randomUUID();

    const result = await pool.query(
      `INSERT INTO characters
       (id, name, class, specialty)
       VALUES ($1,$2,$3,$4)
       RETURNING *`,
      [id, name, characterClass, specialty]
    );

    res.status(201).json({
      message: 'Personagem criado!',
      character: safeCharacter(result.rows[0])
    });

  } catch (error) {
    console.error(error);
    res.status(500).json({
      error: 'Erro ao criar personagem.'
    });
  }
});

// CONSULTAR PERSONAGEM E PAINEL

app.get('/api/characters/:id', async (req, res) => {

  const id = req.params.id;

  if (!validarId(id)) {
    return res.status(400).json({
      error: 'Identificador inválido.'
    });
  }

  try {
    const character = await buscarPersonagem(id);

    if (!character) {
      return res.status(404).json({
        error: 'Personagem não encontrado.'
      });
    }

    const [missions, completed, inventory] = await Promise.all([

      pool.query(`
        SELECT m.*,
        (cm.id IS NOT NULL) AS completed
        FROM missions m
        LEFT JOIN character_missions cm
        ON cm.mission_id=m.id
        AND cm.character_id=$1
        WHERE m.active=true
        ORDER BY m.id
      `, [id]),

      pool.query(`
        SELECT COUNT(*)::int AS n
        FROM character_missions
        WHERE character_id=$1
      `, [id]),

      pool.query(`
        SELECT item_name, quantity
        FROM character_inventory
        WHERE character_id=$1
        ORDER BY item_name
      `, [id])

    ]);

    res.json({
      character: safeCharacter(character),
      missions: missions.rows,
      completedMissions: completed.rows[0].n,
      inventory: inventory.rows
    });

  } catch (error) {
    console.error(error);
    res.status(500).json({
      error: 'Erro ao carregar personagem.'
    });
  }
});

// LISTAR MISSÕES

app.get('/api/missions', async (_req, res) => {
  try {
    const result = await pool.query(
      'SELECT * FROM missions WHERE active=true ORDER BY id'
    );

    res.json({ missions: result.rows });

  } catch (error) {
    console.error(error);
    res.status(500).json({
      error: 'Erro ao carregar missões.'
    });
  }
});

// CONCLUIR MISSÃO

app.post('/api/characters/:id/missions/:missionId/complete',
async (req, res) => {

  const id = req.params.id;
  const missionId = Number(req.params.missionId);

  if (!validarId(id) || !Number.isInteger(missionId)) {
    return res.status(400).json({
      error: 'Dados inválidos.'
    });
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const character = await client.query(
      'SELECT * FROM characters WHERE id=$1 FOR UPDATE',
      [id]
    );

    if (!character.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({
        error: 'Personagem não encontrado.'
      });
    }

    const mission = await client.query(
      'SELECT * FROM missions WHERE id=$1 AND active=true',
      [missionId]
    );

    if (!mission.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({
        error: 'Missão não encontrada.'
      });
    }

    const already = await client.query(
      `SELECT id FROM character_missions
       WHERE character_id=$1 AND mission_id=$2`,
      [id, missionId]
    );

    if (already.rows.length) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        error: 'Missão já concluída.'
      });
    }

    await client.query(
      `INSERT INTO character_missions
       (character_id, mission_id)
       VALUES ($1,$2)`,
      [id, missionId]
    );

    const reward = mission.rows[0].reward;
    const xp = mission.rows[0].xp_reward;

    const updated = await client.query(
      `UPDATE characters
       SET coins=coins+$1,
       xp=xp+$2,
       level=1+FLOOR((xp+$2)/200)::int
       WHERE id=$3
       RETURNING *`,
      [reward, xp, id]
    );

    await client.query('COMMIT');

    res.json({
      message: 'Missão concluída!',
      character: safeCharacter(updated.rows[0])
    });

  } catch (error) {
    await client.query('ROLLBACK');
    console.error(error);

    res.status(500).json({
      error: 'Erro ao concluir missão.'
    });

  } finally {
    client.release();
  }
});

// LOJA

app.post('/api/characters/:id/shop/buy', async (req, res) => {

  const id = req.params.id;

  if (!validarId(id)) {
    return res.status(400).json({
      error: 'Personagem inválido.'
    });
  }

  const items = {
    'Kit de agente': 80,
    'Dossiê secreto': 120,
    'Emblema Tokyo': 200
  };

  const item = String(req.body.item || '');
  const price = items[item];

  if (!price) {
    return res.status(400).json({
      error: 'Item inválido.'
    });
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const character = await client.query(
      `UPDATE characters
       SET coins=coins-$1
       WHERE id=$2 AND coins >= $1
       RETURNING *`,
      [price, id]
    );

    if (!character.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        error: 'Personagem não encontrado ou moedas insuficientes.'
      });
    }

    await client.query(
      `INSERT INTO character_inventory
       (character_id,item_name,quantity)
       VALUES ($1,$2,1)
       ON CONFLICT (character_id,item_name)
       DO UPDATE SET quantity=character_inventory.quantity+1`,
      [id, item]
    );

    await client.query('COMMIT');

    res.json({
      message: 'Compra realizada!',
      character: safeCharacter(character.rows[0])
    });

  } catch (error) {
    await client.query('ROLLBACK');
    console.error(error);

    res.status(500).json({
      error: 'Falha na compra.'
    });

  } finally {
    client.release();
  }
});

// RANKING

app.get('/api/ranking', async (_req, res) => {

  try {
    const result = await pool.query(`
      SELECT name, class, level, xp
      FROM characters
      ORDER BY level DESC, xp DESC
      LIMIT 20
    `);

    res.json({
      ranking: result.rows
    });

  } catch (error) {
    console.error(error);
    res.status(500).json({
      error: 'Erro ao carregar ranking.'
    });
  }
});

// PÁGINA PRINCIPAL

app.get('*', (_req, res) => {
  res.sendFile(
    path.join(__dirname, 'public', 'index.html')
  );
});

// INICIAR SERVIDOR

initDb()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`TOKYO RPG rodando na porta ${PORT}`);
    });
  })
  .catch(error => {
    console.error('Falha ao iniciar banco:', error);
    process.exit(1);
  });

