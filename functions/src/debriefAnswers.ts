/**
 * Shape and validation for the post-Hanukkah debrief answers (client: src/screens/debrief/debriefAnswers.ts).
 * Everything the client sends goes through `sanitizeDebriefAnswers` before it is stored. Unknown keys,
 * out-of-range numbers, and item ids that aren't in the family's box are dropped, never trusted.
 */

export type DebriefChoice = 'yes' | 'maybe' | 'no';
export type DebriefItemSentiment = 'loved' | 'disliked';
export type DebriefQuotePermission = 'first_name' | 'anonymous' | 'private';

export const JEWISH_LIFE_FREQUENCY = ['very_often', 'often', 'sometimes', 'rarely', 'never'] as const;
export type JewishLifeFrequency = (typeof JEWISH_LIFE_FREQUENCY)[number];

export const JEWISH_LIFE_PARTICIPATION = [
  'formal_personal_cultural',
  'family_organized',
  'digital',
  'none',
] as const;
export type JewishLifeParticipation = (typeof JEWISH_LIFE_PARTICIPATION)[number];

export const HOUSEHOLD_STRUCTURES = [
  'no_kids',
  'two_parents_same',
  'two_parents_different',
  'single_parent',
  'co_parenting',
  'grandparent_guardian',
  'other',
] as const;
export type HouseholdStructure = (typeof HOUSEHOLD_STRUCTURES)[number];

export type JewishLifeAnswers = {
  /** 0 (Not connected at all) to 10 (Very connected). */
  connectedness: number | null;
  frequency: JewishLifeFrequency | null;
  participation: JewishLifeParticipation[];
  identifyJewish: boolean | null;
  regularSynagogue: boolean | null;
  hebrewDaySchool: boolean | null;
  dailyLife: boolean | null;
  householdStructure: HouseholdStructure | null;
  householdStructureOther: string;
};

export const DEBRIEF_DIFFERENCE_TAGS = [
  'easier',
  'more_joyful',
  'more_meaningful',
  'less_stressful',
  'more_fun_for_kids',
  'more_connected',
  'more_jewish',
  'a_bit_chaotic',
  'too_much_work',
  'underwhelming',
] as const;

export type DebriefAnswers = {
  /** Q1 overall, 1–5. */
  overall: number | null;
  /** Q2 nights celebrated this year, 0–8. */
  nightsThisYear: number | null;
  /** Q3 nights celebrated last year, 0–8. */
  nightsLastYear: number | null;
  /** Q4 did it feel different: level 1–4, adjective tags, optional note. */
  difference: { level: number | null; tags: string[]; note: string };
  /** Q5 per-item ratings keyed by catalog itemId (rating 0–100 from Disliked to Loved). */
  items: Record<string, { used: boolean | null; rating: number | null; note: string }>;
  /** Q6 personalization fit, 1–4. */
  fit: number | null;
  /** Q7 what worked. */
  hit: string;
  /** Q7 what missed or would change. */
  miss: string;
  /** Q8 likelihood to recommend, 0–10. */
  nps: number | null;
  /** Q9 optional one-line notes on the pieces around the box. */
  aroundBox: { pamphlet: string; instructions: string; presentation: string };
  /** Q10 price and value, 1–5. */
  price: number | null;
  /** Q11 future holiday boxes. */
  futureHolidays: { passover: DebriefChoice | null; highHolidays: DebriefChoice | null; hanukkah: DebriefChoice | null };
  /** Q12 one word or phrase. */
  oneWord: string;
  /** Q12 anything else. */
  anythingElse: string;
  /** Q13 Jewish life & household context. */
  jewishLife: JewishLifeAnswers;
  /** Q14 open to a follow-up chat (no commitment). */
  chatOpen: boolean | null;
  /** Q14 quote permission. */
  quote: DebriefQuotePermission | null;
};

