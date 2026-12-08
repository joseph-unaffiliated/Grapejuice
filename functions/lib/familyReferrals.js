"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.claimFamilyReferral = exports.FAMILY_REFERRAL_MAX_REDEMPTIONS = exports.FAMILY_REFERRAL_CREDIT_CENTS = void 0;
exports.normalizeReferralCode = normalizeReferralCode;
exports.buildCandidateCode = buildCandidateCode;
exports.ensureFamilyReferralCode = ensureFamilyReferralCode;
exports.redeemFamilyReferral = redeemFamilyReferral;
/**
 * Family referral codes (`?ref=CODE`) shared on the post-Hanukkah debrief Thank You screen.
 * Each new account that signs up through a family's link earns the referrer $10 in platform credit
 * (`households/{referrerHouseholdId}.creditBalanceCents += 1000`), capped at 5 families ($50 max).
 */
const node_crypto_1 = require("node:crypto");
const firestore_1 = require("firebase-admin/firestore");
const sentry_1 = require("./sentry");
const logger = require("./logger");
exports.FAMILY_REFERRAL_CREDIT_CENTS = 1000;
exports.FAMILY_REFERRAL_MAX_REDEMPTIONS = 5;
const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
function randomSuffix(length = 4) {
    const bytes = (0, node_crypto_1.randomBytes)(length);
    let out = '';
    for (let i = 0; i < length; i += 1) {
        out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
    return out;
}
function normalizeReferralCode(raw) {
    if (typeof raw !== 'string')
        return null;
    const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
    if (cleaned.length < 4 || cleaned.length > 24)
        return null;
    return cleaned;
}
function buildCandidateCode(firstName) {
    const prefix = (firstName !== null && firstName !== void 0 ? firstName : '')
        .replace(/[^A-Za-z]/g, '')
        .toUpperCase()
        .slice(0, 6) || 'FAMILY';
    return `${prefix}-${randomSuffix(4)}`;
}
/**
 * Returns the household's stable referral code, minting one if it doesn't exist yet.
 * Stored on `households/{householdId}.referralCode` and indexed at `familyReferrals/{code}`.
 */
async function ensureFamilyReferralCode(db, uid, householdId, firstName) {
    var _a;
    const hhRef = db.doc(`households/${householdId}`);
    const hhSnap = await hhRef.get();
    const existing = normalizeReferralCode((_a = hhSnap.data()) === null || _a === void 0 ? void 0 : _a.referralCode);
    if (existing) {
        const codeDoc = await db.doc(`familyReferrals/${existing}`).get();
        if (codeDoc.exists)
            return existing;
    }
    const now = new Date().toISOString();
    for (let attempt = 0; attempt < 6; attempt += 1) {
        const code = buildCandidateCode(firstName);
        const codeRef = db.doc(`familyReferrals/${code}`);
        try {
            await db.runTransaction(async (tx) => {
                var _a;
                const [freshHh, freshCode] = await Promise.all([tx.get(hhRef), tx.get(codeRef)]);
                const raced = normalizeReferralCode((_a = freshHh.data()) === null || _a === void 0 ? void 0 : _a.referralCode);
                if (raced)
                    throw Object.assign(new Error('ALREADY_HAS_CODE'), { code: raced });
                if (freshCode.exists)
                    throw new Error('COLLISION');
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
        }
        catch (err) {
            const raced = err.code;
            if (raced && err.message === 'ALREADY_HAS_CODE')
                return raced;
            if (err.message === 'COLLISION')
                continue;
            throw err;
        }
    }
    throw new sentry_1.HttpsError('internal', 'Could not generate a referral code.');
}
/**
 * Pure transaction helper so unit tests can verify the referral rules against a mock Firestore.
 */
async function redeemFamilyReferral(db, args) {
    const normalized = normalizeReferralCode(args.code);
    if (!normalized)
        return { ok: false, reason: 'invalid_code', creditedCents: 0 };
    const codeRef = db.doc(`familyReferrals/${normalized}`);
    const redemptionRef = db.doc(`familyReferralRedemptions/${args.newUserUid}`);
    const awardRef = db.doc(`creditAwards/referral_${args.newUserUid}`);
    const now = new Date().toISOString();
    return db.runTransaction(async (tx) => {
        var _a;
        const [codeSnap, redemptionSnap] = await Promise.all([tx.get(codeRef), tx.get(redemptionRef)]);
        if (!codeSnap.exists)
            return { ok: false, reason: 'invalid_code', creditedCents: 0 };
        if (redemptionSnap.exists)
            return { ok: false, reason: 'already_claimed', creditedCents: 0 };
        const codeData = (_a = codeSnap.data()) !== null && _a !== void 0 ? _a : {};
        const referrerUid = typeof codeData.referrerUid === 'string' ? codeData.referrerUid : '';
        const referrerHouseholdId = typeof codeData.referrerHouseholdId === 'string' ? codeData.referrerHouseholdId : '';
        if (!referrerUid || !referrerHouseholdId) {
            return { ok: false, reason: 'invalid_code', creditedCents: 0 };
        }
        if (referrerUid === args.newUserUid || (args.newUserHouseholdId && args.newUserHouseholdId === referrerHouseholdId)) {
            return { ok: false, reason: 'self_referral', creditedCents: 0 };
        }
        const count = typeof codeData.redemptionCount === 'number' ? codeData.redemptionCount : 0;
        if (count >= exports.FAMILY_REFERRAL_MAX_REDEMPTIONS) {
            return { ok: false, reason: 'cap_reached', creditedCents: 0 };
        }
        const referrerHhRef = db.doc(`households/${referrerHouseholdId}`);
        const referrerHhSnap = await tx.get(referrerHhRef);
        if (!referrerHhSnap.exists)
            return { ok: false, reason: 'invalid_code', creditedCents: 0 };
        tx.set(redemptionRef, {
            code: normalized,
            referrerUid,
            referrerHouseholdId,
            referredUid: args.newUserUid,
            creditedCents: exports.FAMILY_REFERRAL_CREDIT_CENTS,
            createdAt: now,
        });
        tx.set(awardRef, {
            uid: referrerUid,
            householdId: referrerHouseholdId,
            kind: 'family_referral',
            referredUid: args.newUserUid,
            code: normalized,
            amountCents: exports.FAMILY_REFERRAL_CREDIT_CENTS,
            createdAt: now,
        });
        tx.update(codeRef, {
            redemptionCount: count + 1,
            lastRedeemedAt: now,
        });
        tx.update(referrerHhRef, {
            creditBalanceCents: firestore_1.FieldValue.increment(exports.FAMILY_REFERRAL_CREDIT_CENTS),
        });
        return { ok: true, reason: 'credited', creditedCents: exports.FAMILY_REFERRAL_CREDIT_CENTS };
    });
}
exports.claimFamilyReferral = (0, sentry_1.onCall)(async (request) => {
    var _a, _b, _c;
    const uid = (_a = request.auth) === null || _a === void 0 ? void 0 : _a.uid;
    if (!uid)
        throw new sentry_1.HttpsError('unauthenticated', 'Sign in to claim a referral.');
    const code = normalizeReferralCode((_b = request.data) === null || _b === void 0 ? void 0 : _b.code);
    if (!code)
        return { ok: false, reason: 'invalid_code', creditedCents: 0 };
    const db = (0, firestore_1.getFirestore)();
    const userSnap = await db.doc(`users/${uid}`).get();
    const householdId = typeof ((_c = userSnap.data()) === null || _c === void 0 ? void 0 : _c.householdId) === 'string' ? userSnap.data().householdId : null;
    const result = await redeemFamilyReferral(db, {
        code,
        newUserUid: uid,
        newUserHouseholdId: householdId,
    });
    logger.info('family referral claim', { uid, code, reason: result.reason, creditedCents: result.creditedCents });
    return result;
});
//# sourceMappingURL=familyReferrals.js.map