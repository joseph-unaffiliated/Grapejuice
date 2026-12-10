/**
 * Post-Hanukkah debrief (one survey for Hanukkah box families and pilot participants).
 *
 * - debriefTokens/{token}: { uid, createdAt }. Minted per user, cached on users/{uid}.debriefToken, and
 *   put in the email link as /debrief/{token}. Links never expire; a token only ever resolves to its uid.
 * - users/{uid}/reflection/hanukkah-2026: the answers. `status` is `in_progress` while the family is
 *   answering and `completed` once submitted. Clients can't write here; every write goes through the
 *   callables below.
 * - Rewards are granted server-side in grantDebriefReward, once per family (creditAwards marker).
 */
import { randomBytes } from 'node:crypto';
import { FieldValue, getFirestore, type Firestore } from 'firebase-admin/firestore';
import * as logger from './logger';
import { onCall, HttpsError } from './sentry';
import { appOrigin, isAdminToken } from './guestSessions';
import { ensureFamilyReferralCode } from './familyReferrals';
import { enforceRateLimits } from './loginLinks';
import {
  debriefRewardAmountCents,
  debriefRewardOptions,
  debriefRewardWindow,
  etDay,
  isDebriefComplete,
  type DebriefReward,
  type DebriefRewardWindow,
} from './debriefReward';
import {
  interestKeysForYes,
  missingRequiredDebriefKeys,
  nightsDelta,
  sanitizeDebriefAnswers,
  type DebriefAnswers,
} from './debriefAnswers';

/** Debrief holiday id (matches HOLIDAY_ID in catalogInventory.ts). */
export const DEBRIEF_HOLIDAY_ID = 'hanukkah-2026';
/** Catalog folder for the box items (matches CATALOG_HOLIDAY in catalogInventory.ts). */
const CATALOG_FOLDER = 'hanukkah';
/** Box statuses that mean the family actually has (or had) a charged box. */
const LIVE_BOX_STATUSES = new Set(['committed', 'confirmed', 'shipped', 'delivered']);
const PILOT_DUE_LABEL = 'Jan 15';

export type DebriefAudience = 'box' | 'pilot';

export type DebriefBoxItem = { itemId: string; title: string; imageUrl: string | null; pilot: boolean };

type Person = {
  uid: string;
  householdId: string;
  audience: DebriefAudience;
  firstName: string;
  email: string;
  order: Record<string, unknown> | null;
};

/** Mints (or reuses) the user's debrief token. The link is /debrief/{token}. */
export async function ensureDebriefToken(db: Firestore, uid: string): Promise<string> {
  const userRef = db.doc(`users/${uid}`);
  const existing = (await userRef.get()).data()?.debriefToken;
  if (typeof existing === 'string' && existing.length >= 16) return existing;
  const token = randomBytes(24).toString('base64url');
  await db.doc(`debriefTokens/${token}`).set({ uid, createdAt: new Date().toISOString() });
  await userRef.set({ debriefToken: token }, { merge: true });
  return token;
}

export function debriefLinkFor(token: string): string {
  return `${appOrigin()}/debrief/${token}`;
}

/** The family's charged Hanukkah box order, if any. Shop, gift, and comp orders never qualify. */
export async function findBoxOrder(db: Firestore, householdId: string): Promise<Record<string, unknown> | null> {
  const snap = await db.collection(`households/${householdId}/orders`).get();
  const match = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }) as Record<string, unknown> & { id: string })
    .find((o) => {
      const isBox =
        o.orderType === 'hanukkah_box' || (!o.orderType && o.holidayId === DEBRIEF_HOLIDAY_ID);
      return isBox && LIVE_BOX_STATUSES.has(String(o.status)) && o.playthrough !== true;
    });
  return match ?? null;
}

/** Who the survey is for. Pilot participants take the pilot path (no monetary reward); other box families get the box path. */
export async function audienceFor(
  db: Firestore,
  householdId: string
): Promise<{ audience: DebriefAudience | null; order: Record<string, unknown> | null }> {
  const order = await findBoxOrder(db, householdId);
  const enrollment = (await db.doc(`pilotEnrollments/${householdId}`).get()).data();
  if (enrollment?.status === 'enrolled') return { audience: 'pilot', order };
  if (order) return { audience: 'box', order };
  return { audience: null, order: null };
}

