import { matchIngredient, parseVoiceCommand } from '../voice-commands';

describe('parseVoiceCommand', () => {
  it.each([
    ['OK, next step', { type: 'next' }],
    ['next', { type: 'next' }],
    ['Следваща стъпка', { type: 'next' }],
    ['готово', { type: 'next' }],
    ['go back', { type: 'back' }],
    ['назад', { type: 'back' }],
    ['repeat that', { type: 'repeat' }],
    ['повтори', { type: 'repeat' }],
    ['start the timer', { type: 'timer', minutes: null }],
    ['set a timer for 20 minutes', { type: 'timer', minutes: 20 }],
    ['timer twenty minutes', { type: 'timer', minutes: 20 }],
    ['таймер 15 минути', { type: 'timer', minutes: 15 }],
    ['таймер за един час', { type: 'timer', minutes: 60 }],
    ['stop the timer', { type: 'stopTimer' }],
    ['how much flour?', { type: 'ingredient', query: 'flour' }],
    ['how many eggs do I need', { type: 'ingredient', query: 'eggs' }],
    ['колко сирене', { type: 'ingredient', query: 'сирене' }],
    ['what are the ingredients', { type: 'ingredients' }],
    ["I'm done cooking", { type: 'exit' }],
    ['banana bread', { type: 'unknown', text: 'banana bread' }],
  ])('%s', (said, expected) => {
    expect(parseVoiceCommand(said)).toEqual(expected);
  });
});

describe('matchIngredient', () => {
  const list = [{ name: 'All-purpose flour' }, { name: 'Bulgarian feta' }, { name: 'Eggs' }, { name: 'Сирене' }];
  it('finds by substring or stem', () => {
    expect(matchIngredient(list, 'flour')?.name).toBe('All-purpose flour');
    expect(matchIngredient(list, 'egg')?.name).toBe('Eggs');
    expect(matchIngredient(list, 'feta cheese')?.name).toBe('Bulgarian feta');
    expect(matchIngredient(list, 'сирене')?.name).toBe('Сирене');
    expect(matchIngredient(list, 'sugar')).toBeUndefined();
  });
});