/** Future-holiday choices that sync to a storefront notify list when they are "yes". */
export const DEBRIEF_INTEREST_KEYS: Record<keyof DebriefAnswers['futureHolidays'], string> = {
  passover: 'passover-2027-notify',
  highHolidays: 'high-holidays-sukkot-2027',
  hanukkah: 'hanukkah-2027-notify',
};

export const MAX_SHORT_TEXT = 300;
export const MAX_LONG_TEXT = 2000;

export const REQUIRED_DEBRIEF_KEYS = [
  'overall',
  'nightsThisYear',
  'nightsLastYear',
  'difference',
  'fit',
  'hitOrMiss',
  'nps',
  'price',
  'futureHolidays',
] as const;

export type RequiredDebriefKey = (typeof REQUIRED_DEBRIEF_KEYS)[number];

export function emptyDebriefAnswers(): DebriefAnswers {
  return {
    overall: null,
    nightsThisYear: null,
    nightsLastYear: null,
    difference: { level: null, tags: [], note: '' },
    items: {},
    fit: null,
    hit: '',
    miss: '',
    nps: null,
    aroundBox: { pamphlet: '', instructions: '', presentation: '' },
    price: null,
    futureHolidays: { passover: null, highHolidays: null, hanukkah: null },
    oneWord: '',
    anythingElse: '',
    jewishLife: {
      connectedness: null,
      frequency: null,
      participation: [],
      identifyJewish: null,
      regularSynagogue: null,
      hebrewDaySchool: null,
      dailyLife: null,
      householdStructure: null,
      householdStructureOther: '',
    },
    chatOpen: null,
    quote: null,
  };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function intInRange(v: unknown, min: number, max: number): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  const n = Math.round(v);
  return n >= min && n <= max ? n : null;
}

function numInRange(v: unknown, min: number, max: number, decimals = 1): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  if (v < min || v > max) return null;
  const factor = 10 ** decimals;
  return Math.round(v * factor) / factor;
}

function text(v: unknown, max: number): string {
  return typeof v === 'string' ? v.trim().slice(0, max) : '';
}

function choice<T extends string>(v: unknown, allowed: readonly T[]): T | null {
  return typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : null;
}

/**
 * Coerce untrusted client input into a well-formed answers object. `itemIds` is the family's box;
 * ratings for any other item are dropped.
 */
