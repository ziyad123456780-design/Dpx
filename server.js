require("dotenv").config();
const express = require("express");
const session = require("express-session");
const rateLimit = require("express-rate-limit");
const helmet = require("helmet");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const PUBLIC = path.join(ROOT, "public");
const UPLOADS = path.join(PUBLIC, "uploads");
const DATA_DIR = path.join(ROOT, "data");
const PRODUCTS_FILE = path.join(DATA_DIR, "products.json");
const BOTS_FILE = path.join(DATA_DIR, "bots.json");
fs.mkdirSync(UPLOADS, { recursive: true });
fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(PRODUCTS_FILE)) fs.writeFileSync(PRODUCTS_FILE, "[]");
if (!fs.existsSync(BOTS_FILE)) fs.writeFileSync(BOTS_FILE, "[]");

app.disable("x-powered-by");
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: false }));
app.use(session({
  name: "dpx.sid",
  secret: process.env.SESSION_SECRET || "CHANGE_THIS_SESSION_SECRET_BEFORE_DEPLOYMENT",
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", maxAge: 8 * 60 * 60 * 1000 }
}));
app.use(express.static(PUBLIC));

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: "draft-7", legacyHeaders: false });
const orderLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 5, standardHeaders: "draft-7", legacyHeaders: false });
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, crypto.randomUUID() + ext);
  }
});
const upload = multer({
  storage, limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => cb(null, ["image/jpeg","image/png","image/webp","image/gif"].includes(file.mimetype))
});