function firstNameOf(displayName: unknown, email: unknown): string {
  if (typeof displayName === 'string' && displayName.trim()) return displayName.trim().split(/\s+/)[0];
  if (typeof email === 'string' && email.includes('@')) return email.split('@')[0];
  return '';
}

/** Resolves the person from a token (email link) or the signed-in session. */
async function resolvePerson(db: Firestore, token: string | null, authUid: string | null): Promise<Person> {
  let uid: string | null = null;
  if (token) {
    const t = await db.doc(`debriefTokens/${token}`).get();
    if (!t.exists) {
      throw new HttpsError('not-found', 'This link is not valid. Open the most recent email from us, or sign in.');
    }
    uid = String(t.data()?.uid ?? '') || null;
  } else {
    uid = authUid;
  }
  if (!uid) throw new HttpsError('unauthenticated', 'Open the link from your email, or sign in to continue.');

  const user = (await db.doc(`users/${uid}`).get()).data() ?? {};
  const email = typeof user.email === 'string' ? user.email : '';
  const isTester = email.trim().toLowerCase() === 'joseph@unaffiliated.co';
  const householdId = (typeof user.householdId === 'string' && user.householdId) || (isTester ? uid : '');
  if (!householdId) throw new HttpsError('failed-precondition', 'No Hanukkah box is linked to this account yet.');
  const { audience: resolvedAudience, order: resolvedOrder } = await audienceFor(db, householdId);
  const audience = resolvedAudience ?? (isTester ? 'box' : null);
  if (!audience) {
    throw new HttpsError('failed-precondition', 'This survey is for Hanukkah box families and pilot participants.');
  }
  let order = resolvedOrder;
  if (isTester && !order) {
    const sampleSnap = await db.collection(`catalog/${CATALOG_FOLDER}/items`).limit(5).get();
    order = {
      lineItems: sampleSnap.docs.map((d) => ({
        itemId: d.id,
        quantity: 1,
        label: typeof d.data()?.name === 'string' ? d.data().name : d.id,
      })),
    };
  }
  return {
    uid,
    householdId,
    audience,
    firstName: firstNameOf(user.displayName, user.email),
    email,
    order,
  };
}

function orderItemIds(order: Record<string, unknown> | null): string[] {
  return boxLines(order).map((l) => l.itemId);
}

function boxLines(order: Record<string, unknown> | null): { itemId: string; label: string; pilot: boolean }[] {
  const lines = Array.isArray(order?.lineItems) ? (order!.lineItems as Record<string, unknown>[]) : [];
  const seen = new Map<string, { itemId: string; label: string; pilot: boolean }>();
  for (const line of lines) {
    const itemId = typeof line.itemId === 'string' ? line.itemId : '';
    const qty = typeof line.quantity === 'number' ? line.quantity : 0;
    if (!itemId || qty <= 0) continue;
    const prev = seen.get(itemId);
    const pilot = line.program === 'pilot' || prev?.pilot === true;
    seen.set(itemId, { itemId, label: typeof line.label === 'string' ? line.label : itemId, pilot });
  }
  return [...seen.values()];
}

/** Box items with catalog titles and photos for the Q5 item check. */
export async function loadBoxItems(db: Firestore, order: Record<string, unknown> | null): Promise<DebriefBoxItem[]> {
  const lines = boxLines(order);
  return Promise.all(
    lines.map(async (line) => {
      const cat = (await db.doc(`catalog/${CATALOG_FOLDER}/items/${line.itemId}`).get()).data() ?? {};
      const urls = Array.isArray(cat.imageUrls) ? cat.imageUrls.filter((u): u is string => typeof u === 'string') : [];
      const title = typeof cat.name === 'string' && cat.name.trim() ? cat.name.trim() : line.label;
      const imageUrl = typeof cat.imageUrl === 'string' ? cat.imageUrl : urls[0] ?? null;
      return { itemId: line.itemId, title, imageUrl, pilot: line.pilot };
    })
  );
}

function reflectionRef(db: Firestore, uid: string) {
  return db.doc(`users/${uid}/reflection/${DEBRIEF_HOLIDAY_ID}`);
}

