/**
 * Client model for the post-Hanukkah debrief. Mirrors functions/src/debriefAnswers.ts; the server
 * sanitizes everything again on save, so this file only needs to keep the UI and its gating in step.
 */

export type DebriefChoice = 'yes' | 'maybe' | 'no';
export type DebriefItemSentiment = 'loved' | 'disliked';
export type DebriefQuotePermission = 'first_name' | 'anonymous' | 'private';
export type DebriefReward = 'credit' | 'gift_card';

export type JewishLifeFrequency = 'very_often' | 'often' | 'sometimes' | 'rarely' | 'never';
export type JewishLifeParticipation = 'formal_personal_cultural' | 'family_organized' | 'digital' | 'none';
export type HouseholdStructure =
  | 'no_kids'
  | 'two_parents_same'
  | 'two_parents_different'
  | 'single_parent'
  | 'co_parenting'
  | 'grandparent_guardian'
  | 'other';

export type JewishLifeAnswers = {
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

export type DebriefItemAnswer = { used: boolean | null; rating: number | null; note: string };

export type DebriefAnswers = {
  overall: number | null;
  nightsThisYear: number | null;
  nightsLastYear: number | null;
  difference: { level: number | null; tags: string[]; note: string };
  items: Record<string, DebriefItemAnswer>;
  fit: number | null;
  hit: string;
  miss: string;
  nps: number | null;
  aroundBox: { pamphlet: string; instructions: string; presentation: string };
  price: number | null;
  futureHolidays: { passover: DebriefChoice | null; highHolidays: DebriefChoice | null; hanukkah: DebriefChoice | null };
  oneWord: string;
  anythingElse: string;
  jewishLife: JewishLifeAnswers;
  chatOpen: boolean | null;
  quote: DebriefQuotePermission | null;
};

export const DEBRIEF_QUESTION_TOTAL = 10;

export const DIFFERENCE_TAGS: { id: string; label: string }[] = [
  { id: 'easier', label: 'Easier' },
  { id: 'more_joyful', label: 'More joyful' },
  { id: 'more_meaningful', label: 'More meaningful' },
  { id: 'less_stressful', label: 'Less stressful' },
  { id: 'more_fun_for_kids', label: 'More fun for the kids' },
  { id: 'more_connected', label: 'More connected' },
  { id: 'more_jewish', label: 'More Jewish' },
];

export const OVERALL_LABELS = ['Not for us', 'Meh', 'Good', 'Great', 'Loved it'];
export const DIFFERENCE_LABELS = ['Worse', 'No different', 'A little different', 'Noticeably different', 'Completely different'];
/** Short tick captions for the difference slider. */
export const DIFFERENCE_TICKS = ['Worse', 'Same', 'A little', 'Noticeably', 'Completely'];
export const FIT_LABELS = ['Off the mark', 'Okay', 'Mostly right', 'Spot on'];
export const PRICE_LABELS = ['Way too expensive', 'A bit pricey', 'Fair for what we got', 'Good value', 'A steal'];

/** Fills any missing keys (older drafts, partial server docs) so every field the UI reads exists. */
export function mergeDebriefAnswers(raw: Partial<DebriefAnswers> | null | undefined): DebriefAnswers {
  const base = emptyDebriefAnswers();
  if (!raw) return base;
  return {
    ...base,
    ...raw,
    difference: { ...base.difference, ...(raw.difference ?? {}) },
    items: { ...base.items, ...(raw.items ?? {}) },
    aroundBox: { ...base.aroundBox, ...(raw.aroundBox ?? {}) },
    futureHolidays: { ...base.futureHolidays, ...(raw.futureHolidays ?? {}) },
    jewishLife: { ...base.jewishLife, ...(raw.jewishLife ?? {}) },
  };
}

/** Local autosave: written on every change, so it is never older than what the server has. */
export function debriefDraftKey(token: string | null): string {
  return `gj.debrief.draft.${token ?? 'signed-in'}`;
}

export type DebriefDraft = { answers: DebriefAnswers; step: number };

function draftStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function readLocalDraft(token: string | null): DebriefDraft | null {
  const raw = draftStorage()?.getItem(debriefDraftKey(token));
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as DebriefDraft;
    return { answers: mergeDebriefAnswers(parsed.answers), step: Number(parsed.step) || 0 };
  } catch {
    return null;
  }
}

export function writeLocalDraft(token: string | null, draft: DebriefDraft): void {
  try {
    draftStorage()?.setItem(debriefDraftKey(token), JSON.stringify(draft));
  } catch {
    // Storage full or blocked (private mode): the server autosave still runs.
  }
}

export function clearLocalDraft(token: string | null): void {
  try {
    draftStorage()?.removeItem(debriefDraftKey(token));
  } catch {
    // ignore
  }
}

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

/** Steps that must be answered before Continue enables. */
export type RequiredStep = 'overall' | 'nightsThisYear' | 'nightsLastYear' | 'difference' | 'fit' | 'hitOrMiss' | 'nps' | 'price' | 'futureHolidays';

export function missingRequired(a: DebriefAnswers): RequiredStep[] {
  const missing: RequiredStep[] = [];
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

export const REQUIRED_STEP_LABELS: Record<RequiredStep, string> = {
  overall: 'Overall rating',
  nightsThisYear: 'Nights this year',
  nightsLastYear: 'Nights last year',
  difference: 'Did it feel different',
  fit: 'Box fit',
  hitOrMiss: 'What worked or what missed',
  nps: 'Likelihood to recommend',
  price: 'Price and value',
  futureHolidays: 'Future holiday boxes',
};