export function sanitizeDebriefAnswers(raw: unknown, itemIds: readonly string[]): DebriefAnswers {
  const src = isRecord(raw) ? raw : {};
  const out = emptyDebriefAnswers();
  out.overall = intInRange(src.overall, 0, 100);
  out.nightsThisYear = numInRange(src.nightsThisYear, 0, 8, 1);
  out.nightsLastYear = numInRange(src.nightsLastYear, 0, 8, 1);

  const diff = isRecord(src.difference) ? src.difference : {};
  const tags = Array.isArray(diff.tags)
    ? diff.tags.filter((t): t is (typeof DEBRIEF_DIFFERENCE_TAGS)[number] =>
        (DEBRIEF_DIFFERENCE_TAGS as readonly string[]).includes(t as string)
      )
    : [];
  out.difference = {
    level: intInRange(diff.level, 0, 100),
    tags: [...new Set(tags)],
    note: text(diff.note, MAX_LONG_TEXT),
  };

  const allowedItems = new Set(itemIds);
  const rawItems = isRecord(src.items) ? src.items : {};
  for (const [itemId, value] of Object.entries(rawItems)) {
    if (!allowedItems.has(itemId) || !isRecord(value)) continue;
    const used = typeof value.used === 'boolean' ? value.used : null;
    const rating = intInRange(value.rating, 0, 100);
    const note = text(value.note, MAX_LONG_TEXT);
    if (used === null && rating === null && !note) continue;
    out.items[itemId] = { used, rating, note };
  }

  out.fit = intInRange(src.fit, 0, 100);
  out.hit = text(src.hit, MAX_LONG_TEXT);
  out.miss = text(src.miss, MAX_LONG_TEXT);
  out.nps = intInRange(src.nps, 0, 100);

  const around = isRecord(src.aroundBox) ? src.aroundBox : {};
  out.aroundBox = {
    pamphlet: text(around.pamphlet, MAX_LONG_TEXT),
    instructions: text(around.instructions, MAX_LONG_TEXT),
    presentation: text(around.presentation, MAX_LONG_TEXT),
  };

  out.price = intInRange(src.price, 0, 100);

  const future = isRecord(src.futureHolidays) ? src.futureHolidays : {};
  const yesMaybeNo = ['yes', 'maybe', 'no'] as const;
  out.futureHolidays = {
    passover: choice(future.passover, yesMaybeNo),
    highHolidays: choice(future.highHolidays, yesMaybeNo),
    hanukkah: choice(future.hanukkah, yesMaybeNo),
  };

  out.oneWord = text(src.oneWord, MAX_SHORT_TEXT);
  out.anythingElse = text(src.anythingElse, MAX_LONG_TEXT);

  const jl = isRecord(src.jewishLife) ? src.jewishLife : {};
  const rawPart = Array.isArray(jl.participation)
    ? jl.participation.filter((p): p is JewishLifeParticipation =>
        (JEWISH_LIFE_PARTICIPATION as readonly string[]).includes(p as string)
      )
    : [];
  const uniqPart = [...new Set(rawPart)];
  const participation: JewishLifeParticipation[] = uniqPart.includes('none') ? ['none'] : uniqPart;
  const householdStructure = choice(jl.householdStructure, HOUSEHOLD_STRUCTURES);
  out.jewishLife = {
    connectedness: intInRange(jl.connectedness, 0, 10),
    frequency: choice(jl.frequency, JEWISH_LIFE_FREQUENCY),
    participation,
    identifyJewish: typeof jl.identifyJewish === 'boolean' ? jl.identifyJewish : null,
    regularSynagogue: typeof jl.regularSynagogue === 'boolean' ? jl.regularSynagogue : null,
    hebrewDaySchool: typeof jl.hebrewDaySchool === 'boolean' ? jl.hebrewDaySchool : null,
    dailyLife: typeof jl.dailyLife === 'boolean' ? jl.dailyLife : null,
    householdStructure,
    householdStructureOther: householdStructure === 'other' ? text(jl.householdStructureOther, MAX_SHORT_TEXT) : '',
  };

  out.chatOpen = typeof src.chatOpen === 'boolean' ? src.chatOpen : null;
  out.quote = choice(src.quote, ['first_name', 'anonymous', 'private'] as const);
  return out;
}

/** Required questions still unanswered. Empty array means the debrief can be submitted. */
export function missingRequiredDebriefKeys(a: DebriefAnswers): RequiredDebriefKey[] {
  const missing: RequiredDebriefKey[] = [];
  if (a.overall == null) missing.push('overall');
  if (a.nightsThisYear == null) missing.push('nightsThisYear');
  if (a.nightsLastYear == null) missing.push('nightsLastYear');
  if (a.difference.level == null) missing.push('difference');
  if (a.fit == null) missing.push('fit');
  if (!a.hit.trim() && !a.miss.trim()) missing.push('hitOrMiss');
  if (a.nps == null) missing.push('nps');
  if (a.price == null) missing.push('price');
  const f = a.futureHolidays;
  if (f.passover == null || f.highHolidays == null || f.hanukkah == null) missing.push('futureHolidays');
  return missing;
}

/** Storefront interest keys to add for each future-holiday "yes". */
export function interestKeysForYes(a: DebriefAnswers): string[] {
  return (Object.keys(DEBRIEF_INTEREST_KEYS) as (keyof DebriefAnswers['futureHolidays'])[])
    .filter((k) => a.futureHolidays[k] === 'yes')
    .map((k) => DEBRIEF_INTEREST_KEYS[k]);
}

/** Nights this year minus last year, or null until both are answered. */
export function nightsDelta(a: DebriefAnswers): number | null {
  if (a.nightsThisYear == null || a.nightsLastYear == null) return null;
  return a.nightsThisYear - a.nightsLastYear;
}
