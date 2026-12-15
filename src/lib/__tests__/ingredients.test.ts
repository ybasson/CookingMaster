import {
  aisleFor,
  combineAmounts,
  findMergeTarget,
  formatAmount,
  formatQuantity,
  normalizeName,
  parseIngredient,
  scaleQuantity,
} from '../ingredients';

describe('parseIngredient', () => {
  it.each([
    ['400 g filo pastry', 400, 'g', 'filo pastry'],
    ['300g Bulgarian feta, crumbled', 300, 'g', 'Bulgarian feta, crumbled'],
    ['1/2 tsp salt', 0.5, 'tsp', 'salt'],
    ['1 1/2 cups of flour', 1.5, 'cup', 'flour'],
    ['1½ tbsp olive oil', 1.5, 'tbsp', 'olive oil'],
    ['4 eggs', 4, null, 'eggs'],
    ['2 × 400 g yoghurt', 800, 'g', 'yoghurt'],
    ['2-3 cloves garlic', 3, 'clove', 'garlic'],
    ['1 garlic bulb', 1, null, 'garlic bulb'],
    ['500 гр. брашно', 500, 'g', 'брашно'],
    ['2 ч.л. сол', 2, 'tsp', 'сол'],
    ['1,5 л мляко', 1.5, 'l', 'мляко'],
    ['3 бр. яйца', 3, 'pc', 'яйца'],
    ['Salt to taste', null, null, 'Salt to taste'],
    ['- 200 ml cream', 200, 'ml', 'cream'],
  ])('%s', (raw, quantity, unit, name) => {
    const p = parseIngredient(raw);
    if (quantity === null) expect(p.quantity).toBeNull();
    else expect(p.quantity).toBeCloseTo(quantity);
    expect(p.unit).toBe(unit);
    expect(p.name).toBe(name);
  });
});

describe('normalizeName', () => {
  it('drops prep words, notes and plurals', () => {
    expect(normalizeName('Bulgarian feta, crumbled')).toBe('bulgarian feta');
    expect(normalizeName('Tomatoes (ripe)')).toBe('tomato');
    expect(normalizeName('finely chopped onions')).toBe('onion');
    expect(normalizeName('Eggs')).toBe('egg');
    expect(normalizeName('нарязан лук')).toBe('лук');
  });
});

describe('scaling and formatting', () => {
  it('scales by servings', () => {
    expect(scaleQuantity(400, 6, 3)).toBe(200);
    expect(scaleQuantity(null, 6, 3)).toBeNull();
  });
  it('formats nicely', () => {
    expect(formatQuantity(0.5, 'tsp')).toBe('½');
    expect(formatQuantity(1.333, 'cup')).toBe('1⅓');
    expect(formatQuantity(133.3, 'g')).toBe('130');
    expect(formatAmount(1500, 'g')).toBe('1.5 kg');
    expect(formatAmount(2, 'tsp', 'bg')).toBe('2 ч.л.');
    expect(formatAmount(3, null)).toBe('3');
  });
});

describe('aisleFor', () => {
  it.each([
    ['Tomatoes', 'produce'],
    ['tomato paste', 'pantry'],
    ['Bulgarian feta', 'dairy'],
    ['кисело мляко', 'dairy'],
    ['filo pastry', 'bakery'],
    ['пилешко филе', 'meat'],
    ['брашно', 'pantry'],
    ['dish soap', 'household'],
    ['something odd', 'other'],
  ])('%s → %s', (name, aisle) => {
    expect(aisleFor(name)).toBe(aisle);
  });
});

describe('merging', () => {
  it('combines compatible units', () => {
    expect(combineAmounts({ quantity: 1, unit: 'kg' }, { quantity: 300, unit: 'g' })).toEqual({ quantity: 1300, unit: 'g' });
    expect(combineAmounts({ quantity: 2, unit: null }, { quantity: 4, unit: null })).toEqual({ quantity: 6, unit: null });
    expect(combineAmounts({ quantity: 2, unit: 'pc' }, { quantity: 300, unit: 'g' })).toBeNull();
    expect(combineAmounts({ quantity: 2, unit: null }, { quantity: 4, unit: 'pc' })).toEqual({ quantity: 6, unit: 'pc' });
  });
  it('finds an unchecked item with the same name', () => {
    const items = [
      { id: 1, normalizedName: 'egg', quantity: 2, unit: null, checked: true },
      { id: 2, normalizedName: 'egg', quantity: 4, unit: null, checked: false },
    ];
    expect(findMergeTarget(items, { normalizedName: 'egg', quantity: 2, unit: null })?.id).toBe(2);
    expect(findMergeTarget(items, { normalizedName: 'milk', quantity: 1, unit: 'l' })).toBeUndefined();
  });
});
