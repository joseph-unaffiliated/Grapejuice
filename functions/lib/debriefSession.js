"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.markDebriefGiftCardSent = exports.listDebriefGiftCards = exports.submitDebrief = exports.saveDebriefProgress = exports.getDebriefSession = exports.DEBRIEF_HOLIDAY_ID = void 0;
exports.ensureDebriefToken = ensureDebriefToken;
exports.debriefLinkFor = debriefLinkFor;
exports.findBoxOrder = findBoxOrder;
exports.audienceFor = audienceFor;
exports.loadBoxItems = loadBoxItems;
exports.grantDebriefReward = grantDebriefReward;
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
const node_crypto_1 = require("node:crypto");
const firestore_1 = require("firebase-admin/firestore");
const logger = require("./logger");
const sentry_1 = require("./sentry");
const guestSessions_1 = require("./guestSessions");
const familyReferrals_1 = require("./familyReferrals");
const loginLinks_1 = require("./loginLinks");
const debriefReward_1 = require("./debriefReward");
const debriefAnswers_1 = require("./debriefAnswers");
/** Debrief holiday id (matches HOLIDAY_ID in catalogInventory.ts). */
exports.DEBRIEF_HOLIDAY_ID = 'hanukkah-2026';
/** Catalog folder for the box items (matches CATALOG_HOLIDAY in catalogInventory.ts). */
const CATALOG_FOLDER = 'hanukkah';
/** Box statuses that mean the family actually has (or had) a charged box. */
const LIVE_BOX_STATUSES = new Set(['committed', 'confirmed', 'shipped', 'delivered']);
const PILOT_DUE_LABEL = 'Jan 15';
/** Mints (or reuses) the user's debrief token. The link is /debrief/{token}. */
async function ensureDebriefToken(db, uid) {
    var _a;
    const userRef = db.doc(`users/${uid}`);
    const existing = (_a = (await userRef.get()).data()) === null || _a === void 0 ? void 0 : _a.debriefToken;
    if (typeof existing === 'string' && existing.length >= 16)
        return existing;
    const token = (0, node_crypto_1.randomBytes)(24).toString('base64url');
    await db.doc(`debriefTokens/${token}`).set({ uid, createdAt: new Date().toISOString() });
    await userRef.set({ debriefToken: token }, { merge: true });
    return token;
}
function debriefLinkFor(token) {
    return `${(0, guestSessions_1.appOrigin)()}/debrief/${token}`;
}
/** The family's charged Hanukkah box order, if any. Shop, gift, and comp orders never qualify. */
async function findBoxOrder(db, householdId) {
    const snap = await db.collection(`households/${householdId}/orders`).get();
    const match = snap.docs
        .map((d) => (Object.assign({ id: d.id }, d.data())))
        .find((o) => {
        const isBox = o.orderType === 'hanukkah_box' || (!o.orderType && o.holidayId === exports.DEBRIEF_HOLIDAY_ID);
        return isBox && LIVE_BOX_STATUSES.has(String(o.status)) && o.playthrough !== true;
    });
    return match !== null && match !== void 0 ? match : null;
}
/** Who the survey is for. Pilot participants take the pilot path (no monetary reward); other box families get the box path. */
async function audienceFor(db, householdId) {
    const order = await findBoxOrder(db, householdId);
    const enrollment = (await db.doc(`pilotEnrollments/${householdId}`).get()).data();
    if ((enrollment === null || enrollment === void 0 ? void 0 : enrollment.status) === 'enrolled')
        return { audience: 'pilot', order };
    if (order)
        return { audience: 'box', order };
    return { audience: null, order: null };
}
function firstNameOf(displayName, email) {
    if (typeof displayName === 'string' && displayName.trim())
        return displayName.trim().split(/\s+/)[0];
    if (typeof email === 'string' && email.includes('@'))
        return email.split('@')[0];
    return '';
}
/** Resolves the person from a token (email link) or the signed-in session. */
async function resolvePerson(db, token, authUid) {
    var _a, _b, _c;
    let uid = null;
    if (token) {
        const t = await db.doc(`debriefTokens/${token}`).get();
        if (!t.exists) {
            throw new sentry_1.HttpsError('not-found', 'This link is not valid. Open the most recent email from us, or sign in.');
        }
        uid = String((_b = (_a = t.data()) === null || _a === void 0 ? void 0 : _a.uid) !== null && _b !== void 0 ? _b : '') || null;
    }
    else {
        uid = authUid;
    }
    if (!uid)
        throw new sentry_1.HttpsError('unauthenticated', 'Open the link from your email, or sign in to continue.');
    const user = (_c = (await db.doc(`users/${uid}`).get()).data()) !== null && _c !== void 0 ? _c : {};
    const householdId = typeof user.householdId === 'string' ? user.householdId : '';
    if (!householdId)
        throw new sentry_1.HttpsError('failed-precondition', 'No Hanukkah box is linked to this account yet.');
    const { audience, order } = await audienceFor(db, householdId);
    if (!audience) {
        throw new sentry_1.HttpsError('failed-precondition', 'This survey is for Hanukkah box families and pilot participants.');
    }
    return {
        uid,
        householdId,
        audience,
        firstName: firstNameOf(user.displayName, user.email),
        email: typeof user.email === 'string' ? user.email : '',
        order,
    };
}
function orderItemIds(order) {
    return boxLines(order).map((l) => l.itemId);
}
function boxLines(order) {
    const lines = Array.isArray(order === null || order === void 0 ? void 0 : order.lineItems) ? order.lineItems : [];
    const seen = new Map();
    for (const line of lines) {
        const itemId = typeof line.itemId === 'string' ? line.itemId : '';
        const qty = typeof line.quantity === 'number' ? line.quantity : 0;
        if (!itemId || qty <= 0)
            continue;
        const prev = seen.get(itemId);
        const pilot = line.program === 'pilot' || (prev === null || prev === void 0 ? void 0 : prev.pilot) === true;
        seen.set(itemId, { itemId, label: typeof line.label === 'string' ? line.label : itemId, pilot });
    }
    return [...seen.values()];
}
/** Box items with catalog titles and photos for the Q5 item check. */
async function loadBoxItems(db, order) {
    const lines = boxLines(order);
    return Promise.all(lines.map(async (line) => {
        var _a, _b;
        const cat = (_a = (await db.doc(`catalog/${CATALOG_FOLDER}/items/${line.itemId}`).get()).data()) !== null && _a !== void 0 ? _a : {};
        const urls = Array.isArray(cat.imageUrls) ? cat.imageUrls.filter((u) => typeof u === 'string') : [];
        const title = typeof cat.name === 'string' && cat.name.trim() ? cat.name.trim() : line.label;
        const imageUrl = typeof cat.imageUrl === 'string' ? cat.imageUrl : (_b = urls[0]) !== null && _b !== void 0 ? _b : null;
        return { itemId: line.itemId, title, imageUrl, pilot: line.pilot };
    }));
}
function reflectionRef(db, uid) {
    return db.doc(`users/${uid}/reflection/${exports.DEBRIEF_HOLIDAY_ID}`);
}
/**
 * Reward for a completed debrief. Idempotent per family: the creditAwards marker decides, so a retry
 * after a partial failure never pays twice. Returns the marker's amount when the reward already exists.
 */
