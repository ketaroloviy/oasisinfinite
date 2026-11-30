// Деревья талантов: рудник (золото) и плавильня (Аксумм).
// Общий файл: сервер проверяет покупки и считает бонусы, клиент рисует экран.
// Цены и уровни задаются тирами; поправить баланс можно в таблицах ниже.

// ---------- Рудник ----------
export const TIERS = [
  { level: 1,  gold: 50 },
  { level: 3,  gold: 200 },
  { level: 5,  gold: 600 },
  { level: 7,  gold: 1800 },
  { level: 9,  gold: 5000 },
  { level: 12, gold: 15000 },
  { level: 15, gold: 45000 },
  { level: 18, gold: 140000 },
  { level: 22, gold: 420000 },
  { level: 26, gold: 1300000 },
];
export const FINAL = { level: 30, gold: 5000000 };

// ---------- Плавильня ----------
export const SM_TIERS = [
  { level: 30, aksum: 20 },
  { level: 32, aksum: 80 },
  { level: 34, aksum: 250 },
  { level: 36, aksum: 800 },
  { level: 38, aksum: 2500 },
  { level: 41, aksum: 8000 },
  { level: 44, aksum: 25000 },
  { level: 47, aksum: 80000 },
  { level: 50, aksum: 250000 },
  { level: 54, aksum: 800000 },
];
export const SM_FINAL = { level: 58, aksum: 3000000 };

