// Общая логика для сервера и клиента. Здесь нет секретов:
// случайные числа всегда приходят снаружи (на сервере это настоящая случайность).

export const MAX_LEVEL = 60;

// Опыт, нужный для перехода с уровня level на следующий.
export function xpToNext(level) {
  return Math.round(25 * Math.pow(level, 1.6));
}

// По общему опыту возвращает уровень, опыт внутри уровня и сколько нужно до следующего.
export function levelInfo(xp) {
  let level = 1;
  let rest = xp;
  while (level < MAX_LEVEL && rest >= xpToNext(level)) {
    rest -= xpToNext(level);
    level++;
  }
  return { level, into: rest, need: xpToNext(level) };
}

// Выбор элемента из списка по весам chance.
export function rollWeighted(list, rand) {
  const total = list.reduce((sum, v) => sum + v.chance, 0);
  let r = rand() * total;
  for (const v of list) {
    if (r < v.chance) return v.id;
    r -= v.chance;
  }
  return list[0].id;
}

// Выбор типа жилы по шансам из баланса.
export function rollVein(mine, rand) {
  return rollWeighted(mine.veins, rand);
}

// Дополняет очередь будущих жил до нужной длины.
export function refillQueue(queue, mine, rand) {
  while (queue.length < mine.queueSize) queue.push(rollVein(mine, rand));
}

// Применяет k кликов к состоянию s: { gold, xp, nuggets, queue, hits }.
// rollNuggets([min, max]) возвращает число самородков (на клиенте это заглушка).
export function applyClicks(s, k, mine, mods, rollNuggets) {
  const gained = { gold: 0, xp: 0, nuggets: 0, broken: 0 };
  for (let i = 0; i < k; i++) {
    if (s.queue.length === 0) break;
    const vein = mine.veins[s.queue[0]];

    if (vein.mult > 0) {
      const g = mods.clickGold * vein.mult;
      s.gold += g;
      gained.gold += g;
    }
    const x = mine.xpPerClick * mods.xpMult;
    s.xp += x;
    gained.xp += x;

    s.hits += 1;
    if (s.hits >= mine.clicksPerVein) {
      if (vein.nuggets) {
        const n = rollNuggets(vein.nuggets);
        s.nuggets += n;
        gained.nuggets += n;
      }
      s.queue.shift();
      s.hits = 0;
      gained.broken += 1;
    }
  }
  return gained;
}

// Цена следующего шахтёра, если уже нанято owned.
export function minerPrice(mine, owned) {
  return Math.round(mine.minerBaseCost * Math.pow(mine.minerGrowth, owned));
}

// Суммарная цена найма count шахтёров подряд, если уже нанято owned.
export function minersCost(mine, owned, count) {
  let total = 0;
  for (let i = 0; i < count; i++) total += minerPrice(mine, owned + i);
  return total;
}

// Цена следующего рабочего (шахтёра или кузнеца).
export function workerPrice(baseCost, growth, owned) {
  return Math.round(baseCost * Math.pow(growth, owned));
}

// Суммарная цена найма count рабочих подряд, если уже нанято owned.
export function workersCost(baseCost, growth, owned, count) {
  let total = 0;
  for (let i = 0; i < count; i++) total += workerPrice(baseCost, growth, owned + i);
  return total;
}

// Сколько всего опыта нужно, чтобы достичь уровня level (начало этого уровня).
export function xpForLevel(level) {
  let total = 0;
  for (let l = 1; l < level; l++) total += xpToNext(l);
  return total;
}

// ---------- Сад пряностей ----------

// Все 168 клеток поля 13×13 (без фонтана в центре), по кольцам от центра и по часовой стрелке.
// Индекс клетки (i) одинаков на сервере и в клиенте. Открытое кольцо r занимает первые (2r+1)²−1 клеток.
export function gardenCells() {
  const cells = [];
  for (let y = -6; y <= 6; y++) {
    for (let x = -6; x <= 6; x++) {
      if (x === 0 && y === 0) continue;
      const a = Math.atan2(x, -y); // от верхней точки по часовой стрелке
      cells.push({ x, y, ring: Math.max(Math.abs(x), Math.abs(y)), a: a < 0 ? a + 2 * Math.PI : a });
    }
  }
  cells.sort((p, q) => p.ring - q.ring || p.a - q.a);
  return cells.map((c, i) => ({ i, x: c.x, y: c.y, ring: c.ring }));
}

