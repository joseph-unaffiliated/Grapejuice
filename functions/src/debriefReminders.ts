import * as logger from './logger';
import type { Firestore } from 'firebase-admin/firestore';
import { sendDebriefReminderEmail, sendDebriefChoiceEmail } from './email';
import { sendDebriefReminderSms } from './sms';
import { debriefRemindersOpen, etDay, isDebriefComplete } from './debriefReward';
import { enabledStageSet } from './program/config';
import { debriefLinkFor, ensureDebriefToken, findBoxOrder } from './debriefSession';

const HOLIDAY_ID = 'hanukkah-2026';
/** December credit reminders. */
const DECEMBER_ATTEMPTS = 2;
/** January choice email plus a last call. */
const MAX_ATTEMPTS = 4;
const LAST_CALL_FROM = '2027-01-25';
/** Minimum days between December reminders. */
const ATTEMPT_GAP_DAYS = 7;
/** Keeps a Dec 31 reminder and the Jan 1 email from landing back to back. */
const MIN_GAP_DAYS = 2;
const HANUKKAH_NIGHTS = 8;
/** Fallback when config/hanukkah-2026.startsOn is missing (matches client). */
const HANUKKAH_2026_START = '2026-12-05';
/** Pilot families are Northeast US — season gate uses Eastern calendar days. */
const SEASON_TZ = 'America/New_York';
/** Approval stage for the whole debrief outreach. Nothing sends until this is enabled. */
export const DEBRIEF_OUTREACH_STAGE = 'debrief';

type UserReminderState = {
  email?: string;
  phone?: string;
  smsOptIn?: boolean;
  debriefReminderEligible?: boolean;
  debriefReminderAttempts?: number;
  debriefReminderLastSentAt?: string;
};

function daysSince(iso: string): number {
  return (Date.now() - new Date(iso).getTime()) / 86_400_000;
}

function calendarDayInTz(date: Date, timeZone: string): string {
  return date.toLocaleDateString('en-CA', { timeZone });
}

/**
 * First calendar day (Eastern) after the last night of Hanukkah.
 * Nights are startsOn … startsOn + 7; outreach starts the day after that.
 */
export function firstDebriefSendDayIso(startsOn: string | null | undefined): string {
  const raw = (startsOn ?? '').trim() || HANUKKAH_2026_START;
  const [y, m, d] = raw.split('-').map(Number);
  if (!y || !m || !d) {
    const [fy, fm, fd] = HANUKKAH_2026_START.split('-').map(Number);
    const fallback = new Date(Date.UTC(fy, fm - 1, fd + HANUKKAH_NIGHTS));
    return fallback.toISOString().slice(0, 10);
  }
  // Last night = start + (NIGHTS - 1); first send day = start + NIGHTS.
  const firstSend = new Date(Date.UTC(y, m - 1, d + HANUKKAH_NIGHTS));
  return firstSend.toISOString().slice(0, 10);
}

/** True once the Eastern calendar day is strictly after Hanukkah's last night. */
export function isAfterHanukkahSeason(
  startsOn: string | null | undefined,
  now = new Date()
): boolean {
  const todayEt = calendarDayInTz(now, SEASON_TZ);
  return todayEt >= firstDebriefSendDayIso(startsOn);
}

async function loadHanukkahStartsOn(db: Firestore): Promise<string | null> {
  const snap = await db.doc(`config/${HOLIDAY_ID}`).get();
  const startsOn = snap.data()?.startsOn;
  return typeof startsOn === 'string' && startsOn.trim() ? startsOn.trim() : null;
}

/**
 * Post-Hanukkah debrief outreach. December: attempts 1–2 offer the $80 credit for a completed debrief.
 * January: attempt 3 on Jan 1 and a last call (attempt 4) from Jan 25 offer the credit or a $20 gift card.
 * Only Hanukkah box families are emailed (not shop, gift, or comp buyers, and not pilots; pilots have their own
 * survey email). Nothing sends until the `debrief` stage is enabled in programConfig/lifecycle.
 */