// Ветки. nodes: [название, тип эффекта, значение, (необязательно) свой текст].
// Типы: clickBonus, minerSpeed, xpBonus, coinBonus, smithSpeed складываются;
// clickMult, goldMult, coinMult, aksumMult перемножаются.
const BRANCHES = [
  {
    tree: 'mine', id: 'pick', name: 'Кирка', desc: 'Золото за клик', firstTier: 1,
    nodes: [
      ['Острое лезвие', 'clickBonus', 0.15], ['Крепкая рукоять', 'clickBonus', 0.15],
      ['Закалённая сталь', 'clickBonus', 0.20], ['Точный удар', 'clickBonus', 0.20],
      ['Двойной замах', 'clickBonus', 0.25], ['Рудный нюх', 'clickBonus', 0.25],
      ['Жильный резонанс', 'clickBonus', 0.30], ['Мощь предков', 'clickBonus', 0.30],
      ['Удар по жиле', 'clickBonus', 0.40], ['Золотая кирка', 'clickMult', 2],
    ],
  },
  {
    tree: 'mine', id: 'crew', name: 'Артель', desc: 'Скорость шахтёров', firstTier: 1,
    nodes: [
      ['Тележки', 'minerSpeed', 0.10], ['Фонари', 'minerSpeed', 0.10],
      ['Подпорки', 'minerSpeed', 0.10], ['Вентиляция', 'minerSpeed', 0.15],
      ['Рельсы', 'minerSpeed', 0.15], ['Бригадир', 'minerSpeed', 0.15],
      ['Сменный график', 'minerSpeed', 0.20], ['Подъёмник', 'minerSpeed', 0.20],
      ['Взрывные работы', 'minerSpeed', 0.25], ['Штольни', 'minerSpeed', 0.50],
    ],
  },
  {
    tree: 'mine', id: 'vault', name: 'Казна', desc: 'Всё золото', firstTier: 3,
    nodes: [
      ['Сундук', 'goldMult', 1.10], ['Весы', 'goldMult', 1.10],
      ['Хранилище', 'goldMult', 1.15], ['Караван', 'goldMult', 1.15],
      ['Торговая жила', 'goldMult', 1.20], ['Золотой запас', 'goldMult', 1.20],
      ['Оазисный налог', 'goldMult', 1.30], ['Сокровищница', 'goldMult', 1.50],
    ],
  },
  {
    tree: 'mine', id: 'know', name: 'Знания', desc: 'Опыт', firstTier: 1,
    nodes: [
      ['Записная книжка', 'xpBonus', 0.05], ['Карта жил', 'xpBonus', 0.05],
      ['Старший товарищ', 'xpBonus', 0.10], ['Опыт поколений', 'xpBonus', 0.10],
      ['Горный устав', 'xpBonus', 0.10], ['Школа рудокопов', 'xpBonus', 0.15],
      ['Мастер-класс', 'xpBonus', 0.15], ['Наставник', 'xpBonus', 0.20],
      ['Легенда рудника', 'xpBonus', 0.20],
    ],
  },
  {
    tree: 'smelter', id: 'tig', name: 'Тигель', desc: 'Аксумм за монету', firstTier: 1,
    nodes: [
      ['Чистая руда', 'coinBonus', 0.15], ['Угольный жар', 'coinBonus', 0.15],
      ['Флюс', 'coinBonus', 0.20], ['Литейная форма', 'coinBonus', 0.20],
      ['Шлакоуловитель', 'coinBonus', 0.25], ['Жаркий горн', 'coinBonus', 0.25],
      ['Огнеупорная глина', 'coinBonus', 0.30], ['Серебряная жила', 'coinBonus', 0.30],
      ['Мастер-литейщик', 'coinBonus', 0.40], ['Тигель мастера', 'coinMult', 2],
    ],
  },
  {
    tree: 'smelter', id: 'forge', name: 'Кузница', desc: 'Скорость кузнецов', firstTier: 1,
    nodes: [
      ['Молот потяжелее', 'smithSpeed', 0.10], ['Наковальня', 'smithSpeed', 0.10],
      ['Мехи', 'smithSpeed', 0.10], ['Клещи', 'smithSpeed', 0.15],
      ['Закалочная бочка', 'smithSpeed', 0.15], ['Подмастерья', 'smithSpeed', 0.15],
      ['Ночная смена', 'smithSpeed', 0.20], ['Мастерская гильдия', 'smithSpeed', 0.20],
      ['Огненный ритм', 'smithSpeed', 0.25], ['Кузнечный союз', 'smithSpeed', 0.50],
    ],
  },
  {
    tree: 'smelter', id: 'mint', name: 'Чекан', desc: 'Весь Аксумм', firstTier: 3,
    nodes: [
      ['Кошель', 'aksumMult', 1.10], ['Пробирная палата', 'aksumMult', 1.10],
      ['Казначей', 'aksumMult', 1.15], ['Торговый путь', 'aksumMult', 1.15],
      ['Монетный двор', 'aksumMult', 1.20], ['Государев указ', 'aksumMult', 1.20],
      ['Серебряный век', 'aksumMult', 1.30], ['Золотой стандарт', 'aksumMult', 1.50],
    ],
  },
  {
    tree: 'smelter', id: 'skill', name: 'Мастерство', desc: 'Опыт', firstTier: 1,
    nodes: [
      ['Первая монета', 'xpBonus', 0.05], ['Чёткий почерк', 'xpBonus', 0.05],
      ['Набитая рука', 'xpBonus', 0.10], ['Тонкий вкус', 'xpBonus', 0.10],
      ['Цеховой устав', 'xpBonus', 0.10], ['Мастер клейма', 'xpBonus', 0.15],
      ['Школа чеканки', 'xpBonus', 0.15], ['Наставник литейщиков', 'xpBonus', 0.20],
      ['Легенда плавильни', 'xpBonus', 0.20],
    ],
  },
  {
    tree: 'smelter', id: 'shop', name: 'Мастерская', desc: 'Механика плавильни', tiers: [2, 4, 6, 8],
    nodes: [
      ['Закалка', 'lockSeconds', 25, 'Штраф за ошибку 25 с вместо 30 с'],
      ['Опытная рука', 'coolSeconds', 1.2, 'Остывание 1,2 с вместо 1,5 с'],
      ['Ровный шов', 'lockSeconds', 20, 'Штраф за ошибку 20 с'],
      ['Идеальная серия', 'perfectSeries', 5, 'Каждая 5-я монета подряд без ошибок: Аксумм ×2'],
    ],
  },
];

// Дополнительные требования между ветками.
const CROSS = {
  vault_3: ['pick_2', 'crew_2'],
  pick_6: ['crew_4'],
  crew_6: ['pick_4'],
  know_5: ['pick_3'],
  mint_3: ['tig_2', 'forge_2'],
  tig_6: ['forge_4'],
  forge_6: ['tig_4'],
  skill_5: ['tig_3'],
};

const pct = (v) => Math.round(v * 100);
const times = (v) => '×' + String(v).replace('.', ',');

