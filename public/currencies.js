// Список валют игры. Админ-панель строится из этого списка.
// Новая валюта: добавь сюда одну строку (key = поле в состоянии игрока на сервере).
import { MAX_LEVEL, herbCount } from './core.js';

export const CURRENCIES = [
  { id: 'gold',    name: 'Золото',    key: 'gold',    int: false, min: 0, max: 1e15 },
  { id: 'xp',      name: 'Опыт',      key: 'xp',      int: false, min: 0, max: 1e12 },
  { id: 'level',   name: 'Уровень',   key: null,      int: true,  min: 1, max: MAX_LEVEL, isLevel: true },
  { id: 'nuggets', name: 'Самородки', key: 'nuggets', int: true,  min: 0, max: 1e12 },
  { id: 'aksum',   name: 'Аксумм',    key: 'aksum',   int: false, min: 0, max: 1e15 },
  { id: 'ivy',     name: 'Плющ',      key: 'ivy',     int: false, min: 0, max: 1e15 },
  { id: 'seeds',   name: 'Открыто культур', key: 'seeds', int: true, min: 1, max: 9 },
  // Пряности лежат массивом s.spices, spiceIndex — номер пряности (0 = Шалфей).
  { id: 'spice1', name: 'Шалфей',            key: 'spices', spiceIndex: 0, int: true, min: 0, max: 1e12 },
  { id: 'spice2', name: 'Полынь',            key: 'spices', spiceIndex: 1, int: true, min: 0, max: 1e12 },
  { id: 'spice3', name: 'Ситник',            key: 'spices', spiceIndex: 2, int: true, min: 0, max: 1e12 },
  { id: 'spice4', name: 'Ночной цветок',     key: 'spices', spiceIndex: 3, int: true, min: 0, max: 1e12 },
  { id: 'spice5', name: 'Тёмный нарцисс',    key: 'spices', spiceIndex: 4, int: true, min: 0, max: 1e12 },
  { id: 'spice6', name: 'Золотой ирис',      key: 'spices', spiceIndex: 5, int: true, min: 0, max: 1e12 },
  { id: 'spice7', name: 'Кошачий мускус',    key: 'spices', spiceIndex: 6, int: true, min: 0, max: 1e12 },
  { id: 'spice8', name: 'Ночной сандал',     key: 'spices', spiceIndex: 7, int: true, min: 0, max: 1e12 },
  { id: 'spice9', name: 'Благовоние Стикса', key: 'spices', spiceIndex: 8, int: true, min: 0, max: 1e12 },
  // Гербарий: число найденных предметов у пряности (0–3). «Задать N» выдаёт первые N по редкости.
  { id: 'herb1', name: 'Гербарий: Шалфей', key: 'herbarium', herbIndex: 0, int: true, min: 0, max: 3 },
  { id: 'herb2', name: 'Гербарий: Полынь', key: 'herbarium', herbIndex: 1, int: true, min: 0, max: 3 },
  { id: 'herb3', name: 'Гербарий: Ситник', key: 'herbarium', herbIndex: 2, int: true, min: 0, max: 3 },
  { id: 'herb4', name: 'Гербарий: Ночной цветок', key: 'herbarium', herbIndex: 3, int: true, min: 0, max: 3 },
  { id: 'herb5', name: 'Гербарий: Тёмный нарцисс', key: 'herbarium', herbIndex: 4, int: true, min: 0, max: 3 },
  { id: 'herb6', name: 'Гербарий: Золотой ирис', key: 'herbarium', herbIndex: 5, int: true, min: 0, max: 3 },
  { id: 'herb7', name: 'Гербарий: Кошачий мускус', key: 'herbarium', herbIndex: 6, int: true, min: 0, max: 3 },
  { id: 'herb8', name: 'Гербарий: Ночной сандал', key: 'herbarium', herbIndex: 7, int: true, min: 0, max: 3 },
  { id: 'herb9', name: 'Гербарий: Благовоние Стикса', key: 'herbarium', herbIndex: 8, int: true, min: 0, max: 3 },
];

// Значение валюты в состоянии игрока (s) или в его представлении для клиента.
export function currencyValue(state, def, levelOf) {
  if (def.isLevel) return levelOf(state.xp);
  if (def.spiceIndex !== undefined) return (state.spices || [])[def.spiceIndex] || 0;
  if (def.herbIndex !== undefined) return herbCount((state.herbarium || state.herb || [])[def.herbIndex] || 0);
  return state[def.key];
}
