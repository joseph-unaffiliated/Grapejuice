"use strict";
/**
 * Shape and validation for the post-Hanukkah debrief answers (client: src/screens/debrief/debriefAnswers.ts).
 * Everything the client sends goes through `sanitizeDebriefAnswers` before it is stored. Unknown keys,
 * out-of-range numbers, and item ids that aren't in the family's box are dropped, never trusted.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.REQUIRED_DEBRIEF_KEYS = exports.MAX_LONG_TEXT = exports.MAX_SHORT_TEXT = exports.DEBRIEF_INTEREST_KEYS = exports.DEBRIEF_DIFFERENCE_TAGS = exports.HOUSEHOLD_STRUCTURES = exports.JEWISH_LIFE_PARTICIPATION = exports.JEWISH_LIFE_FREQUENCY = void 0;
exports.emptyDebriefAnswers = emptyDebriefAnswers;
exports.sanitizeDebriefAnswers = sanitizeDebriefAnswers;
exports.missingRequiredDebriefKeys = missingRequiredDebriefKeys;
exports.interestKeysForYes = interestKeysForYes;
exports.nightsDelta = nightsDelta;
exports.JEWISH_LIFE_FREQUENCY = ['very_often', 'often', 'sometimes', 'rarely', 'never'];
exports.JEWISH_LIFE_PARTICIPATION = [
    'formal_personal_cultural',
    'family_organized',
    'digital',
    'none',
];
exports.HOUSEHOLD_STRUCTURES = [
    'no_kids',
    'two_parents_same',
    'two_parents_different',
    'single_parent',
    'co_parenting',
    'grandparent_guardian',
    'other',
];
exports.DEBRIEF_DIFFERENCE_TAGS = [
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
];
/** Future-holiday choices that sync to a storefront notify list when they are "yes". */
exports.DEBRIEF_INTEREST_KEYS = {
    passover: 'passover-2027-notify',
    highHolidays: 'high-holidays-sukkot-2027',
    hanukkah: 'hanukkah-2027-notify',
};
exports.MAX_SHORT_TEXT = 300;
exports.MAX_LONG_TEXT = 2000;
exports.REQUIRED_DEBRIEF_KEYS = [
    'overall',
    'nightsThisYear',
    'nightsLastYear',
    'difference',
    'fit',
    'hitOrMiss',
    'nps',
    'price',
    'futureHolidays',
];
function emptyDebriefAnswers() {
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
function isRecord(v) {
    return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function intInRange(v, min, max) {
    if (typeof v !== 'number' || !Number.isFinite(v))
        return null;
    const n = Math.round(v);
    return n >= min && n <= max ? n : null;
}
function numInRange(v, min, max, decimals = 1) {
    if (typeof v !== 'number' || !Number.isFinite(v))
        return null;
    if (v < min || v > max)
        return null;
    const factor = 10 ** decimals;
    return Math.round(v * factor) / factor;
}
function text(v, max) {
    return typeof v === 'string' ? v.trim().slice(0, max) : '';
}
function choice(v, allowed) {
    return typeof v === 'string' && allowed.includes(v) ? v : null;
}
/**
 * Coerce untrusted client input into a well-formed answers object. `itemIds` is the family's box;
 * ratings for any other item are dropped.
 */
function sanitizeDebriefAnswers(raw, itemIds) {
    const src = isRecord(raw) ? raw : {};
    const out = emptyDebriefAnswers();
    out.overall = intInRange(src.overall, 0, 100);
    out.nightsThisYear = numInRange(src.nightsThisYear, 0, 8, 1);
    out.nightsLastYear = numInRange(src.nightsLastYear, 0, 8, 1);
    const diff = isRecord(src.difference) ? src.difference : {};
    const tags = Array.isArray(diff.tags)
        ? diff.tags.filter((t) => exports.DEBRIEF_DIFFERENCE_TAGS.includes(t))
        : [];
    out.difference = {
        level: intInRange(diff.level, 0, 100),
        tags: [...new Set(tags)],
        note: text(diff.note, exports.MAX_LONG_TEXT),
    };
    const allowedItems = new Set(itemIds);
    const rawItems = isRecord(src.items) ? src.items : {};
    for (const [itemId, value] of Object.entries(rawItems)) {
        if (!allowedItems.has(itemId) || !isRecord(value))
            continue;
        const used = typeof value.used === 'boolean' ? value.used : null;
        const rating = intInRange(value.rating, 0, 100);
        const note = text(value.note, exports.MAX_LONG_TEXT);
        if (used === null && rating === null && !note)
            continue;
        out.items[itemId] = { used, rating, note };
    }
    out.fit = intInRange(src.fit, 0, 100);
    out.hit = text(src.hit, exports.MAX_LONG_TEXT);
    out.miss = text(src.miss, exports.MAX_LONG_TEXT);
    out.nps = intInRange(src.nps, 0, 100);
    const around = isRecord(src.aroundBox) ? src.aroundBox : {};
    out.aroundBox = {
        pamphlet: text(around.pamphlet, exports.MAX_LONG_TEXT),
        instructions: text(around.instructions, exports.MAX_LONG_TEXT),
        presentation: text(around.presentation, exports.MAX_LONG_TEXT),
    };
    out.price = intInRange(src.price, 0, 100);
    const future = isRecord(src.futureHolidays) ? src.futureHolidays : {};
    const yesMaybeNo = ['yes', 'maybe', 'no'];
    out.futureHolidays = {
        passover: choice(future.passover, yesMaybeNo),
        highHolidays: choice(future.highHolidays, yesMaybeNo),
        hanukkah: choice(future.hanukkah, yesMaybeNo),
    };
    out.oneWord = text(src.oneWord, exports.MAX_SHORT_TEXT);
    out.anythingElse = text(src.anythingElse, exports.MAX_LONG_TEXT);
    const jl = isRecord(src.jewishLife) ? src.jewishLife : {};
    const rawPart = Array.isArray(jl.participation)
        ? jl.participation.filter((p) => exports.JEWISH_LIFE_PARTICIPATION.includes(p))
        : [];
    const uniqPart = [...new Set(rawPart)];
    const participation = uniqPart.includes('none') ? ['none'] : uniqPart;
    const householdStructure = choice(jl.householdStructure, exports.HOUSEHOLD_STRUCTURES);
    out.jewishLife = {
        connectedness: intInRange(jl.connectedness, 0, 10),
        frequency: choice(jl.frequency, exports.JEWISH_LIFE_FREQUENCY),
        participation,
        identifyJewish: typeof jl.identifyJewish === 'boolean' ? jl.identifyJewish : null,
        regularSynagogue: typeof jl.regularSynagogue === 'boolean' ? jl.regularSynagogue : null,
        hebrewDaySchool: typeof jl.hebrewDaySchool === 'boolean' ? jl.hebrewDaySchool : null,
        dailyLife: typeof jl.dailyLife === 'boolean' ? jl.dailyLife : null,
        householdStructure,
        householdStructureOther: householdStructure === 'other' ? text(jl.householdStructureOther, exports.MAX_SHORT_TEXT) : '',
    };
    out.chatOpen = typeof src.chatOpen === 'boolean' ? src.chatOpen : null;
    out.quote = choice(src.quote, ['first_name', 'anonymous', 'private']);
    return out;
}
/** Required questions still unanswered. Empty array means the debrief can be submitted. */
function missingRequiredDebriefKeys(a) {
    const missing = [];
    if (a.overall == null)
        missing.push('overall');
    if (a.nightsThisYear == null)
        missing.push('nightsThisYear');
    if (a.nightsLastYear == null)
        missing.push('nightsLastYear');
    if (a.difference.level == null)
        missing.push('difference');
    if (a.fit == null)
        missing.push('fit');
    if (!a.hit.trim() && !a.miss.trim())
        missing.push('hitOrMiss');
    if (a.nps == null)
        missing.push('nps');
    if (a.price == null)
        missing.push('price');
    const f = a.futureHolidays;
    if (f.passover == null || f.highHolidays == null || f.hanukkah == null)
        missing.push('futureHolidays');
    return missing;
}
/** Storefront interest keys to add for each future-holiday "yes". */
function interestKeysForYes(a) {
    return Object.keys(exports.DEBRIEF_INTEREST_KEYS)
        .filter((k) => a.futureHolidays[k] === 'yes')
        .map((k) => exports.DEBRIEF_INTEREST_KEYS[k]);
}
/** Nights this year minus last year, or null until both are answered. */
function nightsDelta(a) {
    if (a.nightsThisYear == null || a.nightsLastYear == null)
        return null;
    return a.nightsThisYear - a.nightsLastYear;
}
//# sourceMappingURL=debriefAnswers.js.map