export function effectText(type, value) {
  switch (type) {
    case 'clickBonus': return '+' + pct(value) + '% золота за клик';
    case 'clickMult': return 'Золото за клик ' + times(value);
    case 'minerSpeed': return '+' + pct(value) + '% скорости шахтёров';
    case 'goldMult': return 'Всё золото ' + times(value);
    case 'xpBonus': return '+' + pct(value) + '% опыта';
    case 'coinBonus': return '+' + pct(value) + '% Аксуммов за монету';
    case 'coinMult': return 'Аксуммы за монету ' + times(value);
    case 'smithSpeed': return '+' + pct(value) + '% скорости кузнецов';
    case 'aksumMult': return 'Весь Аксумм ' + times(value);
    default: return '';
  }
}

export const NODES = [];

for (const br of BRANCHES) {
  const costs = br.tree === 'mine' ? TIERS : SM_TIERS;
  const cur = br.tree === 'mine' ? 'gold' : 'aksum';
  br.nodes.forEach(([name, type, value, text], i) => {
    const tier = br.tiers ? br.tiers[i] : br.firstTier + i;
    const id = br.id + '_' + tier;
    const prev = i > 0 ? [br.id + '_' + (br.tiers ? br.tiers[i - 1] : tier - 1)] : [];
    NODES.push({
      id, tree: br.tree, branch: br.id, tier, name,
      effect: { type, value },
      text: text || effectText(type, value),
      req: [...prev, ...(CROSS[id] || [])],
      level: costs[tier - 1].level,
      cost: { [cur]: costs[tier - 1][cur] },
    });
  });
}

// Алмазные таланты (за самородки).
NODES.push(
  {
    id: 'dia_1', tree: 'mine', branch: 'dia', tier: 0, name: 'Алмазный нюх',
    effect: { type: 'doubleNugget', value: 0.01 },
    text: '+1% шанс удвоить выпавшие самородки',
    req: ['pick_4', 'crew_4'], level: 12, cost: { nuggets: 30 },
  },
  {
    id: 'dia_2', tree: 'mine', branch: 'dia', tier: 0, name: 'Алмазная лихорадка',
    effect: { type: 'fever', value: 1 },
    text: 'После алмазной жилы на 60 с: золото за клик и шахтёры ×2',
    req: ['dia_1', 'pick_7'], level: 20, cost: { nuggets: 70 },
  },
  {
    id: 'dia_3', tree: 'mine', branch: 'dia', tier: 0, name: 'Король рудника',
    effect: { type: 'goldMult', value: 1.5 },
    text: 'Всё золото ×1,5 навсегда',
    req: ['dia_2', 'pick_10'], level: 26, cost: { nuggets: 150 },
  },
  {
    id: 'sdia_1', tree: 'smelter', branch: 'sdia', tier: 0, name: 'Алмазное клеймо',
    effect: { type: 'doubleNugget', value: 0.01 },
    text: '+1% шанс удвоить самородки (суммируется с рудником)',
    req: ['tig_4', 'forge_4'], level: 36, cost: { nuggets: 30 },
  },
  {
    id: 'sdia_2', tree: 'smelter', branch: 'sdia', tier: 0, name: 'Королевский чекан',
    effect: { type: 'royalMint', value: 10 },
    text: 'Каждая 10-я монета подряд без ошибок: номинал не ниже 5 Аксуммов',
    req: ['sdia_1', 'tig_7'], level: 44, cost: { nuggets: 70 },
  },
  {
    id: 'sdia_3', tree: 'smelter', branch: 'sdia', tier: 0, name: 'Вечный горн',
    effect: { type: 'eternalForge', value: 2 },
    text: 'Кузнецы работают ×2 быстрее, штраф за ошибку 15 с',
    req: ['sdia_2', 'tig_10'], level: 54, cost: { nuggets: 150 },
  },
);

// Финальные ноды: нужны все остальные ноды своего дерева.
const mineIds = NODES.filter((n) => n.tree === 'mine').map((n) => n.id);
NODES.push({
  id: 'final', tree: 'mine', branch: 'final', tier: 0, name: 'Ключ от плавильни',
  effect: { type: 'unlock', value: 1 },
  text: 'Открывает плавильню',
  req: mineIds, level: FINAL.level, cost: { gold: FINAL.gold },
});
const smIds = NODES.filter((n) => n.tree === 'smelter').map((n) => n.id);
NODES.push({
  id: 'sfinal', tree: 'smelter', branch: 'sfinal', tier: 0, name: 'Врата Оазиса',
  effect: { type: 'unlockGarden', value: 1 },
  text: 'Открывает Сад пряностей',
  req: smIds, level: SM_FINAL.level, cost: { aksum: SM_FINAL.aksum },
});

