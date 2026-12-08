/**
 * Hanukkah debrief incentive. A completed debrief earns one reward per box family:
 *   - Dec 1–31: $80 platform credit.
 *   - Jan 1–31: the family picks the $80 platform credit or a $20 Amazon gift card.
 *   - Feb 1 onward: feedback is still welcome; the reward is a $15 platform credit, no choice.
 * Pilot participants get no monetary reward (their 3 free items are the reward).
 * Nothing is ever given for an incomplete debrief.
 */

export const DEBRIEF_CREDIT_CENTS = 8000;
export const DEBRIEF_GIFT_CARD_CENTS = 2000;
/** Late credit, from Feb 1 onward. */
export const DEBRIEF_LATE_CREDIT_CENTS = 1500;
/** Last Eastern day the $80 credit is the only offer. */
export const DEBRIEF_CREDIT_ONLY_THROUGH = '2026-12-31';
/** Last Eastern day the choice (credit or gift card) is offered, and the last day reminder emails go out. */
export const DEBRIEF_REWARD_THROUGH = '2027-01-31';

export type DebriefReward = 'credit' | 'gift_card';
export type DebriefRewardWindow = 'dec' | 'jan' | 'late';

export function etDay(now = new Date()): string {
  return now.toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
}

export function debriefRewardWindow(todayEt: string): DebriefRewardWindow {
  if (todayEt <= DEBRIEF_CREDIT_ONLY_THROUGH) return 'dec';
  if (todayEt <= DEBRIEF_REWARD_THROUGH) return 'jan';
  return 'late';
}

/** Rewards a box family can pick from today. Feb onward is a single credit with no choice. */
export function debriefRewardOptions(todayEt: string): DebriefReward[] {
  return debriefRewardWindow(todayEt) === 'jan' ? ['credit', 'gift_card'] : ['credit'];
}

export function debriefRewardAmountCents(reward: DebriefReward, todayEt: string): number {
  if (reward === 'gift_card') return DEBRIEF_GIFT_CARD_CENTS;
  return debriefRewardWindow(todayEt) === 'late' ? DEBRIEF_LATE_CREDIT_CENTS : DEBRIEF_CREDIT_CENTS;
}

/** Reminder emails stop after Jan 31; the survey itself stays open. */
export function debriefRemindersOpen(todayEt: string): boolean {
  return todayEt <= DEBRIEF_REWARD_THROUGH;
}

function filled(v: unknown): boolean {
  return typeof v === 'string' && v.trim().length > 0;
}

/**
 * Whether a reflection doc counts as a completed debrief. New debriefs carry `status: 'completed'`.
 * Older ones (the first survey, before the overhaul) are checked against their legacy fields.
 * `wins` carries a trailing "Nights: …" line appended by the old client.
 */
export function isDebriefComplete(data: Record<string, unknown> | undefined): boolean {
  if (!data) return false;
  if (data.status === 'completed') return true;
  const raw = typeof data.wins === 'string' ? data.wins : '';
  const cut = raw.lastIndexOf('\nNights:');
  const wins = cut >= 0 ? raw.slice(0, cut) : raw;
  return (
    filled(wins) &&
    filled(data.hardMoments) &&
    filled(data.favoriteNight) &&
    (data.nextYearShift === 'yes' || data.nextYearShift === 'maybe' || data.nextYearShift === 'no')
  );
}