/**
 * Reward for a completed debrief. Idempotent per family: the creditAwards marker decides, so a retry
 * after a partial failure never pays twice. Returns the marker's amount when the reward already exists.
 */
export async function grantDebriefReward(
  db: Firestore,
  args: { uid: string; householdId: string; reward: DebriefReward; todayEt: string; email: string }
): Promise<{ awardedCents: number; reward: DebriefReward }> {
  const { uid, householdId, reward, todayEt, email } = args;
  const amountCents = debriefRewardAmountCents(reward, todayEt);
  const markerRef = db.doc(`creditAwards/debrief_${DEBRIEF_HOLIDAY_ID}_${householdId}`);
  const hhRef = db.doc(`households/${householdId}`);
  const giftRef = db.doc(`giftCardRequests/debrief_${DEBRIEF_HOLIDAY_ID}_${householdId}`);
  const now = new Date().toISOString();
  const result = await db.runTransaction(async (tx) => {
    const [marker, hh] = await Promise.all([tx.get(markerRef), tx.get(hhRef)]);
    if (marker.exists) {
      return {
        awardedCents: Number(marker.data()?.amountCents ?? 0),
        reward: (marker.data()?.reward as DebriefReward | undefined) ?? 'credit',
        isNew: false,
      };
    }
    const members = (hh.data()?.memberIds as unknown[]) ?? [];
    if (!hh.exists || !members.includes(uid)) throw new HttpsError('permission-denied', 'Not a household member.');
    tx.set(markerRef, { uid, householdId, reward, amountCents, createdAt: now });
    if (reward === 'credit') {
      tx.update(hhRef, { platformCreditCents: FieldValue.increment(amountCents), updatedAt: now });
    } else {
      tx.set(giftRef, {
        uid,
        householdId,
        email,
        vendor: 'amazon',
        amountCents,
        holidayId: DEBRIEF_HOLIDAY_ID,
        status: 'pending',
        debriefVerifiedAt: now,
        createdAt: now,
      });
    }
    return { awardedCents: amountCents, reward, isNew: true };
  });
  if (result.isNew && result.reward === 'gift_card') {
    await db.collection('programAlerts').add({ at: now, kind: 'debrief_gift_card', uid, email, open: true });
  }
  return { awardedCents: result.awardedCents, reward: result.reward };
}

type SessionPayload = {
  audience: DebriefAudience;
  firstName: string;
  email: string;
  hasKids: boolean;
  referralCode: string;
  status: 'new' | 'in_progress' | 'completed';
  currentStep: number;
  answers: DebriefAnswers | null;
  boxItems: DebriefBoxItem[];
  rewardWindow: DebriefRewardWindow;
  rewardOptions: DebriefReward[];
  rewardCreditCents: number;
  rewardGiftCardCents: number;
  pilotDueLabel: string | null;
  completedReward: { reward: DebriefReward | null; awardedCents: number } | null;
};

function shapeSession(
  person: Person,
  items: DebriefBoxItem[],
  refl: Record<string, unknown> | undefined,
  hasKids: boolean,
  referralCode: string
): SessionPayload {
  const today = etDay();
  const window = debriefRewardWindow(today);
  const completed = isDebriefComplete(refl);
  const answers = refl && refl.answers && typeof refl.answers === 'object'
    ? sanitizeDebriefAnswers(refl.answers, items.map((i) => i.itemId))
    : null;
  return {
    audience: person.audience,
    firstName: person.firstName,
    email: person.email,
    hasKids,
    referralCode,
    status: completed ? 'completed' : refl ? 'in_progress' : 'new',
    currentStep: typeof refl?.currentStep === 'number' ? refl.currentStep : 0,
    answers,
    boxItems: items,
    rewardWindow: window,
    rewardOptions: person.audience === 'pilot' ? [] : debriefRewardOptions(today),
    rewardCreditCents: debriefRewardAmountCents('credit', today),
    rewardGiftCardCents: debriefRewardAmountCents('gift_card', today),
    pilotDueLabel: person.audience === 'pilot' ? PILOT_DUE_LABEL : null,
    completedReward: completed
      ? {
          reward: (refl?.reward as DebriefReward | null | undefined) ?? null,
          awardedCents: typeof refl?.awardedCents === 'number' ? refl.awardedCents : 0,
        }
      : null,
  };
}

