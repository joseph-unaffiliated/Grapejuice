import assert from 'node:assert/strict';
import {
  emptyDebriefAnswers,
  interestKeysForYes,
  missingRequiredDebriefKeys,
  nightsDelta,
  sanitizeDebriefAnswers,
} from './debriefAnswers';

const BOX = ['book-a', 'stuffie-b'];

// Empty input sanitizes to the empty shape and is missing every required answer.
const blank = sanitizeDebriefAnswers(undefined, BOX);
assert.deepEqual(blank, emptyDebriefAnswers());
assert.ok(missingRequiredDebriefKeys(blank).length >= 8);

// Out-of-range numbers and unknown choices are dropped, not clamped into a valid answer.
const junk = sanitizeDebriefAnswers(
  {
    overall: 101,
    nightsThisYear: -1,
    nightsLastYear: 3.4,
    difference: { level: 65, tags: ['easier', 'not_a_tag'], note: '  ok  ' },
    fit: -5,
    nps: 150,
    price: 75,
    futureHolidays: { passover: 'yes', highHolidays: 'definitely', hanukkah: 'no' },
    quote: 'public',
  },
  BOX
);
assert.equal(junk.overall, null);
assert.equal(junk.nightsThisYear, null);
assert.equal(junk.nightsLastYear, 3.4);
assert.deepEqual(junk.difference, { level: 65, tags: ['easier'], note: 'ok' });
assert.equal(junk.fit, null);
assert.equal(junk.nps, null);
assert.equal(junk.price, 75);
assert.deepEqual(junk.futureHolidays, { passover: 'yes', highHolidays: null, hanukkah: 'no' });
assert.equal(junk.quote, null);

// Item ratings only survive for items actually in the family's box.
const items = sanitizeDebriefAnswers(
  {
    items: {
      'book-a': { used: true, rating: 92, note: 'kids read it twice' },
      'not-in-box': { used: true, rating: 80, note: 'spoofed' },
      'stuffie-b': { used: null, rating: null, note: '' },
    },
  },
  BOX
);
assert.deepEqual(Object.keys(items.items), ['book-a']);
assert.equal(items.items['book-a'].rating, 92);

// Text fields are trimmed and capped.
const long = sanitizeDebriefAnswers({ hit: 'x'.repeat(5000) }, BOX);
assert.equal(long.hit.length, 2000);

// A complete set of required answers passes.
const complete = sanitizeDebriefAnswers(
  {
    overall: 5,
    nightsThisYear: 8,
    nightsLastYear: 3,
    difference: { level: 3, tags: ['more_joyful'], note: '' },
    fit: 4,
    hit: 'The latke kit',
    nps: 9,
    price: 4,
    futureHolidays: { passover: 'yes', highHolidays: 'maybe', hanukkah: 'yes' },
    oneWord: 'Joyful',
  },
  BOX
);
assert.deepEqual(missingRequiredDebriefKeys(complete), []);
assert.deepEqual(interestKeysForYes(complete), ['passover-2027-notify', 'hanukkah-2027-notify']);
assert.equal(nightsDelta(complete), 5);
assert.equal(nightsDelta(blank), null);

// "What worked" or "what missed" satisfies the open question requirement.
const missMissing = { ...complete, hit: '', miss: '' };
assert.deepEqual(missingRequiredDebriefKeys(missMissing), ['hitOrMiss']);
const onlyMiss = { ...complete, hit: '', miss: 'The box was heavy' };
assert.deepEqual(missingRequiredDebriefKeys(onlyMiss), []);

// Future holidays are required as a set: a single answer leaves the other two open.
const partialFuture = { ...complete, futureHolidays: { passover: 'yes' as const, highHolidays: null, hanukkah: null } };
assert.deepEqual(missingRequiredDebriefKeys(partialFuture), ['futureHolidays']);

// Jewish life & household answers sanitize cleanly (including exclusive "none" and "other" text).
const jl = sanitizeDebriefAnswers(
  {
    jewishLife: {
      connectedness: 8,
      frequency: 'often',
      participation: ['digital', 'none', 'bogus'],
      identifyJewish: true,
      regularSynagogue: false,
      hebrewDaySchool: false,
      dailyLife: true,
      householdStructure: 'other',
      householdStructureOther: '  Multigenerational home  ',
    },
  },
  BOX
);
assert.equal(jl.jewishLife.connectedness, 8);
assert.equal(jl.jewishLife.frequency, 'often');
assert.deepEqual(jl.jewishLife.participation, ['none']);
assert.equal(jl.jewishLife.identifyJewish, true);
assert.equal(jl.jewishLife.regularSynagogue, false);
assert.equal(jl.jewishLife.householdStructure, 'other');
assert.equal(jl.jewishLife.householdStructureOther, 'Multigenerational home');

const jlInvalid = sanitizeDebriefAnswers(
  {
    jewishLife: {
      connectedness: 12,
      frequency: 'always',
      householdStructure: 'single_parent',
      householdStructureOther: 'should be cleared',
    },
  },
  BOX
);
assert.equal(jlInvalid.jewishLife.connectedness, null);
assert.equal(jlInvalid.jewishLife.frequency, null);
assert.equal(jlInvalid.jewishLife.householdStructure, 'single_parent');
assert.equal(jlInvalid.jewishLife.householdStructureOther, '');

console.log('debriefAnswers tests passed');
