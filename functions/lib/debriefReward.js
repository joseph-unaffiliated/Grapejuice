"use strict";
/**
 * Hanukkah debrief incentive. A completed debrief earns one reward per box family:
 *   - Dec 1–31: $80 platform credit.
 *   - Jan 1–31: the family picks the $80 platform credit or a $20 Amazon gift card.
 *   - Feb 1 onward: feedback is still welcome; the reward is a $15 platform credit, no choice.
 * Pilot participants get no monetary reward (their 3 free items are the reward).
 * Nothing is ever given for an incomplete debrief.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEBRIEF_REWARD_THROUGH = exports.DEBRIEF_CREDIT_ONLY_THROUGH = exports.DEBRIEF_LATE_CREDIT_CENTS = exports.DEBRIEF_GIFT_CARD_CENTS = exports.DEBRIEF_CREDIT_CENTS = void 0;
exports.etDay = etDay;
exports.debriefRewardWindow = debriefRewardWindow;
exports.debriefRewardOptions = debriefRewardOptions;
exports.debriefRewardAmountCents = debriefRewardAmountCents;
exports.debriefRemindersOpen = debriefRemindersOpen;
exports.isDebriefComplete = isDebriefComplete;
exports.DEBRIEF_CREDIT_CENTS = 8000;
exports.DEBRIEF_GIFT_CARD_CENTS = 2000;
/** Late credit, from Feb 1 onward. */
exports.DEBRIEF_LATE_CREDIT_CENTS = 1500;
/** Last Eastern day the $80 credit is the only offer. */
exports.DEBRIEF_CREDIT_ONLY_THROUGH = '2026-12-31';
/** Last Eastern day the choice (credit or gift card) is offered, and the last day reminder emails go out. */
exports.DEBRIEF_REWARD_THROUGH = '2027-01-31';
function etDay(now = new Date()) {
    return now.toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
}
function debriefRewardWindow(todayEt) {
    if (todayEt <= exports.DEBRIEF_CREDIT_ONLY_THROUGH)
        return 'dec';
    if (todayEt <= exports.DEBRIEF_REWARD_THROUGH)
        return 'jan';
    return 'late';
}
/** Rewards a box family can pick from today. Feb onward is a single credit with no choice. */
function debriefRewardOptions(todayEt) {
    return debriefRewardWindow(todayEt) === 'jan' ? ['credit', 'gift_card'] : ['credit'];
}
function debriefRewardAmountCents(reward, todayEt) {
    if (reward === 'gift_card')
        return exports.DEBRIEF_GIFT_CARD_CENTS;
    return debriefRewardWindow(todayEt) === 'late' ? exports.DEBRIEF_LATE_CREDIT_CENTS : exports.DEBRIEF_CREDIT_CENTS;
}
/** Reminder emails stop after Jan 31; the survey itself stays open. */
function debriefRemindersOpen(todayEt) {
    return todayEt <= exports.DEBRIEF_REWARD_THROUGH;
}
function filled(v) {
    return typeof v === 'string' && v.trim().length > 0;
}
/**
 * Whether a reflection doc counts as a completed debrief. New debriefs carry `status: 'completed'`.
 * Older ones (the first survey, before the overhaul) are checked against their legacy fields.
 * `wins` carries a trailing "Nights: …" line appended by the old client.
 */
function isDebriefComplete(data) {
    if (!data)
        return false;
    if (data.status === 'completed')
        return true;
    const raw = typeof data.wins === 'string' ? data.wins : '';
    const cut = raw.lastIndexOf('\nNights:');
    const wins = cut >= 0 ? raw.slice(0, cut) : raw;
    return (filled(wins) &&
        filled(data.hardMoments) &&
        filled(data.favoriteNight) &&
        (data.nextYearShift === 'yes' || data.nextYearShift === 'maybe' || data.nextYearShift === 'no'));
}
//# sourceMappingURL=debriefReward.js.map