async function grantDebriefReward(db, args) {
    const { uid, householdId, reward, todayEt, email } = args;
    const amountCents = (0, debriefReward_1.debriefRewardAmountCents)(reward, todayEt);
    const markerRef = db.doc(`creditAwards/debrief_${exports.DEBRIEF_HOLIDAY_ID}_${householdId}`);
    const hhRef = db.doc(`households/${householdId}`);
    const giftRef = db.doc(`giftCardRequests/debrief_${exports.DEBRIEF_HOLIDAY_ID}_${householdId}`);
    const now = new Date().toISOString();
    const result = await db.runTransaction(async (tx) => {
        var _a, _b, _c, _d, _e, _f;
        const [marker, hh] = await Promise.all([tx.get(markerRef), tx.get(hhRef)]);
        if (marker.exists) {
            return {
                awardedCents: Number((_b = (_a = marker.data()) === null || _a === void 0 ? void 0 : _a.amountCents) !== null && _b !== void 0 ? _b : 0),
                reward: (_d = (_c = marker.data()) === null || _c === void 0 ? void 0 : _c.reward) !== null && _d !== void 0 ? _d : 'credit',
                isNew: false,
            };
        }
        const members = (_f = (_e = hh.data()) === null || _e === void 0 ? void 0 : _e.memberIds) !== null && _f !== void 0 ? _f : [];
        if (!hh.exists || !members.includes(uid))
            throw new sentry_1.HttpsError('permission-denied', 'Not a household member.');
        tx.set(markerRef, { uid, householdId, reward, amountCents, createdAt: now });
        if (reward === 'credit') {
            tx.update(hhRef, { platformCreditCents: firestore_1.FieldValue.increment(amountCents), updatedAt: now });
        }
        else {
            tx.set(giftRef, {
                uid,
                householdId,
                email,
                vendor: 'amazon',
                amountCents,
                holidayId: exports.DEBRIEF_HOLIDAY_ID,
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
function shapeSession(person, items, refl, hasKids, referralCode) {
    var _a;
    const today = (0, debriefReward_1.etDay)();
    const window = (0, debriefReward_1.debriefRewardWindow)(today);
    const completed = (0, debriefReward_1.isDebriefComplete)(refl);
    const answers = refl && refl.answers && typeof refl.answers === 'object'
        ? (0, debriefAnswers_1.sanitizeDebriefAnswers)(refl.answers, items.map((i) => i.itemId))
        : null;
    return {
        audience: person.audience,
        firstName: person.firstName,
        email: person.email,
        hasKids,
        referralCode,
        status: completed ? 'completed' : refl ? 'in_progress' : 'new',
        currentStep: typeof (refl === null || refl === void 0 ? void 0 : refl.currentStep) === 'number' ? refl.currentStep : 0,
        answers,
        boxItems: items,
        rewardWindow: window,
        rewardOptions: person.audience === 'pilot' ? [] : (0, debriefReward_1.debriefRewardOptions)(today),
        rewardCreditCents: (0, debriefReward_1.debriefRewardAmountCents)('credit', today),
        rewardGiftCardCents: (0, debriefReward_1.debriefRewardAmountCents)('gift_card', today),
        pilotDueLabel: person.audience === 'pilot' ? PILOT_DUE_LABEL : null,
        completedReward: completed
            ? {
                reward: (_a = refl === null || refl === void 0 ? void 0 : refl.reward) !== null && _a !== void 0 ? _a : null,
                awardedCents: typeof (refl === null || refl === void 0 ? void 0 : refl.awardedCents) === 'number' ? refl.awardedCents : 0,
            }
            : null,
    };
}
const tokenArg = (v) => (typeof v === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(v) ? v : null);
exports.getDebriefSession = (0, sentry_1.onCall)(async (request) => {
    var _a, _b, _c, _d;
    const db = (0, firestore_1.getFirestore)();
    if (!((_a = request.auth) === null || _a === void 0 ? void 0 : _a.uid))
        await (0, loginLinks_1.enforceRateLimits)(db, null, request.rawRequest, 'debrief:');
    const token = tokenArg((_b = request.data) === null || _b === void 0 ? void 0 : _b.token);
    const person = await resolvePerson(db, token, (_d = (_c = request.auth) === null || _c === void 0 ? void 0 : _c.uid) !== null && _d !== void 0 ? _d : null);
    const [items, reflSnap, kidsSnap, referralCode] = await Promise.all([
        loadBoxItems(db, person.order),
        reflectionRef(db, person.uid).get(),
        db.collection(`users/${person.uid}/children`).limit(1).get(),
        (0, familyReferrals_1.ensureFamilyReferralCode)(db, person.uid, person.householdId, person.firstName),
    ]);
    return shapeSession(person, items, reflSnap.data(), !kidsSnap.empty, referralCode);
});
exports.saveDebriefProgress = (0, sentry_1.onCall)(async (request) => {
    var _a, _b, _c, _d, _e, _f;
    const db = (0, firestore_1.getFirestore)();
    if (!((_a = request.auth) === null || _a === void 0 ? void 0 : _a.uid))
        await (0, loginLinks_1.enforceRateLimits)(db, null, request.rawRequest, 'debrief:');
    const person = await resolvePerson(db, tokenArg((_b = request.data) === null || _b === void 0 ? void 0 : _b.token), (_d = (_c = request.auth) === null || _c === void 0 ? void 0 : _c.uid) !== null && _d !== void 0 ? _d : null);
    const ref = reflectionRef(db, person.uid);
    const existing = (await ref.get()).data();
    if ((0, debriefReward_1.isDebriefComplete)(existing))
        return { ok: true, locked: true };
    const answers = (0, debriefAnswers_1.sanitizeDebriefAnswers)((_e = request.data) === null || _e === void 0 ? void 0 : _e.answers, orderItemIds(person.order));
    const step = typeof ((_f = request.data) === null || _f === void 0 ? void 0 : _f.step) === 'number' ? Math.max(0, Math.min(20, Math.round(request.data.step))) : 0;
    await ref.set({
        holidayId: exports.DEBRIEF_HOLIDAY_ID,
        audience: person.audience,
        status: 'in_progress',
        currentStep: step,
        answers,
        updatedAt: new Date().toISOString(),
    }, { merge: true });
    return { ok: true, locked: false };
});
exports.submitDebrief = (0, sentry_1.onCall)(async (request) => {
    var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k;
    const db = (0, firestore_1.getFirestore)();
    if (!((_a = request.auth) === null || _a === void 0 ? void 0 : _a.uid))
        await (0, loginLinks_1.enforceRateLimits)(db, null, request.rawRequest, 'debrief:');
    const person = await resolvePerson(db, tokenArg((_b = request.data) === null || _b === void 0 ? void 0 : _b.token), (_d = (_c = request.auth) === null || _c === void 0 ? void 0 : _c.uid) !== null && _d !== void 0 ? _d : null);
    const ref = reflectionRef(db, person.uid);
    const existing = (await ref.get()).data();
    if ((0, debriefReward_1.isDebriefComplete)(existing)) {
        return {
            ok: true,
            alreadyCompleted: true,
            reward: (_e = existing === null || existing === void 0 ? void 0 : existing.reward) !== null && _e !== void 0 ? _e : null,
            awardedCents: typeof (existing === null || existing === void 0 ? void 0 : existing.awardedCents) === 'number' ? existing.awardedCents : 0,
        };
    }
    const answers = (0, debriefAnswers_1.sanitizeDebriefAnswers)((_f = request.data) === null || _f === void 0 ? void 0 : _f.answers, orderItemIds(person.order));
    const missing = (0, debriefAnswers_1.missingRequiredDebriefKeys)(answers);
    if (missing.length) {
        throw new sentry_1.HttpsError('failed-precondition', `Please finish: ${missing.join(', ')}`);
    }
    const today = (0, debriefReward_1.etDay)();
    const now = new Date().toISOString();
    let reward = null;
    let awardedCents = 0;
    if (person.audience === 'box') {
        const requested = ((_g = request.data) === null || _g === void 0 ? void 0 : _g.reward) === 'gift_card' ? 'gift_card' : 'credit';
        const options = (0, debriefReward_1.debriefRewardOptions)(today);
        if (!options.includes(requested)) {
            throw new sentry_1.HttpsError('failed-precondition', 'That thank-you is not available today.');
        }
        const giftEmail = typeof ((_h = request.data) === null || _h === void 0 ? void 0 : _h.giftCardEmail) === 'string' ? request.data.giftCardEmail.trim() : '';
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
    const delta = (0, debriefAnswers_1.nightsDelta)(answers);
    const yesKeys = (0, debriefAnswers_1.interestKeysForYes)(answers);
    await ref.set({
        holidayId: exports.DEBRIEF_HOLIDAY_ID,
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
        wins: `${answers.hit}\nNights: ${(_j = answers.nightsThisYear) !== null && _j !== void 0 ? _j : 0}`,
        hardMoments: answers.miss,
        favoriteNight: answers.oneWord,
        nextYearShift: (_k = answers.futureHolidays.hanukkah) !== null && _k !== void 0 ? _k : 'maybe',
    }, { merge: true });
    await db.doc(`users/${person.uid}`).set(Object.assign(Object.assign({ debriefReminderEligible: false, debriefCompletedAt: now }, (yesKeys.length ? { storefrontInterests: firestore_1.FieldValue.arrayUnion(...yesKeys) } : {})), { updatedAt: now }), { merge: true });
    if (person.audience === 'pilot') {
        await db.doc(`pilotEnrollments/${person.householdId}`).set({ debriefCompletedAt: now, updatedAt: now }, { merge: true });
    }
    const referralCode = await (0, familyReferrals_1.ensureFamilyReferralCode)(db, person.uid, person.householdId, person.firstName);
    logger.info('debrief submitted', { audience: person.audience, reward, awardedCents, nightsDelta: delta });
    return { ok: true, alreadyCompleted: false, reward, awardedCents, referralCode };
});
function assertAdmin(auth) {
    var _a;
    if (!(auth === null || auth === void 0 ? void 0 : auth.uid))
        throw new sentry_1.HttpsError('unauthenticated', 'Must be signed in.');
    if (!(0, guestSessions_1.isAdminToken)(auth.token)) {
        throw new sentry_1.HttpsError('permission-denied', 'Admin only.');
    }
    return typeof ((_a = auth.token) === null || _a === void 0 ? void 0 : _a.email) === 'string' ? auth.token.email : auth.uid;
}
/** Admin: list all January debrief Amazon gift card requests (pending first, then newest). */
exports.listDebriefGiftCards = (0, sentry_1.onCall)(async (request) => {
    assertAdmin(request.auth);
    const db = (0, firestore_1.getFirestore)();
    const snap = await db.collection('giftCardRequests').get();
    const rows = snap.docs.map((d) => {
        var _a;
        const data = (_a = d.data()) !== null && _a !== void 0 ? _a : {};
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
        if (a.status !== b.status)
            return a.status === 'pending' ? -1 : 1;
        return b.createdAt.localeCompare(a.createdAt);
    });
    return { rows };
});
/** Admin: mark a debrief Amazon gift card request as sent and close its open programAlert. */
exports.markDebriefGiftCardSent = (0, sentry_1.onCall)(async (request) => {
    var _a, _b;
    const actor = assertAdmin(request.auth);
    const id = typeof ((_a = request.data) === null || _a === void 0 ? void 0 : _a.id) === 'string' ? request.data.id.trim() : '';
    if (!id)
        throw new sentry_1.HttpsError('invalid-argument', 'Missing gift card request id.');
    const db = (0, firestore_1.getFirestore)();
    const ref = db.doc(`giftCardRequests/${id}`);
    const snap = await ref.get();
    if (!snap.exists)
        throw new sentry_1.HttpsError('not-found', 'Gift card request not found.');
    const now = new Date().toISOString();
    await ref.set({ status: 'sent', sentAt: now, sentBy: actor }, { merge: true });
    const uid = typeof ((_b = snap.data()) === null || _b === void 0 ? void 0 : _b.uid) === 'string' ? snap.data().uid : '';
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
//# sourceMappingURL=debriefSession.js.map