export function gardenPlots(ring) {
  return (2 * ring + 1) * (2 * ring + 1) - 1;
}

export function growSeconds(g, lvl) {
  return g.growBase * Math.pow(g.growFactor, lvl);
}

// Сколько Плюща даёт один сбор.
export function harvestIvy(g, lvl) {
  return g.yieldBase * (1 + g.yieldStep * lvl);
}

export function farmerPrice(g, owned) {
  return Math.round(g.farmerCostBase * Math.pow(g.farmerCostFactor, owned));
}

export function farmersCost(g, owned, count) {
  let total = 0;
  for (let i = 0; i < count; i++) total += farmerPrice(g, owned + i);
  return total;
}

// Цена следующего уровня улучшения: kind = "growth" | "yield".
export function upgradeCost(g, kind, lvl) {
  if (kind === 'growth') return Math.round(g.growCostBase * Math.pow(g.growCostFactor, lvl));
  return Math.round(g.yieldCostBase * Math.pow(g.yieldCostFactor, lvl));
}

// Цена открытия следующего кольца поля (ring — сколько колец открыто сейчас).
export function ringCost(g, ring) {
  return g.ringCosts[ring - 1];
}

// Нужны ли пряности для следующего уровня улучшения. kind: "growth" | "yield" | "ring".
// level: текущий уровень улучшения (для "ring" — сколько колец открыто сейчас).
export function spiceNeed(g, kind, level) {
  const table = kind === 'growth' ? g.growSpice : kind === 'yield' ? g.yieldSpice : g.ringSpice;
  const e = table && table[String(level)];
  return e ? { tier: e[0], count: e[1] } : null;
}

// Цена открытия культуры номер tier (2..9): Плющ и пряности предыдущего тира.
export function seedCost(g, tier) {
  return { ivy: g.seedIvy[tier - 1], tier: tier - 1, count: g.seedSpice[tier - 1] };
}

// Доля выпадений каждой пряности среди открытых культур (сумма равна 1).
export function spiceShares(g, seeds) {
  const w = g.spiceWeights.slice(0, seeds);
  const sum = w.reduce((a, b) => a + b, 0);
  return g.spiceWeights.map((x, i) => (i < seeds ? x / sum : 0));
}

// ---------- Гербарий ----------
// У каждой пряности 3 предмета. Найденные предметы хранятся маской из 3 бит:
// бит 0 = редкий, бит 1 = эпический, бит 2 = легендарный.

export function herbCount(mask) {
  return (mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1);
}

// Суммарный шанс удвоить количество этой пряности.
export function herbBonus(h, mask) {
  let sum = 0;
  for (let i = 0; i < 3; i++) if ((mask >> i) & 1) sum += h.bonuses[i];
  return sum;
}

// Шансы найти каждый предмет на одну выпавшую пряность. Общий шанс сохраняется,
// пока найдены не все три, и делится между ненайденными пропорционально базовым шансам.
export function herbChances(h, mask) {
  const total = h.chances.reduce((a, b) => a + b, 0);
  let left = 0;
  for (let i = 0; i < 3; i++) if (!((mask >> i) & 1)) left += h.chances[i];
  if (left <= 0) return [0, 0, 0];
  return h.chances.map((c, i) => (((mask >> i) & 1) ? 0 : (total * c) / left));
}

// Пачка из n выпавших пряностей одного вида: какие предметы гербария нашлись.
// Возвращает новую маску и список найденных редкостей (0, 1, 2).
export function findHerbarium(h, mask, n, rand) {
  const found = [];
  const total = h.chances.reduce((a, b) => a + b, 0);
  let remaining = n;
  while (remaining > 0 && mask !== 7) {
    // сколько выпадений пройдёт впустую до следующей находки
    const gap = Math.floor(Math.log1p(-rand()) / Math.log1p(-total));
    if (gap >= remaining) break;
    remaining -= gap + 1;
    const ch = herbChances(h, mask);
    let r = rand() * total;
    let pick = -1;
    for (let i = 0; i < 3; i++) {
      if (ch[i] <= 0) continue;
      if (r < ch[i]) { pick = i; break; }
      r -= ch[i];
    }
    if (pick < 0) pick = ch.findIndex((c) => c > 0);
    mask |= 1 << pick;
    found.push(pick);
  }
  return { mask, found };
}