export async function runDebriefReminderBatch(db: Firestore): Promise<{ sent: number; skipped: number }> {
  const enabled = await enabledStageSet(db);
  if (!enabled.has(DEBRIEF_OUTREACH_STAGE)) {
    logger.info('Debrief reminder batch skipped — debrief outreach not approved', {});
    return { sent: 0, skipped: 0 };
  }
  const today = etDay();
  if (!debriefRemindersOpen(today)) {
    logger.info('Debrief reminder batch skipped — reminder window closed', { todayEt: today });
    return { sent: 0, skipped: 0 };
  }
  const startsOn = await loadHanukkahStartsOn(db);
  const january = today >= '2027-01-01';
  if (!isAfterHanukkahSeason(startsOn)) {
    const firstSendDay = firstDebriefSendDayIso(startsOn);
    logger.info('Debrief reminder batch skipped — Hanukkah season not over yet', {
      startsOn: startsOn ?? HANUKKAH_2026_START,
      firstSendDay,
      todayEt: calendarDayInTz(new Date(), SEASON_TZ),
    });
    return { sent: 0, skipped: 0 };
  }

  const usersSnap = await db.collection('users').where('debriefReminderEligible', '==', true).get();
  let sent = 0;
  let skipped = 0;

  for (const userDoc of usersSnap.docs) {
    const uid = userDoc.id;
    const user = userDoc.data() as UserReminderState;
    const attempts = user.debriefReminderAttempts ?? 0;
    if (attempts >= MAX_ATTEMPTS) {
      skipped += 1;
      continue;
    }

    const reflectionSnap = await db.doc(`users/${uid}/reflection/${HOLIDAY_ID}`).get();
    if (isDebriefComplete(reflectionSnap.data())) {
      await userDoc.ref.update({
        debriefReminderEligible: false,
        updatedAt: new Date().toISOString(),
      });
      skipped += 1;
      continue;
    }

    const hid = (userDoc.data() as { householdId?: string }).householdId;
    if (!hid) {
      await userDoc.ref.update({
        debriefReminderEligible: false,
        debriefReminderSkipped: 'no_household',
        updatedAt: new Date().toISOString(),
      });
      skipped += 1;
      continue;
    }
    const [enrollmentSnap, householdRewardSnap] = await Promise.all([
      db.doc(`pilotEnrollments/${hid}`).get(),
      db.doc(`creditAwards/debrief_${HOLIDAY_ID}_${hid}`).get(),
    ]);
    if (householdRewardSnap.exists) {
      await userDoc.ref.update({
        debriefReminderEligible: false,
        updatedAt: new Date().toISOString(),
      });
      skipped += 1;
      continue;
    }
    const status = enrollmentSnap.data()?.status;
    if (status === 'enrolled' || status === 'awaiting_checkout') {
      await userDoc.ref.update({
        debriefReminderEligible: false,
        debriefReminderSkipped: 'pilot',
        updatedAt: new Date().toISOString(),
      });
      skipped += 1;
      continue;
    }
    // Only families with a charged Hanukkah box get the reward emails.
    if (!(await findBoxOrder(db, hid))) {
      await userDoc.ref.update({
        debriefReminderEligible: false,
        debriefReminderSkipped: 'no_box_order',
        updatedAt: new Date().toISOString(),
      });
      skipped += 1;
      continue;
    }

    let attempt: number;
    if (!january) {
      if (attempts >= DECEMBER_ATTEMPTS) {
        skipped += 1;
        continue;
      }
      attempt = attempts + 1;
    } else if (attempts < DECEMBER_ATTEMPTS + 1) {
      attempt = DECEMBER_ATTEMPTS + 1;
    } else if (today >= LAST_CALL_FROM) {
      attempt = MAX_ATTEMPTS;
    } else {
      skipped += 1;
      continue;
    }

    if (user.debriefReminderLastSentAt && daysSince(user.debriefReminderLastSentAt) < (january ? MIN_GAP_DAYS : ATTEMPT_GAP_DAYS)) {
      skipped += 1;
      continue;
    }

    const email = user.email?.trim();
    if (!email?.includes('@')) {
      skipped += 1;
      continue;
    }
    const claimUrl = debriefLinkFor(await ensureDebriefToken(db, uid));

    try {
      let delivered: boolean;
      if (january) {
        delivered = await sendDebriefChoiceEmail({ to: email, claimUrl, final: attempt === MAX_ATTEMPTS });
      } else {
        const decemberAttempt = attempt as 1 | 2;
        delivered = await sendDebriefReminderEmail({ to: email, attempt: decemberAttempt, claimUrl });
        if (delivered && user.smsOptIn && user.phone) {
          await sendDebriefReminderSms({ to: user.phone, attempt: decemberAttempt, claimUrl }).catch((err) =>
            logger.warn('Debrief SMS failed', { uid, err })
          );
        }
      }
      if (!delivered) {
        skipped += 1;
        continue;
      }
      await userDoc.ref.update({
        debriefReminderAttempts: attempt,
        debriefReminderLastSentAt: new Date().toISOString(),
        ...(attempt >= MAX_ATTEMPTS ? { debriefReminderEligible: false } : {}),
        updatedAt: new Date().toISOString(),
      });
      sent += 1;
    } catch (err) {
      logger.error('Debrief reminder failed', { uid, err });
      skipped += 1;
    }
  }

  logger.info('Debrief reminder batch complete', { sent, skipped });
  return { sent, skipped };
}
