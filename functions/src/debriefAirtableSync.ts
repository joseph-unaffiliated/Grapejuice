/**
 * Firestore → Airtable sync for post-Hanukkah debrief responses (in-progress drafts and completed
 * submissions). Watches `users/{uid}/reflection/{holidayId}` and upserts:
 *   1. `Debrief Responses` (`tblFaZEDfVwgZzHo1`) keyed on `Response Key` (`{holidayId}:{uid}`)
 *   2. `Debrief Item Ratings` (`tblS5CtouF1o3imeD`) keyed on `Rating Key` (`{holidayId}:{uid}:{itemId}`)
 *
 * Uses `AIRTABLE_PAT` (already configured in functions/.env.grapejuice-pilot).
 */
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import * as logger from './logger';
import type { DebriefAnswers } from './debriefAnswers';

export const DEBRIEF_AIRTABLE_BASE_ID = 'appQscrPCQUIj4shh';
export const DEBRIEF_RESPONSES_TABLE_ID = 'tblFaZEDfVwgZzHo1';
export const DEBRIEF_ITEM_RATINGS_TABLE_ID = 'tblS5CtouF1o3imeD';

const yn = (v: boolean | null | undefined): 'Yes' | 'No' | null =>
  v === true ? 'Yes' : v === false ? 'No' : null;

const num = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? v : null;

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

function rewardLabel(audience: string, reward: unknown): string | null {
  if (audience === 'pilot') return 'None (Pilot)';
  if (reward === 'credit') return 'Credit ($80)';
  if (reward === 'gift_card') return 'Amazon ($20)';
  return null;
}

type AirtableUpsertResult = {
  records: Array<{ id: string }>;
};

async function airtableUpsert(
  pat: string,
  baseId: string,
  tableId: string,
  mergeField: string,
  records: Array<{ fields: Record<string, unknown> }>
): Promise<AirtableUpsertResult> {
  const res = await fetch(`https://api.airtable.com/v0/${baseId}/${tableId}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${pat}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      performUpsert: { fieldsToMergeOn: [mergeField] },
      typecast: true,
      records,
    }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Airtable upsert ${tableId} failed (${res.status}): ${body.slice(0, 400)}`);
  }
  return (await res.json()) as AirtableUpsertResult;
}

