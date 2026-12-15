/**
 * Ingredient text handling: parsing "400 g filo pastry" into parts, scaling for
 * servings, normalizing names for matching, sorting into shop aisles and
 * merging duplicates on a shopping list. Pure functions, no React.
 * Works for English and Bulgarian input.
 */

export type Unit =
  | 'g'
  | 'kg'
  | 'ml'
  | 'l'
  | 'tsp'
  | 'tbsp'
  | 'cup'
  | 'pc'
  | 'pinch'
  | 'clove'
  | 'bunch'
  | 'can'
  | 'pack';

export type Aisle =
  | 'produce'
  | 'dairy'
  | 'meat'
  | 'bakery'
  | 'pantry'
  | 'frozen'
  | 'drinks'
  | 'household'
  | 'other';

export const AISLE_ORDER: Aisle[] = [
  'produce',
  'bakery',
  'dairy',
  'meat',
  'pantry',
  'frozen',
  'drinks',
  'household',
  'other',
];

export interface ParsedIngredient {
  raw: string;
  quantity: number | null;
  unit: Unit | null;
  name: string;
  normalizedName: string;
}

const UNIT_ALIASES: Record<string, Unit> = {
  g: 'g', gr: 'g', gram: 'g', grams: 'g', г: 'g', гр: 'g', грама: 'g',
  kg: 'kg', kilo: 'kg', kilos: 'kg', kilogram: 'kg', kilograms: 'kg', кг: 'kg', килограм: 'kg', килограма: 'kg',
  ml: 'ml', milliliter: 'ml', milliliters: 'ml', millilitre: 'ml', millilitres: 'ml', мл: 'ml',
  l: 'l', liter: 'l', liters: 'l', litre: 'l', litres: 'l', л: 'l', литър: 'l', литра: 'l',
  tsp: 'tsp', teaspoon: 'tsp', teaspoons: 'tsp', 'ч.л.': 'tsp', 'ч.л': 'tsp', чл: 'tsp',
  tbsp: 'tbsp', tablespoon: 'tbsp', tablespoons: 'tbsp', 'с.л.': 'tbsp', 'с.л': 'tbsp', сл: 'tbsp', 'к.с.': 'tbsp',
  cup: 'cup', cups: 'cup', 'ч.ч.': 'cup', 'ч.ч': 'cup', чаша: 'cup', чаши: 'cup', 'к.ч.': 'cup',
  pc: 'pc', pcs: 'pc', piece: 'pc', pieces: 'pc', бр: 'pc', 'бр.': 'pc', броя: 'pc', брой: 'pc',
  pinch: 'pinch', щипка: 'pinch', щипки: 'pinch',
  clove: 'clove', cloves: 'clove', скилидка: 'clove', скилидки: 'clove',
  bunch: 'bunch', връзка: 'bunch', връзки: 'bunch',
  can: 'can', cans: 'can', tin: 'can', tins: 'can', консерва: 'can', консерви: 'can',
  pack: 'pack', packs: 'pack', packet: 'pack', packets: 'pack', пакет: 'pack', пакета: 'pack', опаковка: 'pack',
};

const UNICODE_FRACTIONS: Record<string, number> = {
  '½': 0.5, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 0.25, '¾': 0.75, '⅛': 0.125, '⅜': 0.375, '⅝': 0.625, '⅞': 0.875,
};

/** Reads a leading amount: "2", "1.5", "1,5", "1/2", "1 1/2", "1½", "½", "2-3" (takes the upper bound). */
function readQuantity(text: string): { value: number; rest: string } | null {
  const s = text.trimStart();
  const m = s.match(
    /^(\d+(?:[.,]\d+)?)?(?:\s*([½⅓⅔¼¾⅛⅜⅝⅞]))?(?:\s+(\d+)\/(\d+)|\/(\d+))?(?:\s*[-–]\s*(\d+(?:[.,]\d+)?))?/,
  );
  if (!m || m[0].trim() === '') return null;
  const [whole, intPart, uni, mixNum, mixDen, slashDen, rangeHigh] = m;
  let value = 0;
  if (intPart && slashDen) {
    value = parseFloat(intPart) / parseFloat(slashDen);
  } else {
    if (intPart) value += parseFloat(intPart.replace(',', '.'));
    if (uni) value += UNICODE_FRACTIONS[uni];
    if (mixNum && mixDen) value += parseFloat(mixNum) / parseFloat(mixDen);
  }
  if (rangeHigh) value = parseFloat(rangeHigh.replace(',', '.'));
  if (!Number.isFinite(value) || value <= 0) return null;
  return { value, rest: s.slice(whole.length) };
}

