/**
 * Family referral codes (`?ref=CODE`) shared on the post-Hanukkah debrief Thank You screen.
 * Each new account that signs up through a family's link earns the referrer $10 in platform credit
 * (`households/{referrerHouseholdId}.creditBalanceCents += 1000`), capped at 5 families ($50 max).
 */
import { randomBytes } from 'node:crypto';
import { FieldValue, getFirestore, type Firestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from './sentry';
import * as logger from './logger';

export const FAMILY_REFERRAL_CREDIT_CENTS = 1000;
export const FAMILY_REFERRAL_MAX_REDEMPTIONS = 5;

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function randomSuffix(length = 4): string {
  const bytes = randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
}

export function normalizeReferralCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (cleaned.length < 4 || cleaned.length > 24) return null;
  return cleaned;
}

export function buildCandidateCode(firstName: string | undefined | null): string {
  const prefix = (firstName ?? '')
    .replace(/[^A-Za-z]/g, '')
    .toUpperCase()
    .slice(0, 6) || 'FAMILY';
  return `${prefix}-${randomSuffix(4)}`;
}

/**
 * Returns the household's stable referral code, minting one if it doesn't exist yet.
 * Stored on `households/{householdId}.referralCode` and indexed at `familyReferrals/{code}`.
 */
export async function ensureFamilyReferralCode(
  db: Firestore,
  uid: string,
  householdId: string,
  firstName: string
): Promise<string> {
  const hhRef = db.doc(`households/${householdId}`);
  const hhSnap = await hhRef.get();
  const existing = normalizeReferralCode(hhSnap.data()?.referralCode);
  if (existing) {
    const codeDoc = await db.doc(`familyReferrals/${existing}`).get();
    if (codeDoc.exists) return existing;
  }

  const now = new Date().toISOString();
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const code = buildCandidateCode(firstName);
    const codeRef = db.doc(`familyReferrals/${code}`);
    try {
      await db.runTransaction(async (tx) => {
        const [freshHh, freshCode] = await Promise.all([tx.get(hhRef), tx.get(codeRef)]);
        const raced = normalizeReferralCode(freshHh.data()?.referralCode);
        if (raced) throw Object.assign(new Error('ALREADY_HAS_CODE'), { code: raced });
        if (freshCode.exists) throw new Error('COLLISION');
        tx.set(codeRef, {
          code,
          referrerUid: uid,
          referrerHouseholdId: householdId,
          redemptionCount: 0,
          createdAt: now,
        });
        tx.set(hhRef, { referralCode: code }, { merge: true });
      });
      return code;
    } catch (err) {
      const raced = (err as { code?: string }).code;
      if (raced && (err as Error).message === 'ALREADY_HAS_CODE') return raced;
      if ((err as Error).message === 'COLLISION') continue;
      throw err;
    }
  }
  throw new HttpsError('internal', 'Could not generate a referral code.');
}

export type ClaimReferralResult = {
  ok: boolean;
  reason: 'credited' | 'invalid_code' | 'self_referral' | 'already_claimed' | 'cap_reached';
  creditedCents: number;
};

/**
 * Pure transaction helper so unit tests can verify the referral rules against a mock Firestore.
 */
export async function redeemFamilyReferral(
  db: Firestore,
  args: { code: string; newUserUid: string; newUserHouseholdId?: string | null }
): Promise<ClaimReferralResult> {
  const normalized = normalizeReferralCode(args.code);
  if (!normalized) return { ok: false, reason: 'invalid_code', creditedCents: 0 };

  const codeRef = db.doc(`familyReferrals/${normalized}`);
  const redemptionRef = db.doc(`familyReferralRedemptions/${args.newUserUid}`);
  const awardRef = db.doc(`creditAwards/referral_${args.newUserUid}`);
  const now = new Date().toISOString();

  return db.runTransaction(async (tx) => {
    const [codeSnap, redemptionSnap] = await Promise.all([tx.get(codeRef), tx.get(redemptionRef)]);
    if (!codeSnap.exists) return { ok: false, reason: 'invalid_code', creditedCents: 0 };
    if (redemptionSnap.exists) return { ok: false, reason: 'already_claimed', creditedCents: 0 };

    const codeData = codeSnap.data() ?? {};
    const referrerUid = typeof codeData.referrerUid === 'string' ? codeData.referrerUid : '';
    const referrerHouseholdId = typeof codeData.referrerHouseholdId === 'string' ? codeData.referrerHouseholdId : '';
    if (!referrerUid || !referrerHouseholdId) {
      return { ok: false, reason: 'invalid_code', creditedCents: 0 };
    }
    if (referrerUid === args.newUserUid || (args.newUserHouseholdId && args.newUserHouseholdId === referrerHouseholdId)) {
      return { ok: false, reason: 'self_referral', creditedCents: 0 };
    }

    const count = typeof codeData.redemptionCount === 'number' ? codeData.redemptionCount : 0;
    if (count >= FAMILY_REFERRAL_MAX_REDEMPTIONS) {
      return { ok: false, reason: 'cap_reached', creditedCents: 0 };
    }

    const referrerHhRef = db.doc(`households/${referrerHouseholdId}`);
    const referrerHhSnap = await tx.get(referrerHhRef);
    if (!referrerHhSnap.exists) return { ok: false, reason: 'invalid_code', creditedCents: 0 };

    tx.set(redemptionRef, {
      code: normalized,
      referrerUid,
      referrerHouseholdId,
      referredUid: args.newUserUid,
      creditedCents: FAMILY_REFERRAL_CREDIT_CENTS,
      createdAt: now,
    });
    tx.set(awardRef, {
      uid: referrerUid,
      householdId: referrerHouseholdId,
      kind: 'family_referral',
      referredUid: args.newUserUid,
      code: normalized,
      amountCents: FAMILY_REFERRAL_CREDIT_CENTS,
      createdAt: now,
    });
    tx.update(codeRef, {
      redemptionCount: count + 1,
      lastRedeemedAt: now,
    });
    tx.update(referrerHhRef, {
      creditBalanceCents: FieldValue.increment(FAMILY_REFERRAL_CREDIT_CENTS),
    });

    return { ok: true, reason: 'credited', creditedCents: FAMILY_REFERRAL_CREDIT_CENTS };
  });
}

export const claimFamilyReferral = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in to claim a referral.');
  const code = normalizeReferralCode(request.data?.code);
  if (!code) return { ok: false, reason: 'invalid_code', creditedCents: 0 } satisfies ClaimReferralResult;

  const db = getFirestore();
  const userSnap = await db.doc(`users/${uid}`).get();
  const householdId = typeof userSnap.data()?.householdId === 'string' ? userSnap.data()!.householdId : null;

  const result = await redeemFamilyReferral(db, {
    code,
    newUserUid: uid,
    newUserHouseholdId: householdId,
  });
  logger.info('family referral claim', { uid, code, reason: result.reason, creditedCents: result.creditedCents });
  return result;
});
