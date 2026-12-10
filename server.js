const express = require("express");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");
const multer = require("multer");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { Pool } = require("pg");

const app = express();
const PORT = process.env.PORT || 3000;
const DEV_PASSWORD = process.env.DEV_PASSWORD;
const SESSION_SECRET = process.env.SESSION_SECRET;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, "public", "uploads");
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

if (!DEV_PASSWORD || !SESSION_SECRET) {
  console.warn("Configure DEV_PASSWORD and SESSION_SECRET nas variáveis de ambiente.");
}
const pool = process.env.DATABASE_URL
  ? new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_URL.includes("localhost") ? false : { rejectUnauthorized: false } })
  : null;
const localFile = path.join(DATA_DIR, "content.json");

app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, "public")));

async function initDb() {
  if (!pool) {
    if (!fs.existsSync(localFile)) fs.writeFileSync(localFile, JSON.stringify({ ads: [], settings: { banner: "", music: "" } }, null, 2));
    return;
  }
  await pool.query(`CREATE TABLE IF NOT EXISTS tokyo_content (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '', image_url TEXT NOT NULL DEFAULT '',
    target_url TEXT NOT NULL DEFAULT '', instagram_url TEXT NOT NULL DEFAULT '',
    active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS tokyo_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL DEFAULT '')`);
}
async function readLocal() { return JSON.parse(fs.readFileSync(localFile, "utf8")); }
async function getAds() {
  if (!pool) return (await readLocal()).ads;
  const r = await pool.query("SELECT id, title, description, image_url AS "imageUrl", target_url AS "targetUrl", instagram_url AS "instagramUrl", active FROM tokyo_content WHERE kind='ad' ORDER BY created_at DESC");
  return r.rows;
}
async function getSetting(key) {
  if (!pool) return (await readLocal()).settings[key] || "";
  const r = await pool.query("SELECT value FROM tokyo_settings WHERE key=$1", [key]);
  return r.rows[0]?.value || "";
}
async function setSetting(key, value) {
  if (!pool) { const d = await readLocal(); d.settings[key] = value; fs.writeFileSync(localFile, JSON.stringify(d, null, 2)); return; }
  await pool.query("INSERT INTO tokyo_settings(key,value) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value", [key, value]);
}
function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto.createHmac("sha256", SESSION_SECRET || "missing-secret").update(body).digest("base64url");
  return `${body}.${sig}`;
}
function isAdmin(req, res, next) {
  const token = req.cookies.tokyo_dev;
  if (!token || !SESSION_SECRET) return res.status(401).json({ error: "Acesso DEV necessário." });
  const [body, sig] = token.split(".");
  const expected = crypto.createHmac("sha256", SESSION_SECRET).update(body || "").digest();
  let actual;
  try { actual = Buffer.from(sig || "", "base64url"); } catch { return res.status(401).json({ error: "Sessão inválida." }); }
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return res.status(401).json({ error: "Sessão inválida." });
  try {
    const data = JSON.parse(Buffer.from(body, "base64url").toString());
    if (data.exp < Date.now()) return res.status(401).json({ error: "Sessão expirada." });
  } catch { return res.status(401).json({ error: "Sessão inválida." }); }
  next();
}
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(5).toString("hex")}${path.extname(file.originalname).toLowerCase()}`)
});
const upload = multer({
  storage, limits: { fileSize: 80 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = /^(image\/(jpeg|png|gif|webp)|video\/mp4|audio\/mpeg|audio\/mp4|audio\/ogg|audio\/wav)$/.test(file.mimetype);
    cb(ok ? null : new Error("Formato não permitido. Use imagem, GIF, MP4 ou áudio."), ok);
  }
});

app.get("/api/health", (_req, res) => res.json({ ok: true, database: pool ? "postgres" : "local-json" }));
app.get("/api/public", async (_req, res, next) => {
  try {
    res.json({
      ads: (await getAds()).filter(a => a.active),
      banner: await getSetting("banner"),
      music: await getSetting("music"),
      instagram: "https://www.instagram.com/jeffeewx/"
    });
  } catch (e) { next(e); }
});
app.post("/api/dev/login", (req, res) => {
  if (!DEV_PASSWORD || !SESSION_SECRET) return res.status(503).json({ error: "Configure DEV_PASSWORD e SESSION_SECRET no servidor." });
  const supplied = String(req.body.password || "");
  const a = Buffer.from(supplied), b = Buffer.from(DEV_PASSWORD);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(401).json({ error: "Senha incorreta." });
  res.cookie("tokyo_dev", sign({ exp: Date.now() + 8 * 60 * 60 * 1000 }), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 8 * 60 * 60 * 1000 });
  res.json({ ok: true });
});
app.post("/api/dev/logout", (_req, res) => { res.clearCookie("tokyo_dev"); res.json({ ok: true }); });
app.get("/api/dev/ads", isAdmin, async (_req, res, next) => { try { res.json(await getAds()); } catch (e) { next(e); } });
app.post("/api/dev/upload", isAdmin, upload.single("file"), (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Selecione um arquivo." });
  res.json({ url: `/uploads/${req.file.filename}`, type: req.file.mimetype });
});
app.post("/api/dev/settings", isAdmin, async (req, res, next) => {
  try {
    const { banner = "", music = "" } = req.body;
    await setSetting("banner", String(banner).slice(0, 1000));
    await setSetting("music", String(music).slice(0, 1000));
    res.json({ ok: true });
  } catch (e) { next(e); }
});
app.post("/api/dev/ads", isAdmin, async (req, res, next) => {
  try {
    const ad = {
      id: crypto.randomUUID(), title: String(req.body.title || "").slice(0, 100),
      description: String(req.body.description || "").slice(0, 500),
      imageUrl: String(req.body.imageUrl || "").slice(0, 1000),
      targetUrl: String(req.body.targetUrl || "").slice(0, 1000),
      instagramUrl: String(req.body.instagramUrl || "").slice(0, 1000),
      active: true
    };
    if (!ad.title) return res.status(400).json({ error: "Informe o título do anúncio." });
    if (pool) await pool.query("INSERT INTO tokyo_content(id,kind,title,description,image_url,target_url,instagram_url,active) VALUES($1,'ad',$2,$3,$4,$5,$6,true)", [ad.id, ad.title, ad.description, ad.imageUrl, ad.targetUrl, ad.instagramUrl]);
    else { const d = await readLocal(); d.ads.unshift(ad); fs.writeFileSync(localFile, JSON.stringify(d, null, 2)); }
    res.json(ad);
  } catch (e) { next(e); }
});
app.patch("/api/dev/ads/:id", isAdmin, async (req, res, next) => {
  try {
    if (pool) {
      const r = await pool.query("UPDATE tokyo_content SET active=$2 WHERE id=$1 AND kind='ad' RETURNING id", [req.params.id, !!req.body.active]);
      if (!r.rowCount) return res.status(404).json({ error: "Anúncio não encontrado." });
    } else {
      const d = await readLocal(), a = d.ads.find(x => x.id === req.params.id);
      if (!a) return res.status(404).json({ error: "Anúncio não encontrado." });
      a.active = !!req.body.active; fs.writeFileSync(localFile, JSON.stringify(d, null, 2));
    }
    res.json({ ok: true });
  } catch (e) { next(e); }
});
app.delete("/api/dev/ads/:id", isAdmin, async (req, res, next) => {
  try {
    if (pool) await pool.query("DELETE FROM tokyo_content WHERE id=$1 AND kind='ad'", [req.params.id]);
    else { const d = await readLocal(); d.ads = d.ads.filter(x => x.id !== req.params.id); fs.writeFileSync(localFile, JSON.stringify(d, null, 2)); }
    res.json({ ok: true });
  } catch (e) { next(e); }
});
app.use((err, _req, res, _next) => { console.error(err); res.status(400).json({ error: err.message || "Erro interno." }); });
initDb().then(() => app.listen(PORT, "0.0.0.0", () => console.log(`TOKYO RPG online na porta ${PORT}`)))
  .catch(err => { console.error("Falha ao iniciar:", err); process.exit(1); });