function readUnit(text: string): { unit: Unit; rest: string } | null {
  const s = text.trimStart();
  // Units may be glued to a dot ("ч.л.") so match a run of letters and dots.
  const m = s.match(/^([\p{L}.]+)/u);
  if (!m) return null;
  const token = m[1].toLowerCase();
  const candidates = [token, token.replace(/\.$/, ''), token.replace(/\./g, '')];
  for (const c of candidates) {
    const unit = UNIT_ALIASES[c];
    if (unit) {
      const after = s.slice(m[1].length);
      // "g" must stand alone: "garlic" is not grams.
      if (after.length && /^[\p{L}]/u.test(after)) return null;
      return { unit, rest: after.replace(/^\s*(of|от)\s+/i, ' ') };
    }
  }
  return null;
}

/** "1 x 400 g" or "2 × 400 g" multipliers. */
function readMultiplier(text: string): { factor: number; rest: string } | null {
  const m = text.match(/^\s*[x×]\s*/i);
  if (!m) return null;
  const q = readQuantity(text.slice(m[0].length));
  if (!q) return null;
  return { factor: q.value, rest: q.rest };
}

export function parseIngredient(raw: string): ParsedIngredient {
  let text = raw.trim().replace(/^[-•*·]\s*/, '');
  let quantity: number | null = null;
  let unit: Unit | null = null;

  const q = readQuantity(text);
  if (q) {
    quantity = q.value;
    text = q.rest;
    const mult = readMultiplier(text);
    if (mult) {
      quantity *= mult.factor;
      text = mult.rest;
    }
    const u = readUnit(text);
    if (u) {
      unit = u.unit;
      text = u.rest;
    }
  }

  const name = text.trim().replace(/^[,.:]\s*/, '') || raw.trim();
  return { raw, quantity, unit, name, normalizedName: normalizeName(name) };
}

const DESCRIPTORS = [
  'chopped', 'diced', 'sliced', 'minced', 'grated', 'crumbled', 'fresh', 'large', 'small', 'medium',
  'finely', 'roughly', 'optional', 'to taste', 'peeled', 'melted', 'softened', 'room temperature',
  'нарязан', 'нарязана', 'нарязани', 'настърган', 'настъргана', 'натрошено', 'натрошено', 'пресен', 'прясно',
  'прясна', 'пресни', 'едър', 'едра', 'едри', 'дребни', 'ситно', 'на вкус', 'по желание', 'обелен', 'обелени',
  'разтопено', 'разтопен',
];

/**
 * A stable key for matching the same ingredient across recipes and shops:
 * lower case, no notes in brackets or after a comma, no prep words, singular.
 */
export function normalizeName(name: string): string {
  let s = name.toLowerCase();
  s = s.replace(/\(.*?\)/g, ' ');
  s = s.split(/[,;]/)[0];
  for (const d of DESCRIPTORS) {
    s = s.replace(new RegExp(`(^|\\s)${d.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=\\s|$)`, 'g'), ' ');
  }
  s = s.replace(/[^\p{L}\p{N}\s-]/gu, ' ').replace(/\s+/g, ' ').trim();
  return s
    .split(' ')
    .map(singularize)
    .join(' ');
}

