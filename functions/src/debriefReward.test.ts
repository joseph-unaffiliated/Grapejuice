import assert from 'node:assert/strict';
import {
  DEBRIEF_CREDIT_CENTS,
  DEBRIEF_GIFT_CARD_CENTS,
  DEBRIEF_LATE_CREDIT_CENTS,
  debriefRemindersOpen,
  debriefRewardAmountCents,
  debriefRewardOptions,
  debriefRewardWindow,
  isDebriefComplete,
} from './debriefReward';

// Reward windows (Eastern days).
assert.equal(debriefRewardWindow('2026-12-13'), 'dec');
assert.equal(debriefRewardWindow('2026-12-31'), 'dec');
assert.equal(debriefRewardWindow('2027-01-01'), 'jan');
assert.equal(debriefRewardWindow('2027-01-31'), 'jan');
assert.equal(debriefRewardWindow('2027-02-01'), 'late');

// Options: Dec credit only, Jan credit or gift card, Feb onward a single credit.
assert.deepEqual(debriefRewardOptions('2026-12-13'), ['credit']);
assert.deepEqual(debriefRewardOptions('2026-12-31'), ['credit']);
assert.deepEqual(debriefRewardOptions('2027-01-01'), ['credit', 'gift_card']);
assert.deepEqual(debriefRewardOptions('2027-01-31'), ['credit', 'gift_card']);
assert.deepEqual(debriefRewardOptions('2027-02-01'), ['credit']);

// Amounts: $80 credit in Dec and Jan, $20 gift card in Jan, $15 credit from Feb.
assert.equal(debriefRewardAmountCents('credit', '2026-12-20'), DEBRIEF_CREDIT_CENTS);
assert.equal(debriefRewardAmountCents('credit', '2027-01-20'), DEBRIEF_CREDIT_CENTS);
assert.equal(debriefRewardAmountCents('gift_card', '2027-01-20'), DEBRIEF_GIFT_CARD_CENTS);
assert.equal(debriefRewardAmountCents('credit', '2027-02-15'), DEBRIEF_LATE_CREDIT_CENTS);
assert.equal(DEBRIEF_LATE_CREDIT_CENTS, 1500);

// Reminder emails stop after Jan 31; the survey itself stays open.
assert.equal(debriefRemindersOpen('2027-01-31'), true);
assert.equal(debriefRemindersOpen('2027-02-01'), false);

// Completion: new-format docs carry status; legacy docs are checked against their old fields.
assert.equal(isDebriefComplete({ status: 'completed' }), true);
assert.equal(isDebriefComplete({ status: 'in_progress', answers: {} }), false);

const legacy = { wins: 'Latkes night\nNights: 1, 3', hardMoments: 'Bedtime', favoriteNight: 'Cozy', nextYearShift: 'yes' };
assert.equal(isDebriefComplete(legacy), true);
assert.equal(isDebriefComplete({ ...legacy, wins: 'Latkes night\nNights: none' }), true);
assert.equal(isDebriefComplete({ ...legacy, wins: '\nNights: 1, 3' }), false);
assert.equal(isDebriefComplete({ ...legacy, hardMoments: '  ' }), false);
assert.equal(isDebriefComplete({ ...legacy, favoriteNight: '' }), false);
assert.equal(isDebriefComplete({ ...legacy, nextYearShift: undefined }), false);
assert.equal(isDebriefComplete(undefined), false);

console.log('debriefReward tests passed');
