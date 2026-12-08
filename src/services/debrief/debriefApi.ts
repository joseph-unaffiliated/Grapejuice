import { httpsCallable } from 'firebase/functions';
import { functions } from '../../lib/firebase';
import type { DebriefAnswers, DebriefReward } from '../../screens/debrief/debriefAnswers';

/** Callables in functions/src/debriefSession.ts. Each accepts either `token` (email link) or a signed-in session. */

export type DebriefBoxItem = { itemId: string; title: string; imageUrl: string | null; pilot: boolean };

export type DebriefSession = {
  audience: 'box' | 'pilot';
  firstName: string;
  email: string;
  hasKids: boolean;
  referralCode?: string;
  status: 'new' | 'in_progress' | 'completed';
  currentStep: number;
  answers: DebriefAnswers | null;
  boxItems: DebriefBoxItem[];
  rewardWindow: 'dec' | 'jan' | 'late';
  rewardOptions: DebriefReward[];
  rewardCreditCents: number;
  rewardGiftCardCents: number;
  pilotDueLabel: string | null;
  completedReward: { reward: DebriefReward | null; awardedCents: number } | null;
};

export type DebriefSubmitResult = {
  ok: boolean;
  alreadyCompleted: boolean;
  reward: DebriefReward | null;
  awardedCents: number;
  referralCode?: string;
};

function callable<Req, Res>(name: string) {
  if (!functions) throw new Error('Firebase Functions is not configured.');
  return httpsCallable<Req, Res>(functions, name);
}

export async function fetchDebriefSession(token: string | null): Promise<DebriefSession> {
  const { data } = await callable<{ token?: string }, DebriefSession>('getDebriefSession')(token ? { token } : {});
  return data;
}

export async function saveDebriefProgress(
  token: string | null,
  answers: DebriefAnswers,
  step: number
): Promise<{ ok: boolean; locked: boolean }> {
  const { data } = await callable<{ token?: string; answers: DebriefAnswers; step: number }, { ok: boolean; locked: boolean }>(
    'saveDebriefProgress'
  )({ ...(token ? { token } : {}), answers, step });
  return data;
}

export async function submitDebrief(args: {
  token: string | null;
  answers: DebriefAnswers;
  reward?: DebriefReward;
  giftCardEmail?: string;
}): Promise<DebriefSubmitResult> {
  const { data } = await callable<
    { token?: string; answers: DebriefAnswers; reward?: DebriefReward; giftCardEmail?: string },
    DebriefSubmitResult
  >('submitDebrief')({
    ...(args.token ? { token: args.token } : {}),
    answers: args.answers,
    ...(args.reward ? { reward: args.reward } : {}),
    ...(args.giftCardEmail ? { giftCardEmail: args.giftCardEmail } : {}),
  });
  return data;
}