function singularize(word: string): string {
  if (/[а-я]/.test(word)) return word; // Bulgarian plurals are too irregular to strip safely.
  if (word.length <= 3) return word;
  if (word.endsWith('ies')) return word.slice(0, -3) + 'y';
  if (/(tomato|potato)es$/.test(word)) return word.slice(0, -2);
  if (/(ch|sh|ss|x)es$/.test(word)) return word.slice(0, -2);
  if (word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

// ---------------------------------------------------------------------------
// Scaling and formatting

export function scaleQuantity(quantity: number | null, fromServings: number, toServings: number): number | null {
  if (quantity == null || !fromServings || fromServings === toServings) return quantity;
  return quantity * (toServings / fromServings);
}

const NICE_FRACTIONS: [number, string][] = [
  [0.125, '⅛'], [0.25, '¼'], [1 / 3, '⅓'], [0.5, '½'], [2 / 3, '⅔'], [0.75, '¾'],
];

/** Pretty amount for display: grams round to 5 or 10, spoons and cups use fractions. */
export function formatQuantity(quantity: number | null, unit: Unit | null): string {
  if (quantity == null) return '';
  if (unit === 'g' || unit === 'ml') {
    if (quantity >= 1000) return trimNumber(quantity / 1000, 2);
    if (quantity >= 100) return String(Math.round(quantity / 10) * 10);
    if (quantity >= 20) return String(Math.round(quantity / 5) * 5);
    return trimNumber(quantity, 1);
  }
  if (unit === 'kg' || unit === 'l') return trimNumber(quantity, 2);
  const whole = Math.floor(quantity);
  const frac = quantity - whole;
  if (frac < 0.06) return String(whole || trimNumber(quantity, 2));
  if (frac > 0.94) return String(whole + 1);
  const nice = NICE_FRACTIONS.find(([v]) => Math.abs(v - frac) < 0.05);
  if (nice) return whole ? `${whole}${nice[1]}` : nice[1];
  return trimNumber(quantity, 1);
}

function trimNumber(n: number, digits: number): string {
  return String(Number(n.toFixed(digits)));
}

/** Unit label after formatting; grams above 1000 become kg and so on. */
export function displayUnit(quantity: number | null, unit: Unit | null, lang: 'en' | 'bg'): string {
  if (!unit) return '';
  let u: Unit = unit;
  if (quantity != null && quantity >= 1000 && unit === 'g') u = 'kg';
  if (quantity != null && quantity >= 1000 && unit === 'ml') u = 'l';
  return UNIT_LABELS[lang][u];
}

export const UNIT_LABELS: Record<'en' | 'bg', Record<Unit, string>> = {
  en: { g: 'g', kg: 'kg', ml: 'ml', l: 'l', tsp: 'tsp', tbsp: 'tbsp', cup: 'cup', pc: 'pc', pinch: 'pinch', clove: 'clove', bunch: 'bunch', can: 'can', pack: 'pack' },
  bg: { g: 'г', kg: 'кг', ml: 'мл', l: 'л', tsp: 'ч.л.', tbsp: 'с.л.', cup: 'ч.ч.', pc: 'бр.', pinch: 'щипка', clove: 'скилидка', bunch: 'връзка', can: 'консерва', pack: 'пакет' },
};

export function formatAmount(quantity: number | null, unit: Unit | null, lang: 'en' | 'bg' = 'en'): string {
  const q = formatQuantity(quantity, unit);
  const u = displayUnit(quantity, unit, lang);
  return [q, u].filter(Boolean).join(' ');
}

// ---------------------------------------------------------------------------
// Aisles

const AISLE_KEYWORDS: Record<Exclude<Aisle, 'other'>, string[]> = {
  produce: [
    'tomato', 'onion', 'garlic', 'potato', 'carrot', 'pepper', 'cucumber', 'lettuce', 'spinach', 'lemon', 'lime',
    'apple', 'banana', 'orange', 'parsley', 'dill', 'basil', 'mint', 'herb', 'zucchini', 'courgette', 'eggplant',
    'aubergine', 'mushroom', 'cabbage', 'celery', 'leek', 'avocado', 'berry', 'strawberr', 'grape', 'ginger',
    'chili', 'chilli', 'salad', 'fruit', 'vegetable', 'pumpkin', 'squash', 'broccoli', 'cauliflower', 'kale',
    'домат', 'лук', 'чесън', 'картоф', 'морков', 'чушк', 'краставиц', 'маруля', 'спанак', 'лимон', 'ябълк', 'банан',
    'портокал', 'магданоз', 'копър', 'босилек', 'мент', 'джоджен', 'тиквичк', 'патладжан', 'гъб', 'зеле', 'целина',
    'праз', 'авокадо', 'ягод', 'грозде', 'джинджифил', 'люта', 'тиква', 'броколи', 'карфиол', 'плод', 'зеленчу',
  ],
  dairy: [
    'milk', 'cheese', 'feta', 'butter', 'yoghurt', 'yogurt', 'cream', 'egg', 'mozzarella', 'parmesan', 'ricotta',
    'kashkaval', 'sour cream', 'кисело мляко', 'мляко', 'сирене', 'кашкавал', 'масло', 'сметана', 'яйц', 'яйца',
    'извара', 'моцарела', 'пармезан', 'йогурт',
  ],
  meat: [
    'chicken', 'beef', 'pork', 'lamb', 'mince', 'bacon', 'ham', 'sausage', 'fish', 'salmon', 'tuna', 'shrimp',
    'prawn', 'turkey', 'пиле', 'пилешк', 'телешк', 'свинск', 'агнешк', 'кайма', 'бекон', 'шунка', 'наденица',
    'риба', 'сьомга', 'риба тон', 'скариди', 'пуешк', 'кренвирш', 'луканка',
  ],
  bakery: ['bread', 'bun', 'baguette', 'tortilla', 'pita', 'filo', 'phyllo', 'хляб', 'питка', 'кори', 'франзела', 'тортил'],
  pantry: [
    'flour', 'sugar', 'salt', 'oil', 'vinegar', 'rice', 'pasta', 'spaghetti', 'lentil', 'bean', 'chickpea',
    'baking powder', 'baking soda', 'yeast', 'honey', 'jam', 'spice', 'paprika', 'cumin', 'cinnamon', 'vanilla',
    'cocoa', 'chocolate', 'nut', 'almond', 'walnut', 'oat', 'sauce', 'stock', 'broth', 'tomato paste', 'canned',
    'брашно', 'захар', 'сол', 'олио', 'зехтин', 'оцет', 'ориз', 'паста', 'спагети', 'леща', 'боб', 'нахут',
    'бакпулвер', 'сода', 'мая', 'мед', 'конфитюр', 'подправк', 'червен пипер', 'черен пипер', 'кимион', 'канела',
    'ванилия', 'какао', 'шоколад', 'орех', 'бадем', 'овес', 'сос', 'бульон', 'доматено пюре', 'чубрица', 'риган',
  ],
  frozen: ['frozen', 'ice cream', 'замразен', 'сладолед'],
  drinks: ['water', 'juice', 'wine', 'beer', 'coffee', 'tea', 'soda', 'вода', 'сок', 'вино', 'бира', 'кафе', 'чай'],
  household: ['paper', 'foil', 'detergent', 'soap', 'sponge', 'bag', 'хартия', 'фолио', 'препарат', 'сапун', 'гъба за', 'торб'],
};

/** Longest keyword wins, so "tomato paste" is pantry while "tomato" is produce. */
export function aisleFor(name: string): Aisle {
  const s = name.toLowerCase();
  let best: { aisle: Aisle; len: number } = { aisle: 'other', len: 0 };
  for (const [aisle, words] of Object.entries(AISLE_KEYWORDS) as [Aisle, string[]][]) {
    for (const w of words) {
      if (w.length > best.len && s.includes(w)) best = { aisle, len: w.length };
    }
  }
  return best.aisle;
}

// ---------------------------------------------------------------------------
// Merging list items

export interface MergeableItem {
  normalizedName: string;
  quantity: number | null;
  unit: Unit | null;
}

const BASE: Partial<Record<Unit, { base: Unit; factor: number }>> = {
  kg: { base: 'g', factor: 1000 },
  g: { base: 'g', factor: 1 },
  l: { base: 'ml', factor: 1000 },
  ml: { base: 'ml', factor: 1 },
};

/**
 * Adds an incoming amount to an existing one if the units are compatible.
 * Returns null when they can't be combined (e.g. "2 pc" and "300 g").
 */
export function combineAmounts(
  a: { quantity: number | null; unit: Unit | null },
  b: { quantity: number | null; unit: Unit | null },
): { quantity: number | null; unit: Unit | null } | null {
  if (a.quantity == null && b.quantity == null) return { quantity: null, unit: a.unit ?? b.unit };
  if (a.quantity == null) return b;
  if (b.quantity == null) return a;
  if (a.unit === b.unit) return { quantity: a.quantity + b.quantity, unit: a.unit };
  // A bare count ("2 eggs") and pieces ("4 pc eggs") are the same thing.
  if ((a.unit ?? 'pc') === 'pc' && (b.unit ?? 'pc') === 'pc') return { quantity: a.quantity + b.quantity, unit: 'pc' };
  const ba = a.unit ? BASE[a.unit] : undefined;
  const bb = b.unit ? BASE[b.unit] : undefined;
  if (ba && bb && ba.base === bb.base) {
    return { quantity: a.quantity * ba.factor + b.quantity * bb.factor, unit: ba.base };
  }
  return null;
}

/** Finds the item an incoming one should merge into, if any. */
export function findMergeTarget<T extends MergeableItem & { checked?: boolean }>(
  items: T[],
  incoming: MergeableItem,
): T | undefined {
  return items.find(
    (i) => !i.checked && i.normalizedName === incoming.normalizedName && combineAmounts(i, incoming) !== null,
  );
}