function readProducts() { try { return JSON.parse(fs.readFileSync(PRODUCTS_FILE, "utf8")); } catch { return []; } }
function saveProducts(items) { fs.writeFileSync(PRODUCTS_FILE, JSON.stringify(items, null, 2)); }
function readBots() { try { return JSON.parse(fs.readFileSync(BOTS_FILE, "utf8")); } catch { return []; } }
function saveBots(items) { fs.writeFileSync(BOTS_FILE, JSON.stringify(items, null, 2)); }
function safeText(value, max) { return String(value || "").trim().slice(0, max); }
function requireAdmin(req, res, next) { if (!req.session?.admin) return res.status(401).json({ error: "يلزم تسجيل الدخول كمسؤول." }); next(); }
function passwordMatches(input) {
  const expected = process.env.ADMIN_PASSWORD || "";
  if (!expected) return false;
  const a = Buffer.from(String(input)); const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
app.get("/admin", (_req, res) => res.sendFile(path.join(PUBLIC, "admin.html")));
app.get("/api/products", (_req, res) => res.json(readProducts().map(({ id, name, description, price, category, image }) => ({ id, name, description, price, category, image }))));
app.get("/api/bots", (_req, res) => res.json(readBots().map(({ id, name, description, price, image }) => ({ id, name, description, price, image }))));

app.post("/api/admin/login", loginLimiter, (req, res) => {
  if (!passwordMatches(req.body?.password)) return res.status(401).json({ error: "كلمة المرور غير صحيحة." });
  req.session.regenerate(err => {
    if (err) return res.status(500).json({ error: "تعذر بدء جلسة الإدارة." });
    req.session.admin = true;
    res.json({ ok: true });
  });
});
app.get("/api/admin/me", requireAdmin, (_req, res) => res.json({ ok: true }));
app.post("/api/admin/logout", requireAdmin, (req, res) => req.session.destroy(() => res.json({ ok: true })));

app.post("/api/admin/products", requireAdmin, upload.single("image"), (req, res) => {
  const name = safeText(req.body.name, 90), description = safeText(req.body.description, 1200);
  if (!name || !description) return res.status(400).json({ error: "الاسم والوصف مطلوبان." });
  const products = readProducts();
  const product = {
    id: crypto.randomUUID(), name, description,
    price: Math.max(0, Number(req.body.price) || 0),
    category: ["fivem","discord","other"].includes(req.body.category) ? req.body.category : "other",
    image: req.file ? "/uploads/" + req.file.filename : "/logo.webp",
    createdAt: new Date().toISOString()
  };
  products.unshift(product); saveProducts(products); res.status(201).json(product);
});
app.put("/api/admin/products/:id", requireAdmin, upload.single("image"), (req, res) => {
  const products = readProducts(); const p = products.find(x => x.id === req.params.id);
  if (!p) return res.status(404).json({ error: "المنتج غير موجود." });
  const name = safeText(req.body.name, 90), description = safeText(req.body.description, 1200);
  if (!name || !description) return res.status(400).json({ error: "الاسم والوصف مطلوبان." });
  p.name = name; p.description = description; p.price = Math.max(0, Number(req.body.price) || 0);
  p.category = ["fivem","discord","other"].includes(req.body.category) ? req.body.category : "other";
  if (req.file) {
    if (p.image && p.image.startsWith("/uploads/")) fs.unlink(path.join(UPLOADS, path.basename(p.image)), () => {});
    p.image = "/uploads/" + req.file.filename;
  }
  saveProducts(products); res.json(p);
});
app.delete("/api/admin/products/:id", requireAdmin, (req, res) => {
  const products = readProducts(); const p = products.find(x => x.id === req.params.id);
  if (!p) return res.status(404).json({ error: "المنتج غير موجود." });
  if (p.image?.startsWith("/uploads/")) fs.unlink(path.join(UPLOADS, path.basename(p.image)), () => {});
  saveProducts(products.filter(x => x.id !== p.id)); res.json({ ok: true });
});

app.post("/api/admin/bots", requireAdmin, upload.single("image"), (req, res) => {
  const name = safeText(req.body.name, 90), description = safeText(req.body.description, 1200);
  if (!name || !description) return res.status(400).json({ error: "اسم البوت والوصف مطلوبان." });
  const bots = readBots();
  const bot = { id: crypto.randomUUID(), name, description, price: Math.max(0, Number(req.body.price) || 0), image: req.file ? "/uploads/" + req.file.filename : "/logo.webp", createdAt: new Date().toISOString() };
  bots.unshift(bot); saveBots(bots); res.status(201).json(bot);
});
app.put("/api/admin/bots/:id", requireAdmin, upload.single("image"), (req, res) => {
  const bots = readBots(), bot = bots.find(x => x.id === req.params.id);
  if (!bot) return res.status(404).json({ error: "البوت غير موجود." });
  const name = safeText(req.body.name, 90), description = safeText(req.body.description, 1200);
  if (!name || !description) return res.status(400).json({ error: "اسم البوت والوصف مطلوبان." });
  bot.name = name; bot.description = description; bot.price = Math.max(0, Number(req.body.price) || 0);
  if (req.file) { if (bot.image?.startsWith("/uploads/")) fs.unlink(path.join(UPLOADS, path.basename(bot.image)), () => {}); bot.image = "/uploads/" + req.file.filename; }
  saveBots(bots); res.json(bot);
});
app.delete("/api/admin/bots/:id", requireAdmin, (req, res) => {
  const bots = readBots(), bot = bots.find(x => x.id === req.params.id);
  if (!bot) return res.status(404).json({ error: "البوت غير موجود." });
  if (bot.image?.startsWith("/uploads/")) fs.unlink(path.join(UPLOADS, path.basename(bot.image)), () => {});
  saveBots(bots.filter(x => x.id !== bot.id)); res.json({ ok: true });
});

app.post("/api/orders", orderLimiter, async (req, res) => {
  const name = safeText(req.body?.name, 100);
  const contact = safeText(req.body?.contact, 100);
  const selection = safeText(req.body?.selection || req.body?.productId, 100);
  const customScript = safeText(req.body?.customScript, 300);
  const customBot = safeText(req.body?.customBot, 300);
  const details = safeText(req.body?.details, 1500);
  if (!name || !contact || !selection) return res.status(400).json({ error: "يرجى ملء الاسم ووسيلة التواصل واختيار الخدمة." });
  const isCustomScript = selection === "custom";
  const isCustomBot = selection === "bot-custom";
  const isBot = selection.startsWith("bot:");
  const itemId = isBot ? selection.slice(4) : selection.startsWith("script:") ? selection.slice(7) : selection;
  if (isCustomScript && !customScript) return res.status(400).json({ error: "يرجى كتابة اسم أو فكرة السكريبت المخصص." });
  if (isCustomBot && !customBot) return res.status(400).json({ error: "يرجى كتابة اسم أو فكرة البوت المخصص." });
  const product = (isCustomScript || isCustomBot) ? null : (isBot ? readBots().find(b => b.id === itemId) : readProducts().find(p => p.id === itemId));
  if (!isCustomScript && !isCustomBot && !product) return res.status(400).json({ error: "الخدمة المختارة غير موجودة حالياً." });
  const itemType = isBot || isCustomBot ? "Bot" : "Script";
  const itemName = isCustomScript ? `Script Custom: ${customScript}` : isCustomBot ? `Bot Custom: ${customBot}` : product.name;
  if (!process.env.DISCORD_WEBHOOK_URL) return res.status(503).json({ error: "إعداد Discord Webhook غير مكتمل في ملف .env." });

  const embed = {
    title: "طلب شراء جديد — DPX Development",
    color: 0x88BFE4,
    fields: [
      { name: "الاسم", value: name, inline: true },
      { name: "Discord / التواصل", value: contact, inline: true },
      { name: "نوع الطلب", value: itemType, inline: true },
      { name: "الخدمة المطلوبة", value: itemName, inline: true },
      { name: "السعر", value: (isCustomScript || isCustomBot) ? "حسب الاتفاق" : (product.price ? `${product.price} DA` : "حسب الطلب"), inline: true },
      { name: "التفاصيل الإضافية", value: details || "لا توجد", inline: false },
      { name: "الحالة", value: "Pending", inline: true }
    ],
    footer: { text: "DPX Development • Script Shop" },
    timestamp: new Date().toISOString()
  };
  try {
    const response = await fetch(process.env.DISCORD_WEBHOOK_URL, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "DPX Orders", embeds: [embed], allowed_mentions: { parse: [] } })
    });
    if (!response.ok) {
      const errText = await response.text();
      console.error("Discord webhook error:", response.status, errText.slice(0, 500));
      return res.status(502).json({ error: "Discord لم يقبل الطلب. تحقق من Webhook." });
    }
    res.status(201).json({ ok: true });
  } catch (err) {
    console.error("Discord request failed:", err.message);
    res.status(502).json({ error: "تعذر الاتصال بـ Discord حالياً." });
  }
});

app.get("*", (_req, res) => res.sendFile(path.join(PUBLIC, "index.html")));
app.listen(PORT, () => console.log(`DPX Development running at http://localhost:${PORT}`));