const tokenArg = (v: unknown): string | null => (typeof v === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(v) ? v : null);

export const getDebriefSession = onCall(async (request) => {
  const db = getFirestore();
  if (!request.auth?.uid) await enforceRateLimits(db, null, request.rawRequest, 'debrief:');
  const token = tokenArg(request.data?.token);
  const person = await resolvePerson(db, token, request.auth?.uid ?? null);
  const [items, reflSnap, kidsSnap, referralCode] = await Promise.all([
    loadBoxItems(db, person.order),
    reflectionRef(db, person.uid).get(),
    db.collection(`users/${person.uid}/children`).limit(1).get(),
    ensureFamilyReferralCode(db, person.uid, person.householdId, person.firstName),
  ]);
  return shapeSession(person, items, reflSnap.data(), !kidsSnap.empty, referralCode);
});

export const saveDebriefProgress = onCall(async (request) => {
  const db = getFirestore();
  if (!request.auth?.uid) await enforceRateLimits(db, null, request.rawRequest, 'debrief:');
  const person = await resolvePerson(db, tokenArg(request.data?.token), request.auth?.uid ?? null);
  const ref = reflectionRef(db, person.uid);
  const existing = (await ref.get()).data();
  if (isDebriefComplete(existing)) return { ok: true, locked: true };

  const answers = sanitizeDebriefAnswers(request.data?.answers, orderItemIds(person.order));
  const step = typeof request.data?.step === 'number' ? Math.max(0, Math.min(20, Math.round(request.data.step))) : 0;
  await ref.set(
    {
      holidayId: DEBRIEF_HOLIDAY_ID,
      audience: person.audience,
      status: 'in_progress',
      currentStep: step,
      answers,
      updatedAt: new Date().toISOString(),
    },
    { merge: true }
  );
  return { ok: true, locked: false };
});

export const submitDebrief = onCall(async (request) => {
  const db = getFirestore();
  if (!request.auth?.uid) await enforceRateLimits(db, null, request.rawRequest, 'debrief:');
  const person = await resolvePerson(db, tokenArg(request.data?.token), request.auth?.uid ?? null);
  const ref = reflectionRef(db, person.uid);
  const existing = (await ref.get()).data();
  if (isDebriefComplete(existing)) {
    return {
      ok: true,
      alreadyCompleted: true,
      reward: (existing?.reward as DebriefReward | null | undefined) ?? null,
      awardedCents: typeof existing?.awardedCents === 'number' ? existing.awardedCents : 0,
    };
  }

  const answers = sanitizeDebriefAnswers(request.data?.answers, orderItemIds(person.order));
  const missing = missingRequiredDebriefKeys(answers);
  if (missing.length) {
    throw new HttpsError('failed-precondition', `Please finish: ${missing.join(', ')}`);
  }

  const today = etDay();
  const now = new Date().toISOString();
  let reward: DebriefReward | null = null;
  let awardedCents = 0;

  if (person.audience === 'box') {
    const requested: DebriefReward = request.data?.reward === 'gift_card' ? 'gift_card' : 'credit';
    const options = debriefRewardOptions(today);
    if (!options.includes(requested)) {
      throw new HttpsError('failed-precondition', 'That thank-you is not available today.');
    }
    const giftEmail = typeof request.data?.giftCardEmail === 'string' ? request.data.giftCardEmail.trim() : '';
    const emailForGift = requested === 'gift_card' && giftEmail.includes('@') ? giftEmail : person.email;
    // Reward first: its marker makes a retry safe. The debrief is only marked complete after it lands.
    const granted = await grantDebriefReward(db, {
      uid: person.uid,
      householdId: person.householdId,
      reward: requested,
      todayEt: today,
      email: emailForGift,
    });
    reward = granted.reward;
    awardedCents = granted.awardedCents;
  }

  const delta = nightsDelta(answers);
  const yesKeys = interestKeysForYes(answers);
  await ref.set(
    {
      holidayId: DEBRIEF_HOLIDAY_ID,
      audience: person.audience,
      status: 'completed',
      completedAt: now,
      updatedAt: now,
      currentStep: 14,
      answers,
      nightsDelta: delta,
      reward,
      awardedCents,
      // Legacy mirror fields, so the older reminder and reward checks keep working.
      wins: `${answers.hit}\nNights: ${answers.nightsThisYear ?? 0}`,
      hardMoments: answers.miss,
      favoriteNight: answers.oneWord,
      nextYearShift: answers.futureHolidays.hanukkah ?? 'maybe',
    },
    { merge: true }
  );

  await db.doc(`users/${person.uid}`).set(
    {
      debriefReminderEligible: false,
      debriefCompletedAt: now,
      ...(yesKeys.length ? { storefrontInterests: FieldValue.arrayUnion(...yesKeys) } : {}),
      updatedAt: now,
    },
    { merge: true }
  );

  if (person.audience === 'pilot') {
    await db.doc(`pilotEnrollments/${person.householdId}`).set(
      { debriefCompletedAt: now, updatedAt: now },
      { merge: true }
    );
  }

  const referralCode = await ensureFamilyReferralCode(db, person.uid, person.householdId, person.firstName);
  logger.info('debrief submitted', { audience: person.audience, reward, awardedCents, nightsDelta: delta });
  return { ok: true, alreadyCompleted: false, reward, awardedCents, referralCode };
});

