import assert from 'node:assert/strict';
import type { Firestore } from 'firebase-admin/firestore';
import {
  buildCandidateCode,
  FAMILY_REFERRAL_CREDIT_CENTS,
  FAMILY_REFERRAL_MAX_REDEMPTIONS,
  normalizeReferralCode,
  redeemFamilyReferral,
} from './familyReferrals';

// Minimal in-memory Firestore mock for transaction unit tests.
function makeMockDb(initial: Record<string, Record<string, unknown>>): {
  db: Firestore;
  store: Map<string, Record<string, unknown>>;
} {
  const store = new Map<string, Record<string, unknown>>(
    Object.entries(initial).map(([k, v]) => [k, { ...v }])
  );
  const doc = (path: string) => ({
    path,
    get: async () => {
      const data = store.get(path);
      return { exists: data !== undefined, data: () => (data ? { ...data } : undefined) };
    },
  });
  const db = {
    doc,
    runTransaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
      const tx = {
        get: async (ref: { path: string }) => doc(ref.path).get(),
        set: (ref: { path: string }, data: Record<string, unknown>, opts?: { merge?: boolean }) => {
          const prev = opts?.merge ? store.get(ref.path) ?? {} : {};
          store.set(ref.path, { ...prev, ...data });
        },
        update: (ref: { path: string }, data: Record<string, unknown>) => {
          const prev = store.get(ref.path) ?? {};
          const next: Record<string, unknown> = { ...prev };
          for (const [k, v] of Object.entries(data)) {
            if (v && typeof v === 'object' && 'operand' in (v as Record<string, unknown>)) {
              const inc = Number((v as { operand: number }).operand);
              next[k] = Number(prev[k] ?? 0) + inc;
            } else {
              next[k] = v;
            }
          }
          store.set(ref.path, next);
        },
      };
      return fn(tx);
    },
  } as unknown as Firestore;
  return { db, store };
}

async function run() {
  // Normalization and candidate code format.
  assert.equal(normalizeReferralCode('  sam-4k9p '), 'SAM-4K9P');
  assert.equal(normalizeReferralCode('ab'), null);
  assert.match(buildCandidateCode('Sam'), /^SAM-[2-9A-HJ-NP-Z]{4}$/);
  assert.match(buildCandidateCode(''), /^FAMILY-[2-9A-HJ-NP-Z]{4}$/);

  const { db, store } = makeMockDb({
    'familyReferrals/SAM-4K9P': {
      code: 'SAM-4K9P',
      referrerUid: 'u-referrer',
      referrerHouseholdId: 'hh-referrer',
      redemptionCount: 0,
    },
    'households/hh-referrer': {
      creditBalanceCents: 8000,
    },
  });

  // Invalid code is rejected.
  const bad = await redeemFamilyReferral(db, { code: 'NOPE-1234', newUserUid: 'u-1' });
  assert.equal(bad.ok, false);
  assert.equal(bad.reason, 'invalid_code');

  // Self-referral (by uid or householdId) is rejected.
  const selfUid = await redeemFamilyReferral(db, { code: 'SAM-4K9P', newUserUid: 'u-referrer' });
  assert.equal(selfUid.reason, 'self_referral');
  const selfHh = await redeemFamilyReferral(db, {
    code: 'SAM-4K9P',
    newUserUid: 'u-partner',
    newUserHouseholdId: 'hh-referrer',
  });
  assert.equal(selfHh.reason, 'self_referral');

  // First 5 unique families each award $10 credit.
  for (let i = 1; i <= FAMILY_REFERRAL_MAX_REDEMPTIONS; i += 1) {
    const res = await redeemFamilyReferral(db, { code: 'SAM-4K9P', newUserUid: `u-friend-${i}`, newUserHouseholdId: `hh-${i}` });
    assert.equal(res.ok, true);
    assert.equal(res.reason, 'credited');
    assert.equal(res.creditedCents, FAMILY_REFERRAL_CREDIT_CENTS);
  }
  assert.equal(store.get('households/hh-referrer')?.creditBalanceCents, 8000 + 5 * FAMILY_REFERRAL_CREDIT_CENTS);
  assert.equal(store.get('familyReferrals/SAM-4K9P')?.redemptionCount, 5);

  // Repeat claim by same user is idempotent (already_claimed).
  const dup = await redeemFamilyReferral(db, { code: 'SAM-4K9P', newUserUid: 'u-friend-1', newUserHouseholdId: 'hh-1' });
  assert.equal(dup.ok, false);
  assert.equal(dup.reason, 'already_claimed');

  // 6th family hits the 5-family cap.
  const sixth = await redeemFamilyReferral(db, { code: 'SAM-4K9P', newUserUid: 'u-friend-6', newUserHouseholdId: 'hh-6' });
  assert.equal(sixth.ok, false);
  assert.equal(sixth.reason, 'cap_reached');
  assert.equal(store.get('households/hh-referrer')?.creditBalanceCents, 8000 + 5 * FAMILY_REFERRAL_CREDIT_CENTS);

  console.log('familyReferrals tests passed');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