export async function syncReflectionDocToAirtable(
  db: Firestore,
  uid: string,
  holidayId: string,
  data: Record<string, unknown>
): Promise<{ responseRecordId: string; itemCount: number } | null> {
  const pat = process.env.AIRTABLE_PAT?.trim();
  if (!pat) {
    logger.warn('debriefAirtableSync: AIRTABLE_PAT unset, skipping sync', { uid, holidayId });
    return null;
  }
  const baseId = process.env.AIRTABLE_BASE_ID?.trim() || DEBRIEF_AIRTABLE_BASE_ID;

  const userSnap = await db.doc(`users/${uid}`).get();
  const user = userSnap.data() ?? {};
  const firstName = str(user.firstName) || str(user.displayName).split(/\s+/)[0] || '';
  const email = str(user.email);
  const householdId = str(user.householdId) || uid;

  const statusRaw = str(data.status);
  const status = statusRaw === 'completed' ? 'Completed' : 'In Progress';
  const audienceRaw = str(data.audience);
  const audience = audienceRaw === 'pilot' ? 'Pilot' : audienceRaw === 'box' ? 'Box' : null;

  const answers = (data.answers && typeof data.answers === 'object' ? data.answers : {}) as Partial<DebriefAnswers>;
  const diff = answers.difference ?? { level: null, tags: [], note: '' };
  const jl = answers.jewishLife ?? {
    connectedness: null,
    frequency: null,
    participation: [],
    identifyJewish: null,
    regularSynagogue: null,
    hebrewDaySchool: null,
    dailyLife: null,
    householdStructure: null,
    householdStructureOther: '',
  };
  const around = answers.aroundBox ?? { pamphlet: '', instructions: '', presentation: '' };
  const future = answers.futureHolidays ?? { passover: null, highHolidays: null, hanukkah: null };

  const nightsThis = num(answers.nightsThisYear);
  const nightsLast = num(answers.nightsLastYear);
  const delta =
    num(data.nightsDelta) ??
    (nightsThis !== null && nightsLast !== null ? Math.round((nightsThis - nightsLast) * 10) / 10 : null);

  const responseKey = `${holidayId}:${uid}`;
  const responseFields: Record<string, unknown> = {
    'Response Key': responseKey,
    Status: status,
    Holiday: holidayId,
    Audience: audience,
    'First Name': firstName,
    ...(email ? { Email: email } : {}),
    'User ID': uid,
    'Household ID': householdId,
    'Submitted At': typeof data.completedAt === 'string' ? data.completedAt : null,
    'Updated At': typeof data.updatedAt === 'string' ? data.updatedAt : new Date().toISOString(),
    Reward: rewardLabel(audienceRaw, data.reward),
    'Overall (1-5)': num(answers.overall),
    'Nights This Year': nightsThis,
    'Nights Last Year': nightsLast,
    'Nights Delta': delta,
    'Difference Level (1-4)': num(diff.level),
    'Difference Tags': Array.isArray(diff.tags) ? diff.tags : [],
    'Difference Note': str(diff.note),
    'Jewish Connectedness (0-10)': num(jl.connectedness),
    'Jewish Frequency': jl.frequency ?? null,
    'Jewish Participation': Array.isArray(jl.participation) ? jl.participation : [],
    'Identify Jewish': yn(jl.identifyJewish),
    'Regular Synagogue': yn(jl.regularSynagogue),
    'Hebrew Day School': yn(jl.hebrewDaySchool),
    'Judaism Daily Life': yn(jl.dailyLife),
    'Household Structure': jl.householdStructure ?? null,
    'Household Structure (Other)': str(jl.householdStructureOther),
    'Personalization Fit (1-4)': num(answers.fit),
    'What Hit': str(answers.hit),
    'What Missed': str(answers.miss),
    'NPS (0-10)': num(answers.nps),
    'Price / Value (1-5)': num(answers.price),
    'Pamphlet Note': str(around.pamphlet),
    'Instructions Note': str(around.instructions),
    'Presentation Note': str(around.presentation),
    'Future: Passover': future.passover ?? null,
    'Future: High Holidays': future.highHolidays ?? null,
    'Future: Hanukkah': future.hanukkah ?? null,
    'Open to Chat': yn(answers.chatOpen),
    'Quote Permission': answers.quote ?? null,
    'Anything Else': str(answers.anythingElse),
  };

  const upsertResp = await airtableUpsert(
    pat,
    baseId,
    DEBRIEF_RESPONSES_TABLE_ID,
    'Response Key',
    [{ fields: responseFields }]
  );
  const responseRecordId = upsertResp.records[0]?.id;
  if (!responseRecordId) {
    throw new Error(`Airtable upsert returned no record id for ${responseKey}`);
  }

  const itemsMap = answers.items && typeof answers.items === 'object' ? answers.items : {};
  const itemRecords = Object.entries(itemsMap)
    .filter(([, v]) => v && (v.used !== null || v.rating !== null || str(v.note)))
    .map(([itemId, v]) => ({
      fields: {
        'Rating Key': `${holidayId}:${uid}:${itemId}`,
        Response: [responseRecordId],
        'Item ID': itemId,
        Used: yn(v.used),
        'Rating (0-100)': num(v.rating),
        Note: str(v.note),
      },
    }));

  for (let i = 0; i < itemRecords.length; i += 10) {
    await airtableUpsert(
      pat,
      baseId,
      DEBRIEF_ITEM_RATINGS_TABLE_ID,
      'Rating Key',
      itemRecords.slice(i, i + 10)
    );
  }

  return { responseRecordId, itemCount: itemRecords.length };
}

export const syncDebriefReflectionToAirtable = onDocumentWritten(
  'users/{uid}/reflection/{holidayId}',
  async (event) => {
    const after = event.data?.after;
    if (!after?.exists) return;
    const data = after.data();
    if (!data) return;
    const { uid, holidayId } = event.params;
    try {
      const result = await syncReflectionDocToAirtable(getFirestore(), uid, holidayId, data);
      if (result) {
        logger.info('debriefAirtableSync: synced', { uid, holidayId, ...result });
      }
    } catch (err) {
      logger.error('debriefAirtableSync: failed', { uid, holidayId, err: String(err).slice(0, 400) });
    }
  }
);