export const NODE_BY_ID = Object.fromEntries(NODES.map((n) => [n.id, n]));

export const BRANCH_INFO = [
  ...BRANCHES.filter((b) => b.tree === 'mine').map((b) => ({ tree: 'mine', id: b.id, name: b.name, desc: b.desc })),
  { tree: 'mine', id: 'dia', name: 'Алмазные таланты', desc: 'Покупаются за самородки' },
  { tree: 'mine', id: 'final', name: 'Финал', desc: 'Нужны все остальные таланты' },
  ...BRANCHES.filter((b) => b.tree === 'smelter').map((b) => ({ tree: 'smelter', id: b.id, name: b.name, desc: b.desc })),
  { tree: 'smelter', id: 'sdia', name: 'Алмазные таланты', desc: 'Покупаются за самородки' },
  { tree: 'smelter', id: 'sfinal', name: 'Финал', desc: 'Нужны все остальные таланты' },
];

// Валюта и цена нода: { key: 'gold' | 'aksum' | 'nuggets', need }.
export function nodeCost(node) {
  const key = Object.keys(node.cost)[0];
  return { key, need: node.cost[key] };
}

// Можно ли купить нод. wallet: { gold, aksum, nuggets }. Возвращает null или код причины.
export function checkBuy(node, owned, level, wallet) {
  if (owned.includes(node.id)) return 'owned';
  if (node.req.some((r) => !owned.includes(r))) return 'requires';
  if (level < node.level) return 'level';
  const { key, need } = nodeCost(node);
  if ((wallet[key] || 0) < need) return 'funds';
  return null;
}

// Итоговые бонусы игрока по списку купленных нодов.
export function computeMods(owned, mine, smelter, xpBase = 1) {
  let clickBonus = 0, clickMult = 1, minerSpeed = 0, goldMult = 1, xpBonus = 0, doubleNugget = 0;
  let coinBonus = 0, coinMult = 1, smithSpeed = 0, smithMult = 1, aksumMult = 1;
  let lockSeconds = smelter.lockSeconds, coolSeconds = smelter.coolSeconds;
  let perfectEvery = 0, royalEvery = 0;
  let fever = false;
  for (const id of owned) {
    const n = NODE_BY_ID[id];
    if (!n) continue;
    const { type, value } = n.effect;
    if (type === 'clickBonus') clickBonus += value;
    else if (type === 'clickMult') clickMult *= value;
    else if (type === 'minerSpeed') minerSpeed += value;
    else if (type === 'goldMult') goldMult *= value;
    else if (type === 'xpBonus') xpBonus += value;
    else if (type === 'doubleNugget') doubleNugget += value;
    else if (type === 'fever') fever = true;
    else if (type === 'coinBonus') coinBonus += value;
    else if (type === 'coinMult') coinMult *= value;
    else if (type === 'smithSpeed') smithSpeed += value;
    else if (type === 'aksumMult') aksumMult *= value;
    else if (type === 'lockSeconds') lockSeconds = Math.min(lockSeconds, value);
    else if (type === 'coolSeconds') coolSeconds = Math.min(coolSeconds, value);
    else if (type === 'perfectSeries') perfectEvery = value;
    else if (type === 'royalMint') royalEvery = value;
    else if (type === 'eternalForge') { smithMult *= value; lockSeconds = Math.min(lockSeconds, 15); }
  }
  return {
    clickGold: mine.baseClickGold * (1 + clickBonus) * clickMult * goldMult,
    minerGold: mine.minerBaseRate * (1 + minerSpeed) * goldMult,
    xpMult: xpBase * (1 + xpBonus), // xpBase: общий множитель опыта из баланса
    doubleNugget,
    fever,
    coinMult: (1 + coinBonus) * coinMult * aksumMult,
    smithAksum: smelter.smithBaseRate * (1 + smithSpeed) * smithMult * aksumMult,
    lockSeconds,
    coolSeconds,
    perfectEvery,
    royalEvery,
  };
}