function assertAdmin(auth: { uid?: string; token?: Record<string, unknown> } | undefined): string {
  if (!auth?.uid) throw new HttpsError('unauthenticated', 'Must be signed in.');
  if (!isAdminToken(auth.token as { admin?: boolean; email?: string; email_verified?: boolean })) {
    throw new HttpsError('permission-denied', 'Admin only.');
  }
  return typeof auth.token?.email === 'string' ? auth.token.email : auth.uid;
}

export type DebriefGiftCardRow = {
  id: string;
  uid: string;
  householdId: string;
  email: string;
  amountCents: number;
  status: 'pending' | 'sent';
  createdAt: string;
  sentAt: string | null;
  sentBy: string | null;
};

/** Admin: list all January debrief Amazon gift card requests (pending first, then newest). */
export const listDebriefGiftCards = onCall(async (request) => {
  assertAdmin(request.auth);
  const db = getFirestore();
  const snap = await db.collection('giftCardRequests').get();
  const rows: DebriefGiftCardRow[] = snap.docs.map((d) => {
    const data = d.data() ?? {};
    return {
      id: d.id,
      uid: typeof data.uid === 'string' ? data.uid : '',
      householdId: typeof data.householdId === 'string' ? data.householdId : '',
      email: typeof data.email === 'string' ? data.email : '',
      amountCents: typeof data.amountCents === 'number' ? data.amountCents : 2000,
      status: data.status === 'sent' ? 'sent' : 'pending',
      createdAt: typeof data.createdAt === 'string' ? data.createdAt : '',
      sentAt: typeof data.sentAt === 'string' ? data.sentAt : null,
      sentBy: typeof data.sentBy === 'string' ? data.sentBy : null,
    };
  });
  rows.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
    return b.createdAt.localeCompare(a.createdAt);
  });
  return { rows };
});

/** Admin: mark a debrief Amazon gift card request as sent and close its open programAlert. */
export const markDebriefGiftCardSent = onCall(async (request) => {
  const actor = assertAdmin(request.auth);
  const id = typeof request.data?.id === 'string' ? request.data.id.trim() : '';
  if (!id) throw new HttpsError('invalid-argument', 'Missing gift card request id.');
  const db = getFirestore();
  const ref = db.doc(`giftCardRequests/${id}`);
  const snap = await ref.get();
  if (!snap.exists) throw new HttpsError('not-found', 'Gift card request not found.');
  const now = new Date().toISOString();
  await ref.set({ status: 'sent', sentAt: now, sentBy: actor }, { merge: true });

  const uid = typeof snap.data()?.uid === 'string' ? snap.data()!.uid : '';
  if (uid) {
    const alerts = await db
      .collection('programAlerts')
      .where('kind', '==', 'debrief_gift_card')
      .where('uid', '==', uid)
      .where('open', '==', true)
      .get();
    await Promise.all(alerts.docs.map((a) => a.ref.set({ open: false, resolvedAt: now, resolvedBy: actor }, { merge: true })));
  }
  return { ok: true, id, sentAt: now, sentBy: actor };
});