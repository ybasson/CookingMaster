/**
 * Turns what the user said in cooking mode into a command.
 * Speech-to-text runs on the phone; this only interprets the transcript.
 * English and Bulgarian.
 */

export type VoiceCommand =
  | { type: 'next' }
  | { type: 'back' }
  | { type: 'repeat' }
  | { type: 'timer'; minutes: number | null } // null = the step's own timer
  | { type: 'stopTimer' }
  | { type: 'ingredient'; query: string }
  | { type: 'ingredients' }
  | { type: 'exit' }
  | { type: 'unknown'; text: string };

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, 'forty five': 45, sixty: 60, ninety: 90,
  half: 0.5, 'an hour': 60, 'a minute': 1,
  един: 1, една: 1, едно: 1, два: 2, две: 2, три: 3, четири: 4, пет: 5, шест: 6, седем: 7, осем: 8, девет: 9,
  десет: 10, петнайсет: 15, петнадесет: 15, двайсет: 20, двадесет: 20, трийсет: 30, тридесет: 30,
  четиресет: 40, четиридесет: 40, шейсет: 60, шестдесет: 60, половин: 0.5,
};

function has(text: string, words: string[]): boolean {
  return words.some((w) => new RegExp(`(^|[^\\p{L}])${w}($|[^\\p{L}])`, 'u').test(text));
}

function readMinutes(text: string): number | null {
  const hours = /(час|hour)/u.test(text);
  const digit = text.match(/(\d+(?:[.,]\d+)?)/);
  let n: number | null = digit ? parseFloat(digit[1].replace(',', '.')) : null;
  if (n == null) {
    // Longest phrase first so "forty five" beats "five".
    const keys = Object.keys(NUMBER_WORDS).sort((a, b) => b.length - a.length);
    for (const k of keys) {
      if (has(text, [k])) {
        n = NUMBER_WORDS[k];
        break;
      }
    }
  }
  if (n == null) return hours ? 60 : null;
  return hours ? Math.round(n * 60) : Math.round(n * 10) / 10;
}

export function parseVoiceCommand(transcript: string): VoiceCommand {
  const text = transcript
    .toLowerCase()
    .replace(/^(ok(ay)?|hey|окей|ок)[,\s]+/u, '')
    .replace(/[?!.,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!text) return { type: 'unknown', text };

  // Questions about amounts come first: "how much flour" must not hit other rules.
  const amount = text.match(/^(?:how (?:much|many)|колко)\s+(?:of\s+(?:the\s+)?|the\s+)?(.+?)(?:\s+(?:do i need|is it|трябва|ми трябва|ми трябват))?$/u);
  if (amount && amount[1] && !/(minute|минут|time|време)/u.test(amount[1])) {
    return { type: 'ingredient', query: amount[1].trim() };
  }

  if (has(text, ['stop the timer', 'cancel the timer', 'спри таймера', 'изключи таймера'])) return { type: 'stopTimer' };

  if (has(text, ['timer', 'таймер', 'set a timer', 'засечи', 'засичай'])) {
    return { type: 'timer', minutes: readMinutes(text) };
  }

  if (has(text, ['ingredients', 'съставки', 'продукти', 'продуктите', 'съставките'])) return { type: 'ingredients' };

  if (has(text, ['exit', 'close', 'stop cooking', "i'm done", 'done cooking', 'изход', 'затвори', 'край', 'приключих'])) {
    return { type: 'exit' };
  }

  if (has(text, ['repeat', 'again', 'say that again', 'what', 'pardon', 'повтори', 'отново', 'пак', 'какво'])) {
    return { type: 'repeat' };
  }

  if (has(text, ['back', 'previous', 'go back', 'last step', 'назад', 'предишна', 'предишната', 'върни'])) {
    return { type: 'back' };
  }

  if (has(text, ['next', 'continue', 'go on', 'done', 'forward', 'следваща', 'следващата', 'следващ', 'напред', 'продължи', 'готово', 'готов', 'готова', 'нататък'])) {
    return { type: 'next' };
  }

  return { type: 'unknown', text };
}

/** Finds the ingredient a spoken query refers to, e.g. "flour" → "All-purpose flour". */
export function matchIngredient<T extends { name: string }>(ingredients: T[], query: string): T | undefined {
  const q = query.toLowerCase().trim();
  const exact = ingredients.find((i) => i.name.toLowerCase() === q);
  if (exact) return exact;
  const contains = ingredients.find((i) => i.name.toLowerCase().includes(q));
  if (contains) return contains;
  // Match on word stems: first 4 letters of each spoken word.
  const stems = q.split(/\s+/).filter((w) => w.length >= 3).map((w) => w.slice(0, Math.min(4, w.length)));
  return ingredients.find((i) => {
    const words = i.name.toLowerCase().split(/[^\p{L}]+/u);
    return stems.some((s) => words.some((w) => w.startsWith(s)));
  });
}
