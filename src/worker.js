import { checkInitData } from './auth.js';
import {
  levelInfo, xpForLevel, applyClicks, refillQueue, minersCost, workersCost, rollWeighted,
  gardenPlots, growSeconds, harvestIvy, farmerPrice, farmersCost, upgradeCost, ringCost,
  spiceNeed, seedCost, herbBonus, findHerbarium,
} from '../public/core.js';
import { CURRENCIES, currencyValue } from '../public/currencies.js';
import { computeMods, NODE_BY_ID, checkBuy, nodeCost } from '../public/talents.js';
import balance from '../config/balance.json';

const mine = balance.mine;
const smelter = balance.smelter;
const garden = balance.garden;
const herb = garden.herbarium;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

function rand() {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] / 4294967296;
}

function randInt(min, max) {
  return min + Math.floor(rand() * (max - min + 1));
}

async function authUser(request, env) {
  const header = request.headers.get('Authorization') || '';
  const initData = header.startsWith('tma ') ? header.slice(4) : '';
  return checkInitData(initData, env.BOT_TOKEN);
}

// Ответ 401 с подсказкой, что именно не так (токен, подпись и т.д.).
function unauthorized(env, reason) {
  return json({
    error: 'unauthorized',
    reason,
    hasToken: !!env.BOT_TOKEN,
    tokenLooksOk: /^\d+:[A-Za-z0-9_-]{30,}$/.test(env.BOT_TOKEN || ''),
  }, 401);
}

// Бонусы игрока по купленным талантам (без временной лихорадки).
function getMods(talents) {
  return computeMods(talents, mine, smelter, balance.xpBase);
}

// Бонусы с учётом алмазной лихорадки, если она сейчас идёт.
function effectiveMods(base, feverUntil, nowMs) {
  if (!base.fever || feverUntil <= nowMs) return base;
  return { ...base, clickGold: base.clickGold * mine.feverMult, minerGold: base.minerGold * mine.feverMult };
}

function publicMine() {
  const { clicksPerVein, xpPerClick, veins, minerBaseCost, minerGrowth, minerMax,
          minerBaseRate, offlineCapSeconds, feverSeconds, feverMult } = mine;
  return { clicksPerVein, xpPerClick, veins, minerBaseCost, minerGrowth, minerMax,
           minerBaseRate, offlineCapSeconds, feverSeconds, feverMult };
}

function publicGarden() {
  return { ...garden };
}

function parseJsonObject(text) {
  try {
    const o = JSON.parse(text || '{}');
    return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
  } catch {
    return {};
  }
}

function gardenUnlocked(s) {
  return s.talents.includes('sfinal');
}

// Производные величины сада по уровням улучшений.
function gardenMods(s) {
  const grow = growSeconds(garden, s.growLvl);
  const ivy = harvestIvy(garden, s.yieldLvl);
  return { growSeconds: grow, ivyPerHarvest: ivy, farmerIvy: ivy / grow, plots: gardenPlots(s.ring) };
}

// Какая пряность упала: номер от 0 до seeds-1, шансы по весам.
function rollSpiceTier(seeds) {
  const w = garden.spiceWeights.slice(0, seeds);
  const total = w.reduce((a, b) => a + b, 0);
  let r = rand() * total;
  for (let i = 0; i < w.length; i++) {
    if (r < w[i]) return i;
    r -= w[i];
  }
  return 0;
}

// Упало n пряностей номер tier (0..8): учитываем удвоение от гербария и ищем предметы гербария.
function dropSpices(s, tier, n, gain, found) {
  if (n <= 0) return;
  const mask = s.herb[tier];
  const bonus = herbBonus(herb, mask);
  const extra = n === 1 ? (rand() < bonus ? 1 : 0) : Math.floor(n * bonus + rand());
  s.spices[tier] += n + extra;
  gain[tier] += n + extra;
  const r = findHerbarium(herb, mask, n, rand);
  if (r.found.length) {
    s.herb[tier] = r.mask;
    for (const rarity of r.found) found.push({ tier, rarity });
  }
}

// Раздать total упавших пряностей по открытым культурам (для офлайн-сбора фермеров).
function spreadSpices(s, total, gain, found) {
  const w = garden.spiceWeights.slice(0, s.seeds);
  const sum = w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < w.length; i++) {
    dropSpices(s, i, Math.floor((total * w[i]) / sum + rand()), gain, found);
  }
}

// Админ определяется на сервере по ADMIN_ID (секрет в настройках Cloudflare).
function isAdmin(user, env) {
  return !!env.ADMIN_ID && String(user.id) === String(env.ADMIN_ID).trim();
}

function publicSmelter() {
  const { xpPerCoin, smithBaseCost, smithGrowth, smithMax, smithBaseRate, coins } = smelter;
  return { xpPerCoin, smithBaseCost, smithGrowth, smithMax, smithBaseRate, coins };
}

function logEvent(env, userId, type, payload, nowMs) {
  return env.DB.prepare(
    'INSERT INTO event_log (telegram_id, type, payload, created_at) VALUES (?, ?, ?, ?)'
  )
    .bind(userId, type, payload ? JSON.stringify(payload) : null, Math.floor(nowMs / 1000))
    .run();
}

async function loadPlayer(env, user, nowMs, create = true) {
  const find = () =>
    env.DB.prepare('SELECT * FROM players WHERE telegram_id = ?').bind(user.id).first();

  let p = await find();
  let isNew = false;
  if (p && create && ((p.username ?? null) !== (user.username ?? null) || (p.first_name ?? null) !== (user.first_name ?? null))) {
    await env.DB.prepare('UPDATE players SET username = ?, first_name = ? WHERE telegram_id = ?')
      .bind(user.username ?? null, user.first_name ?? null, user.id)
      .run();
    p = { ...p, username: user.username ?? null, first_name: user.first_name ?? null };
  }
  if (!p && !create) return { p: null, isNew: false };
  if (!p) {
    const s = balance.start;
    const now = Math.floor(nowMs / 1000);
    await env.DB.prepare(
      `INSERT OR IGNORE INTO players
       (telegram_id, username, first_name, level, xp, gold, aksum, nuggets,
        last_sync_at, created_at, click_tokens, click_tokens_at, idle_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(user.id, user.username ?? null, user.first_name ?? null,
            s.level, s.xp, s.gold, s.aksum, s.nuggets, now, now,
            mine.burstClicks, nowMs, nowMs)
      .run();
    await logEvent(env, user.id, 'player_created', null, nowMs);
    p = await find();
    isNew = true;
  }
  return { p, isNew };
}

function parseJsonArray(text) {
  try {
    const a = JSON.parse(text || '[]');
    return Array.isArray(a) ? a : [];
  } catch {
    return [];
  }
}

function padSpices(a) {
  const out = a.slice(0, 9).map((x) => Number(x) || 0);
  while (out.length < 9) out.push(0);
  return out;
}

function toState(p) {
  let queue = [];
  try {
    queue = JSON.parse(p.vein_queue || '[]');
  } catch {
    queue = [];
  }
  return {
    gold: p.gold, xp: p.xp, nuggets: p.nuggets,
    queue, hits: p.vein_hits,
    miners: p.miners, idleAt: p.idle_at,
    talents: parseJsonArray(p.talents), feverUntil: p.fever_until, smelter: p.smelter_unlocked,
    aksum: p.aksum, smiths: p.smiths,
    ivy: p.ivy, spices: padSpices(parseJsonArray(p.spices)), seeds: p.seeds,
    herb: padSpices(parseJsonArray(p.herbarium)),
    ring: p.garden_ring, farmers: p.garden_farmers, growLvl: p.garden_growth, yieldLvl: p.garden_yield,
    gReady: parseJsonObject(p.garden_ready),
    smStage: p.smelter_stage, smCoin: p.smelter_coin,
    smReadyAt: p.smelter_ready_at, smLockUntil: p.smelter_lock_until, smStreak: p.smelter_streak,
  };
}

function view(p, s) {
  return {
    first_name: p.first_name,
    gold: s.gold,
    xp: s.xp,
    nuggets: s.nuggets,
    aksum: s.aksum,
    smiths: s.smiths,
    ivy: s.ivy,
    spices: s.spices,
    seeds: s.seeds,
    herbarium: s.herb,
    garden: {
      unlocked: gardenUnlocked(s), ring: s.ring, farmers: s.farmers,
      growLvl: s.growLvl, yieldLvl: s.yieldLvl, seeds: s.seeds, ready: s.gReady,
    },
    smelter: { stage: s.smStage, coin: s.smCoin, readyAt: s.smReadyAt, lockUntil: s.smLockUntil, streak: s.smStreak },
    queue: s.queue,
    hits: s.hits,
    miners: s.miners,
    talents: s.talents,
    feverUntil: s.feverUntil,
    smelterUnlocked: s.smelter,
  };
}

// Сохраняет состояние. Срабатывает, только если игрока никто не менял с момента чтения (version).
async function save(env, p, s, tokens, tokensAt, nowMs) {
  const r = await env.DB.prepare(
    `UPDATE players SET
       level = ?, xp = ?, gold = ?, nuggets = ?,
       vein_queue = ?, vein_hits = ?,
       miners = ?, idle_at = ?,
       talents = ?, fever_until = ?, smelter_unlocked = ?,
       aksum = ?, smiths = ?,
       ivy = ?, spices = ?, seeds = ?, garden_ring = ?, garden_farmers = ?, garden_growth = ?, garden_yield = ?, garden_ready = ?, herbarium = ?,
       smelter_stage = ?, smelter_coin = ?, smelter_ready_at = ?, smelter_lock_until = ?, smelter_streak = ?,
       click_tokens = ?, click_tokens_at = ?,
       last_sync_at = ?, version = version + 1
     WHERE telegram_id = ? AND version = ?`
  )
    .bind(levelInfo(s.xp).level, s.xp, s.gold, s.nuggets,
          JSON.stringify(s.queue), s.hits,
          s.miners, s.idleAt,
          JSON.stringify(s.talents), s.feverUntil, s.smelter,
          s.aksum, s.smiths,
          s.ivy, JSON.stringify(s.spices), s.seeds, s.ring, s.farmers, s.growLvl, s.yieldLvl, JSON.stringify(s.gReady), JSON.stringify(s.herb),
          s.smStage, s.smCoin, s.smReadyAt, s.smLockUntil, s.smStreak,
          tokens, tokensAt,
          Math.floor(nowMs / 1000), p.telegram_id, p.version)
    .run();
  return r.meta.changes === 1;
}

// Начисляет золото шахтёров за время с прошлого обращения (не больше offlineCapSeconds).
// Пока шла алмазная лихорадка, шахтёры приносили вдвое больше.
function settleIdle(s, base, nowMs) {
  const raw = s.idleAt ? Math.max(0, (nowMs - s.idleAt) / 1000) : 0;
  const credited = Math.min(raw, mine.offlineCapSeconds);
  let feverSec = 0;
  if (base.fever && s.idleAt) {
    feverSec = Math.min(credited, Math.max(0, Math.min(nowMs, s.feverUntil) - s.idleAt) / 1000);
  }
  const gold = s.miners * base.minerGold * (credited + feverSec * (mine.feverMult - 1));
  const aksum = s.smiths * base.smithAksum * credited;
  s.gold += gold;
  s.aksum += aksum;

  // Фермеры собирают Плющ и пряности (опыт за них не даётся).
  let ivy = 0;
  const spices = new Array(9).fill(0);
  const herbFound = [];
  if (s.farmers > 0 && credited > 0) {
    const gm = gardenMods(s);
    const harvests = (s.farmers * credited) / gm.growSeconds;
    ivy = harvests * gm.ivyPerHarvest;
    s.ivy += ivy;
    spreadSpices(s, Math.floor(harvests * garden.spiceChance + rand()), spices, herbFound);
  }

  s.idleAt = nowMs;
  return { seconds: raw, credited, gold, aksum, ivy, spices, herb: herbFound, capped: raw > mine.offlineCapSeconds };
}

// Общий каркас для всех действий: читает игрока, начисляет доход шахтёров,
// выполняет действие fn, сохраняет и отвечает. При гонке запросов повторяет.
async function mutate(env, user, fn, opts = {}) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const nowMs = Date.now();
    const { p, isNew } = await loadPlayer(env, user, nowMs, opts.create !== false);
    if (!p) return json({ error: 'not_found' }, 404);
    const s = toState(p);
    const base = getMods(s.talents);
    refillQueue(s.queue, mine, rand);
    const idle = settleIdle(s, base, nowMs);
    const mods = effectiveMods(base, s.feverUntil, nowMs);

    const out = fn({ p, s, mods, base, nowMs }) || {};
    if (out.fail) return json({ error: out.fail.error }, out.fail.status);
    refillQueue(s.queue, mine, rand);
    for (const k of Object.keys(s.gReady)) if (s.gReady[k] <= nowMs) delete s.gReady[k];

    const tokens = out.tokens === undefined ? p.click_tokens : out.tokens;
    const tokensAt = out.tokens === undefined ? p.click_tokens_at : nowMs;
    const ok = await save(env, p, s, tokens, tokensAt, nowMs);
    if (!ok) continue; // кто-то успел изменить игрока, пробуем ещё раз

    for (const f of idle.herb) await logEvent(env, user.id, 'herbarium_found', f, nowMs);
    for (const [type, payload] of out.events || []) {
      await logEvent(env, user.id, type, payload, nowMs);
    }
    return json({ ...(out.body || {}), isNew, player: view(p, s), mods: getMods(s.talents), gmods: gardenMods(s), idle, serverTime: nowMs });
  }
  return json({ error: 'busy' }, 409);
}

// GET /api/state
async function handleState(request, env) {
  const auth = await authUser(request, env);
  if (!auth.user) return unauthorized(env, auth.reason);
  return mutate(env, auth.user, () => ({ body: { mine: publicMine(), smelter: publicSmelter(), garden: publicGarden(), isAdmin: isAdmin(auth.user, env) } }));
}

// POST /api/click  { clicks: N }
async function handleClick(request, env) {
  const auth = await authUser(request, env);
  if (!auth.user) return unauthorized(env, auth.reason);

  let body = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  let n = Math.floor(Number(body && body.clicks));
  if (!Number.isFinite(n) || n < 1) return json({ error: 'bad_request' }, 400);
  n = Math.min(n, mine.maxClicksPerRequest);

  return mutate(env, auth.user, ({ p, s, mods, base, nowMs }) => {
    // Лимит скорости: «ведро» с пополнением maxClicksPerSecond в секунду.
    const elapsed = Math.max(0, nowMs - p.click_tokens_at) / 1000;
    const tokens = Math.min(mine.burstClicks, p.click_tokens + elapsed * mine.maxClicksPerSecond);
    const allowed = Math.min(n, Math.floor(tokens));
    const gained = applyClicks(s, allowed, mine, mods, (range) => {
      const n = randInt(range[0], range[1]);
      return rand() < base.doubleNugget ? n * 2 : n;
    });
    if (gained.nuggets > 0 && base.fever) s.feverUntil = nowMs + mine.feverSeconds * 1000;
    return {
      tokens: tokens - allowed,
      body: { accepted: allowed, requested: n, gained },
      events: gained.nuggets > 0 ? [['nuggets_found', { amount: gained.nuggets }]] : [],
    };
  });
}

// POST /api/hire  { count: N }
async function handleHire(request, env) {
  const auth = await authUser(request, env);
  if (!auth.user) return unauthorized(env, auth.reason);

  let body = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const count = Math.floor(Number(body && body.count));
  if (!Number.isFinite(count) || count < 1 || count > mine.minerMax) {
    return json({ error: 'bad_request' }, 400);
  }

  return mutate(env, auth.user, ({ s }) => {
    if (s.miners + count > mine.minerMax) return { fail: { error: 'limit', status: 409 } };
    const cost = minersCost(mine, s.miners, count);
    if (s.gold < cost) return { fail: { error: 'not_enough_gold', status: 409 } };
    s.gold -= cost;
    s.miners += count;
    return { body: { hired: count, cost }, events: [['miners_hired', { count, cost }]] };
  });
}

// POST /api/talent  { id: "pick_1" }
async function handleTalent(request, env) {
  const auth = await authUser(request, env);
  if (!auth.user) return unauthorized(env, auth.reason);

  let body = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const node = NODE_BY_ID[body && body.id];
  if (!node) return json({ error: 'bad_request' }, 400);

  return mutate(env, auth.user, ({ s }) => {
    if (node.tree === 'smelter' && !s.smelter) return { fail: { error: 'locked_feature', status: 403 } };
    const wallet = { gold: s.gold, aksum: s.aksum, nuggets: s.nuggets };
    const err = checkBuy(node, s.talents, levelInfo(s.xp).level, wallet);
    if (err) return { fail: { error: err, status: 409 } };
    const { key, need } = nodeCost(node);
    s[key] -= need;
    s.talents.push(node.id);
    if (node.effect.type === 'unlock') s.smelter = 1;
    return { body: { bought: node.id }, events: [['talent_bought', { id: node.id }]] };
  });
}

// POST /api/smelter  { action: "cast" | "cool" | "polish" }
async function handleSmelter(request, env) {
  const auth = await authUser(request, env);
  if (!auth.user) return unauthorized(env, auth.reason);

  let body = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const action = body && body.action;
  if (!['cast', 'cool', 'polish'].includes(action)) return json({ error: 'bad_request' }, 400);

  return mutate(env, auth.user, ({ s, base, nowMs }) => {
    if (!s.smelter) return { fail: { error: 'locked_feature', status: 403 } };
    if (s.smLockUntil > nowMs) return { fail: { error: 'locked', status: 409 } };

    // Нарушение порядка: монета пропадает, плавильня встаёт на lockSeconds.
    const violation = () => {
      s.smStage = 0;
      s.smCoin = -1;
      s.smReadyAt = 0;
      s.smStreak = 0;
      s.smLockUntil = nowMs + base.lockSeconds * 1000;
      return { body: { violation: true, action } };
    };

    if (action === 'cast') {
      if (s.smStage !== 0) return violation();
      s.smCoin = rollWeighted(smelter.coins, rand);
      s.smStage = 1;
      return { body: { done: 'cast' } };
    }

    if (action === 'cool') {
      if (s.smStage !== 1) return violation();
      s.smStage = 2;
      s.smReadyAt = nowMs + base.coolSeconds * 1000;
      return { body: { done: 'cool' } };
    }

    // polish
    if (s.smStage !== 2 || nowMs < s.smReadyAt) return violation();
    s.smStreak += 1;
    let coin = smelter.coins[s.smCoin];
    // Королевский чекан: каждая N-я монета подряд без ошибок не ниже 5 Аксуммов.
    const royal = base.royalEvery > 0 && s.smStreak % base.royalEvery === 0 && !coin.nuggets && coin.nominal < 5;
    if (royal) coin = smelter.coins.find((c) => c.nominal === 5);
    // Идеальная серия: каждая N-я монета подряд без ошибок даёт вдвое больше.
    const perfect = base.perfectEvery > 0 && s.smStreak % base.perfectEvery === 0;
    const reward = {
      coin: coin.id, aksum: 0, nuggets: 0, xp: smelter.xpPerCoin * base.xpMult,
      streak: s.smStreak, perfect: perfect && !coin.nuggets, royal,
    };
    const events = [];
    if (coin.nuggets) {
      const n = randInt(coin.nuggets[0], coin.nuggets[1]);
      reward.nuggets = rand() < base.doubleNugget ? n * 2 : n;
      s.nuggets += reward.nuggets;
      events.push(['nuggets_found', { amount: reward.nuggets, source: 'smelter' }]);
    } else {
      reward.aksum = coin.nominal * coin.mult * base.coinMult * (perfect ? 2 : 1);
      s.aksum += reward.aksum;
    }
    s.xp += reward.xp;
    s.smStage = 0;
    s.smCoin = -1;
    s.smReadyAt = 0;
    return { body: { done: 'polish', reward }, events };
  });
}

// POST /api/smith  { count: N }
async function handleSmith(request, env) {
  const auth = await authUser(request, env);
  if (!auth.user) return unauthorized(env, auth.reason);

  let body = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const count = Math.floor(Number(body && body.count));
  if (!Number.isFinite(count) || count < 1 || count > smelter.smithMax) {
    return json({ error: 'bad_request' }, 400);
  }

  return mutate(env, auth.user, ({ s }) => {
    if (!s.smelter) return { fail: { error: 'locked_feature', status: 403 } };
    if (s.smiths + count > smelter.smithMax) return { fail: { error: 'limit', status: 409 } };
    const cost = workersCost(smelter.smithBaseCost, smelter.smithGrowth, s.smiths, count);
    if (s.aksum < cost) return { fail: { error: 'not_enough_aksum', status: 409 } };
    s.aksum -= cost;
    s.smiths += count;
    return { body: { hired: count, cost }, events: [['smiths_hired', { count, cost }]] };
  });
}

// GET /api/admin/players?q=...: поиск игроков (только админ).
// q: @тег, число (Telegram ID) или часть имени. Пустой q даёт последних активных.
async function handleAdminPlayers(request, env) {
  const auth = await authUser(request, env);
  if (!auth.user) return unauthorized(env, auth.reason);
  if (!isAdmin(auth.user, env)) return json({ error: 'forbidden' }, 403);

  const q = (new URL(request.url).searchParams.get('q') || '').trim().replace(/^@/, '').slice(0, 64);
  let sql = 'SELECT telegram_id, first_name, username, level FROM players';
  const args = [];
  if (q) {
    const like = '%' + q.toLowerCase().replace(/[\\%_]/g, '\\$&') + '%';
    const likeName = '%' + q.replace(/[\\%_]/g, '\\$&') + '%';
    if (/^\d+$/.test(q)) {
      sql += " WHERE telegram_id = ? OR LOWER(username) LIKE ? ESCAPE '\\'";
      args.push(Number(q), like);
    } else {
      sql += " WHERE LOWER(username) LIKE ? ESCAPE '\\' OR first_name LIKE ? ESCAPE '\\'";
      args.push(like, likeName);
    }
  }
  sql += ' ORDER BY last_sync_at DESC LIMIT 30';

  const res = await env.DB.prepare(sql).bind(...args).all();
  const players = (res.results || []).map((r) => ({
    id: r.telegram_id,
    name: r.first_name || r.username || String(r.telegram_id),
    username: r.username || null,
    level: r.level,
    isMe: r.telegram_id === auth.user.id,
  }));
  return json({ players });
}

// POST /api/admin/adjust  { target?: id, changes: [{ field, mode: "set"|"add", value }] }
async function handleAdminAdjust(request, env) {
  const auth = await authUser(request, env);
  if (!auth.user) return unauthorized(env, auth.reason);
  if (!isAdmin(auth.user, env)) return json({ error: 'forbidden' }, 403);

  let body = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const targetId = body && body.target != null ? Number(body.target) : auth.user.id;
  if (!Number.isSafeInteger(targetId)) return json({ error: 'bad_request' }, 400);

  const changes = body && Array.isArray(body.changes) ? body.changes : null;
  if (!changes || changes.length > 10) return json({ error: 'bad_request' }, 400);
  for (const ch of changes) {
    const def = CURRENCIES.find((c) => c.id === ch.field);
    const value = Number(ch.value);
    if (!def || !['set', 'add'].includes(ch.mode) || !Number.isFinite(value) || Math.abs(value) > 1e15) {
      return json({ error: 'bad_request' }, 400);
    }
  }

  return mutate(env, { id: targetId }, ({ s }) => {
    const applied = [];
    for (const ch of changes) {
      const def = CURRENCIES.find((c) => c.id === ch.field);
      const value = Number(ch.value);
      const from = currencyValue(s, def, (xp) => levelInfo(xp).level);
      let to = ch.mode === 'set' ? value : from + value;
      if (def.int) to = Math.round(to);
      to = Math.min(def.max, Math.max(def.min, to));
      if (def.isLevel) s.xp = xpForLevel(to);
      else if (def.spiceIndex !== undefined) s.spices[def.spiceIndex] = to;
      else if (def.herbIndex !== undefined) s.herb[def.herbIndex] = (1 << to) - 1;
      else s[def.key] = to;
      applied.push({ field: def.id, mode: ch.mode, value, from, to });
    }
    return {
      body: { target: targetId, applied },
      events: applied.length ? [['admin_adjust', { admin: auth.user.id, changes: applied }]] : [],
    };
  }, { create: false });
}

// POST /api/garden  { action: "harvest" | "farmer" | "upgrade", ... }
async function handleGarden(request, env) {
  const auth = await authUser(request, env);
  if (!auth.user) return unauthorized(env, auth.reason);

  let body = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const action = body && body.action;
  if (!['harvest', 'farmer', 'upgrade', 'seed'].includes(action)) return json({ error: 'bad_request' }, 400);

  return mutate(env, auth.user, ({ s, base, nowMs }) => {
    if (!gardenUnlocked(s)) return { fail: { error: 'locked_feature', status: 403 } };
    const plots = gardenPlots(s.ring);

    if (action === 'harvest') {
      const list = Array.isArray(body.cells) ? body.cells.slice(0, garden.maxHarvestsPerRequest) : [];
      const gm = gardenMods(s);
      const growMs = gm.growSeconds * 1000;
      const tolMs = garden.harvestTolerance * 1000;
      const seen = new Set();
      let ok = 0;
      const spiceGain = new Array(9).fill(0);
      const herbFound = [];
      for (const raw of list) {
        const i = Number(raw);
        // ручной сбор: только открытые клетки, за которыми не закреплён фермер
        if (!Number.isInteger(i) || i < s.farmers || i >= plots || seen.has(i)) continue;
        seen.add(i);
        const ready = s.gReady[i] || 0;
        if (ready > nowMs + tolMs) continue;
        s.gReady[i] = Math.max(ready, nowMs - tolMs) + growMs;
        ok++;
        if (rand() < garden.spiceChance) {
          dropSpices(s, rollSpiceTier(s.seeds), 1, spiceGain, herbFound);
        }
      }
      const ivy = ok * gm.ivyPerHarvest;
      s.ivy += ivy;
      s.xp += ok * garden.xpPerHarvest * base.xpMult;
      return {
        body: { harvested: ok, gained: { ivy, spices: spiceGain }, herb: herbFound },
        events: herbFound.map((f) => ['herbarium_found', f]),
      };
    }

    if (action === 'farmer') {
      const count = Math.floor(Number(body.count));
      if (!Number.isFinite(count) || count < 1 || count > 168) return { fail: { error: 'bad_request', status: 400 } };
      if (s.farmers + count > plots) return { fail: { error: 'limit', status: 409 } };
      const cost = farmersCost(garden, s.farmers, count);
      if (s.ivy < cost) return { fail: { error: 'not_enough_ivy', status: 409 } };
      s.ivy -= cost;
      for (let i = s.farmers; i < s.farmers + count; i++) delete s.gReady[i];
      s.farmers += count;
      return { body: { hired: count, cost }, events: [['farmers_hired', { count, cost }]] };
    }

    if (action === 'seed') {
      if (s.seeds >= 9) return { fail: { error: 'limit', status: 409 } };
      const next = s.seeds + 1;
      const cost = seedCost(garden, next);
      if (s.ivy < cost.ivy) return { fail: { error: 'not_enough_ivy', status: 409 } };
      if (s.spices[cost.tier - 1] < cost.count) return { fail: { error: 'not_enough_spice', status: 409 } };
      s.ivy -= cost.ivy;
      s.spices[cost.tier - 1] -= cost.count;
      s.seeds = next;
      return { body: { seed: next, cost }, events: [['seed_unlocked', { tier: next, cost }]] };
    }

    // upgrade
    const kind = body.kind;
    // Улучшение за Плющ, а на некоторых уровнях ещё и за пряности.
    const pay = (ivyCost, need) => {
      if (s.ivy < ivyCost) return 'not_enough_ivy';
      if (need && s.spices[need.tier - 1] < need.count) return 'not_enough_spice';
      s.ivy -= ivyCost;
      if (need) s.spices[need.tier - 1] -= need.count;
      return null;
    };
    if (kind === 'growth' || kind === 'yield') {
      const lvl = kind === 'growth' ? s.growLvl : s.yieldLvl;
      const max = kind === 'growth' ? garden.growMax : garden.yieldMax;
      if (lvl >= max) return { fail: { error: 'limit', status: 409 } };
      const cost = upgradeCost(garden, kind, lvl);
      const err = pay(cost, spiceNeed(garden, kind, lvl));
      if (err) return { fail: { error: err, status: 409 } };
      if (kind === 'growth') s.growLvl += 1; else s.yieldLvl += 1;
      return { body: { upgraded: kind, cost }, events: [['garden_upgrade', { kind, level: lvl + 1, cost }]] };
    }
    if (kind === 'ring') {
      if (s.ring >= garden.ringMax) return { fail: { error: 'limit', status: 409 } };
      const cost = ringCost(garden, s.ring);
      const err = pay(cost, spiceNeed(garden, 'ring', s.ring));
      if (err) return { fail: { error: err, status: 409 } };
      s.ring += 1;
      return { body: { upgraded: 'ring', cost }, events: [['garden_upgrade', { kind: 'ring', level: s.ring, cost }]] };
    }
    return { fail: { error: 'bad_request', status: 400 } };
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/state' && request.method === 'GET') return handleState(request, env);
    if (url.pathname === '/api/click' && request.method === 'POST') return handleClick(request, env);
    if (url.pathname === '/api/hire' && request.method === 'POST') return handleHire(request, env);
    if (url.pathname === '/api/talent' && request.method === 'POST') return handleTalent(request, env);
    if (url.pathname === '/api/smelter' && request.method === 'POST') return handleSmelter(request, env);
    if (url.pathname === '/api/smith' && request.method === 'POST') return handleSmith(request, env);
    if (url.pathname === '/api/garden' && request.method === 'POST') return handleGarden(request, env);
    if (url.pathname === '/api/admin/players' && request.method === 'GET') return handleAdminPlayers(request, env);
    if (url.pathname === '/api/admin/adjust' && request.method === 'POST') return handleAdminAdjust(request, env);
    return json({ error: 'not_found' }, 404);
  },
};
