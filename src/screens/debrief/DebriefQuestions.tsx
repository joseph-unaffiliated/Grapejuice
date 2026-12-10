import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { MobileField } from '../../components/mobile/MobileField';
import { m, mFont, mRadius } from '../../components/mobile/mobileTheme';
import type { DebriefBoxItem } from '../../services/debrief/debriefApi';
import {
  DIFFERENCE_TAGS,
  DIFFERENCE_TICKS,
  FIT_LABELS,
  OVERALL_LABELS,
  PRICE_LABELS,
  type DebriefAnswers,
  type DebriefChoice,
  type HouseholdStructure,
  type JewishLifeFrequency,
  type JewishLifeParticipation,
} from './debriefAnswers';
import { DebriefBoxItemsStep } from './DebriefBoxItemsStep';
import { DebriefSlider } from './DebriefSlider';

export type DebriefStepId =
  | 'welcome'
  | 'overall'
  | 'nights'
  | 'difference'
  | 'jewishLife'
  | 'items'
  | 'fit'
  | 'hitOrMiss'
  | 'valueAndNps'
  | 'future'
  | 'optIns'
  | 'reward';

/** Question numbers as shown to the user ("Question 4 of 10"). Items (Q5) is skipped when there are no box items. */
export const QUESTION_NUMBER: Partial<Record<DebriefStepId, number>> = {
  overall: 1,
  nights: 2,
  difference: 3,
  jewishLife: 4,
  items: 5,
  fit: 6,
  hitOrMiss: 7,
  valueAndNps: 8,
  future: 9,
  optIns: 10,
};

export type DebriefPatch = (p: Partial<DebriefAnswers>) => void;

type Props = {
  step: DebriefStepId;
  answers: DebriefAnswers;
  patch: DebriefPatch;
  boxItems: DebriefBoxItem[];
  isPilot: boolean;
  hasKids: boolean;
  /** Called after the last required answer on a multi-row screen (Q11), so the flow moves on by itself. */
  onAutoAdvance: () => void;
};

const NIGHTS = Array.from({ length: 9 }, (_, i) => `${i}`);

export function nightsLabel(v: number): string {
  if (v === 0) return "Didn't celebrate";
  if (v === 8) return 'All 8 nights';
  return v === 1 ? '1 night' : `${v} nights`;
}

export function DebriefQuestion({ step, answers, patch, boxItems, isPilot, hasKids, onAutoAdvance }: Props) {
  switch (step) {
    case 'overall':
      return (
        <QuestionShell title="Overall, how did Hanukkah with Grapejuice feel?" sub="Slide to the spot that fits.">
          <DebriefSlider
            value={answers.overall}
            tickLabels={OVERALL_LABELS}
            onChange={(overall) => patch({ overall })}
            accessibilityLabel="Overall experience, from not for us to loved it"
          />
        </QuestionShell>
      );

    case 'nights':
      return (
        <QuestionShell
          title="How many nights did your family do something for Hanukkah?"
          sub="Use 0 if you didn't celebrate."
        >
          <View style={{ gap: 28 }}>
            <View style={{ gap: 10 }}>
              <Text style={styles.groupLabel}>This year</Text>
              <DebriefSlider
                value={answers.nightsThisYear}
                min={0}
                max={8}
                decimals={1}
                tickLabels={NIGHTS}
                onChange={(nightsThisYear) => patch({ nightsThisYear })}
                accessibilityLabel="Nights celebrated this year, 0 to 8"
              />
            </View>
            <View style={{ gap: 10 }}>
              <Text style={styles.groupLabel}>Last year</Text>
              <DebriefSlider
                value={answers.nightsLastYear}
                min={0}
                max={8}
                decimals={1}
                tickLabels={NIGHTS}
                onChange={(nightsLastYear) => patch({ nightsLastYear })}
                accessibilityLabel="Nights celebrated last year, 0 to 8"
              />
            </View>
          </View>
        </QuestionShell>
      );

    case 'difference':
      return (
        <View style={{ paddingTop: 20 }}>
          <QuestionShell title="Did Hanukkah feel any different this year?">
          <DebriefSlider
            value={answers.difference.level}
            tickLabels={DIFFERENCE_TICKS}
            onChange={(level) => patch({ difference: { ...answers.difference, level } })}
            accessibilityLabel="How different Hanukkah felt"
          />
          <Text style={[styles.groupLabel, { marginTop: 12, marginBottom: 12 }]}>What felt different? Pick any that fit.</Text>
          <View style={styles.chips}>
            {DIFFERENCE_TAGS.map((tag) => {
              const on = answers.difference.tags.includes(tag.id);
              return (
                <Pressable
                  key={tag.id}
                  accessibilityRole="checkbox"
                  accessibilityLabel={tag.label}
                  accessibilityState={{ checked: on }}
                  onPress={() =>
                    patch({
                      difference: {
                        ...answers.difference,
                        tags: on ? answers.difference.tags.filter((t) => t !== tag.id) : [...answers.difference.tags, tag.id],
                      },
                    })
                  }
                  style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && { opacity: 0.85 }]}
                >
                  <Text style={[styles.chipText, on && styles.chipTextOn]}>{tag.label}</Text>
                </Pressable>
              );
            })}
          </View>
          <MobileField
            autoGrow
            label="Anything you want to add? (optional)"
            value={answers.difference.note}
            onChangeText={(note) => patch({ difference: { ...answers.difference, note: note.slice(0, 2000) } })}
            maxLength={2000}
            style={{ marginTop: 18 }}
          />
          </QuestionShell>
        </View>
      );

    case 'items':
      return (
        <QuestionShell title="Here's what was in your box" sub="A quick check on each one. Skip any you don't remember.">
          <DebriefBoxItemsStep
            items={boxItems}
            answers={answers.items}
            onChange={(itemId, p) => {
              const current = answers.items[itemId] ?? { used: null, rating: null, note: '' };
              patch({ items: { ...answers.items, [itemId]: { ...current, ...p } } });
            }}
          />
          <View style={[styles.card, { marginTop: 18 }]}>
            <Text style={styles.cardTitle}>How we set the stage</Text>
            <Text style={styles.cardHint}>Optional — a quick note on any of these.</Text>
            <MobileField
              autoGrow
              label="The pamphlet"
              value={answers.aroundBox.pamphlet}
              onChangeText={(pamphlet) => patch({ aroundBox: { ...answers.aroundBox, pamphlet: pamphlet.slice(0, 2000) } })}
              maxLength={2000}
            />
            <MobileField
              autoGrow
              label="The instruction cards"
              value={answers.aroundBox.instructions}
              onChangeText={(instructions) => patch({ aroundBox: { ...answers.aroundBox, instructions: instructions.slice(0, 2000) } })}
              maxLength={2000}
            />
            <MobileField
              autoGrow
              label="The box or presentation"
              value={answers.aroundBox.presentation}
              onChangeText={(presentation) => patch({ aroundBox: { ...answers.aroundBox, presentation: presentation.slice(0, 2000) } })}
              maxLength={2000}
            />
          </View>
        </QuestionShell>
      );

    case 'fit':
      return (
        <QuestionShell
          title={
            hasKids
              ? "How well did the box fit your kids' ages and your family?"
              : 'How well did the box fit your household?'
          }
        >
          <DebriefSlider
            value={answers.fit}
            tickLabels={FIT_LABELS}
            onChange={(fit) => patch({ fit })}
            accessibilityLabel="How well the box fit"
          />
        </QuestionShell>
      );

    case 'hitOrMiss':
      return (
        <QuestionShell title="What hit, and what missed?" required sub="Fill in at least one to continue. A sentence is plenty.">
          <MobileField
            area
            label="What worked well? A favorite moment or part of the box."
            value={answers.hit}
            onChangeText={(hit) => patch({ hit: hit.slice(0, 2000) })}
            maxLength={2000}
          />
          <MobileField
            area
            label="What missed, felt like too much, or would you change?"
            value={answers.miss}
            onChangeText={(miss) => patch({ miss: miss.slice(0, 2000) })}
            maxLength={2000}
          />
        </QuestionShell>
      );

    case 'valueAndNps':
      return (
        <QuestionShell title="Value & word of mouth">
          <View style={{ gap: 28 }}>
            <View style={{ gap: 10 }}>
              <Text style={styles.groupLabel}>How likely are you to recommend Grapejuice to another family?</Text>
              <DebriefSlider
                value={answers.nps}
                tickLabels={Array.from({ length: 11 }, (_, i) => `${i}`)}
                endLabels={['Not likely', 'Very likely']}
                onChange={(nps) => patch({ nps })}
                accessibilityLabel="Likelihood to recommend, 0 to 10"
              />
            </View>
            <View style={{ gap: 10 }}>
              <Text style={styles.groupLabel}>How did the price feel for what you got?</Text>
              {isPilot ? (
                <Text style={styles.sub}>Thinking about the box overall, not just the 3 free pilot items.</Text>
              ) : null}
              <DebriefSlider
                value={answers.price}
                tickLabels={PRICE_LABELS}
                onChange={(price) => patch({ price })}
                accessibilityLabel="Price and value"
              />
            </View>
          </View>
        </QuestionShell>
      );

    case 'future': {
      const rows: { key: keyof DebriefAnswers['futureHolidays']; label: string }[] = [
        { key: 'passover', label: 'Passover 2027' },
        { key: 'highHolidays', label: 'High Holidays 2027' },
        { key: 'hanukkah', label: 'Hanukkah 2027' },
      ];
      const setRow = (key: keyof DebriefAnswers['futureHolidays'], value: DebriefChoice | null) => {
        patch({ futureHolidays: { ...answers.futureHolidays, [key]: value } });
      };
      return (
        <QuestionShell title="Would you want a Grapejuice box for…">
          <View style={{ gap: 22, paddingVertical: 16 }}>
            {rows.map((row) => (
              <View key={row.key} style={{ gap: 10, alignItems: 'center' }}>
                <Text style={styles.groupLabel}>{row.label}</Text>
                <View style={styles.compactPillRow}>
                  {(
                    [
                      { id: 'no', label: 'No' },
                      { id: 'maybe', label: 'Maybe' },
                      { id: 'yes', label: 'Yes' },
                    ] as const
                  ).map((opt) => {
                    const on = answers.futureHolidays[row.key] === opt.id;
                    return (
                      <Pressable
                        key={opt.id}
                        accessibilityRole="button"
                        accessibilityLabel={`${row.label}: ${opt.label}`}
                        accessibilityState={{ selected: on }}
                        onPress={() => setRow(row.key, on ? null : opt.id)}
                        style={[styles.compactPill, on && styles.compactPillOn]}
                      >
                        <Text style={[styles.compactPillText, on && styles.compactPillTextOn]}>{opt.label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}
          </View>
        </QuestionShell>
      );
    }

    case 'jewishLife': {
      const jl = answers.jewishLife;
      const patchJl = (p: Partial<DebriefAnswers['jewishLife']>) => patch({ jewishLife: { ...jl, ...p } });
      const frequencyOrder: JewishLifeFrequency[] = ['never', 'rarely', 'sometimes', 'often', 'very_often'];
      const frequencyLabels = ['Never', 'Rarely', 'Sometimes', 'Often', 'Very Often'];
      const frequencyIndex = jl.frequency ? frequencyOrder.indexOf(jl.frequency) : -1;

      const participationOptions: { id: JewishLifeParticipation; label: string }[] = [
        { id: 'formal_personal_cultural', label: 'Formal / Personal / Cultural' },
        { id: 'family_organized', label: 'Family / Organized' },
        { id: 'digital', label: 'Digital Participation' },
        { id: 'none', label: 'No Participation' },
      ];
      const toggleParticipation = (id: JewishLifeParticipation) => {
        const has = jl.participation.includes(id);
        if (id === 'none') {
          patchJl({ participation: has ? [] : ['none'] });
          return;
        }
        const withoutNone = jl.participation.filter((p) => p !== 'none');
        patchJl({
          participation: has ? withoutNone.filter((p) => p !== id) : [...withoutNone, id],
        });
      };

      const statements: { key: 'identifyJewish' | 'regularSynagogue' | 'hebrewDaySchool' | 'dailyLife'; label: string }[] = [
        { key: 'identifyJewish', label: 'I identify as Jewish' },
        { key: 'regularSynagogue', label: 'I regularly attend synagogue' },
        { key: 'hebrewDaySchool', label: 'I have one or more kids in Hebrew day school' },
        { key: 'dailyLife', label: 'Judaism is present in most aspects of my daily life' },
      ];
      const structures: { id: HouseholdStructure; label: string }[] = [
        { id: 'no_kids', label: 'No kids' },
        { id: 'two_parents_same', label: 'Two parents, same cultural/religious background' },
        { id: 'two_parents_different', label: 'Two parents, different cultural/religious backgrounds' },
        { id: 'single_parent', label: 'Single parent' },
        { id: 'co_parenting', label: 'Co-parenting arrangement' },
        { id: 'grandparent_guardian', label: 'Grandparent / Guardian' },
        { id: 'other', label: 'Other' },
      ];

      return (
        <QuestionShell
          title="A bit about your Jewish life & household"
          sub="Helps us understand who we're building for. All optional."
        >
          <View style={styles.card}>
            <View style={{ gap: 12 }}>
              {statements.map((stmt) => (
                <View key={stmt.key} style={styles.yesNoRow}>
                  <Text style={styles.yesNoLabel}>{stmt.label}</Text>
                  <View style={styles.yesNoPills}>
                    {(
                      [
                        { id: true, label: 'Yes' },
                        { id: false, label: 'No' },
                      ] as const
                    ).map((opt) => {
                      const on = jl[stmt.key] === opt.id;
                      return (
                        <Pressable
                          key={opt.label}
                          accessibilityRole="button"
                          accessibilityLabel={`${stmt.label}: ${opt.label}`}
                          accessibilityState={{ selected: on }}
                          onPress={() => patchJl({ [stmt.key]: on ? null : opt.id })}
                          style={[styles.smallPill, on && styles.compactPillOn]}
                        >
                          <Text style={[styles.compactPillText, on && styles.compactPillTextOn]}>{opt.label}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ))}
            </View>
          </View>

          <View style={styles.card}>
            <Text style={styles.jlPrompt}>Our household structure is:</Text>
            {Platform.OS === 'web' ? (
              <View style={styles.selectWrap}>
                <select
                  aria-label="Our household structure"
                  value={jl.householdStructure ?? ''}
                  onChange={(e: { target: { value: string } }) => {
                    const val = (e.target.value || null) as HouseholdStructure | null;
                    patchJl({
                      householdStructure: val,
                      ...(val !== 'other' ? { householdStructureOther: '' } : {}),
                    });
                  }}
                  style={{
                    width: '100%',
                    height: 46,
                    paddingLeft: 14,
                    paddingRight: 36,
                    fontSize: 14.5,
                    color: jl.householdStructure ? m.ink : m.muted,
                    backgroundColor: m.white,
                    border: `1px solid ${m.lineWarm}`,
                    borderRadius: 10,
                    outline: 'none',
                    cursor: 'pointer',
                    fontFamily: 'inherit',
                  }}
                >
                  <option value="">Select household structure...</option>
                  {structures.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </View>
            ) : (
              <View style={{ gap: 8 }}>
                {structures.map((opt) => {
                  const on = jl.householdStructure === opt.id;
                  return (
                    <Pressable
                      key={opt.id}
                      accessibilityRole="radio"
                      accessibilityLabel={opt.label}
                      accessibilityState={{ selected: on }}
                      onPress={() =>
                        patchJl({
                          householdStructure: on ? null : opt.id,
                          ...(opt.id !== 'other' ? { householdStructureOther: '' } : {}),
                        })
                      }
                      style={[styles.choiceRow, on && styles.choiceRowOn]}
                    >
                      <Text style={[styles.choiceRowText, on && styles.choiceRowTextOn]}>{opt.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
            {jl.householdStructure === 'other' ? (
              <MobileField
                label="Please describe (optional)"
                value={jl.householdStructureOther}
                onChangeText={(householdStructureOther) =>
                  patchJl({ householdStructureOther: householdStructureOther.slice(0, 300) })
                }
                maxLength={300}
              />
            ) : null}
          </View>

          <View style={styles.card}>
            <Text style={styles.jlPrompt}>
              Thinking specifically about being Jewish, how connected do you feel to other Jewish people, or to Jewish communities in any form, if at all?
            </Text>
            <DebriefSlider
              value={jl.connectedness}
              min={0}
              max={10}
              decimals={0}
              tickLabels={Array.from({ length: 11 }, (_, i) => `${i}`)}
              endLabels={['Not connected at all', 'Very connected']}
              onChange={(connectedness) => patchJl({ connectedness })}
              accessibilityLabel="Connectedness to Jewish people or communities, 0 to 10"
            />
          </View>

          <View style={styles.card}>
            <Text style={styles.jlPrompt}>
              Thinking about your Jewish life today, how often do you take part in anything that feels Jewish to you—whether formal, informal, personal, social, or digital?
            </Text>
            <DebriefSlider
              value={frequencyIndex >= 0 ? frequencyIndex : null}
              min={0}
              max={4}
              decimals={0}
              tickLabels={frequencyLabels}
              onChange={(idx) => {
                const chosen = frequencyOrder[Math.round(idx)];
                if (chosen) patchJl({ frequency: chosen });
              }}
              accessibilityLabel="How often you take part in anything that feels Jewish, from never to very often"
            />
          </View>

          <View style={styles.card}>
            <Text style={styles.jlPrompt}>
              Which of the following, if any, are a regular or recurring part of your Jewish life today (rather than once-off or occasional)?
            </Text>
            <View style={styles.chips}>
              {participationOptions.map((opt) => {
                const on = jl.participation.includes(opt.id);
                return (
                  <Pressable
                    key={opt.id}
                    accessibilityRole="button"
                    accessibilityLabel={opt.label}
                    accessibilityState={{ selected: on }}
                    onPress={() => toggleParticipation(opt.id)}
                    style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && { opacity: 0.85 }]}
                  >
                    <Text style={[styles.chipText, on && styles.chipTextOn]}>{opt.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </QuestionShell>
      );
    }

    case 'optIns':
      return (
        <QuestionShell title="Two quick last things" sub="Both are optional.">
          <View style={styles.card}>
            <Text style={styles.cardTitle}>
              Would you be open to a quick 15-minute chat if we decide to reach out with a few follow-up questions?
            </Text>
            <Text style={styles.cardHint}>No commitment. We would only ever ask.</Text>
            <View style={styles.compactPillRow}>
              {(
                [
                  { id: false, label: 'No thanks' },
                  { id: true, label: 'Open to it' },
                ] as const
              ).map((opt) => {
                const on = answers.chatOpen === opt.id;
                return (
                  <Pressable
                    key={opt.label}
                    accessibilityRole="button"
                    accessibilityLabel={opt.label}
                    accessibilityState={{ selected: on }}
                    onPress={() => patch({ chatOpen: on ? null : opt.id })}
                    style={[styles.compactPill, on && styles.compactPillOn]}
                  >
                    <Text style={[styles.compactPillText, on && styles.compactPillTextOn]}>{opt.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Can we share a quote from your feedback as a testimonial on our site?</Text>
            <View style={[styles.compactPillRow, { flexWrap: 'wrap' }]}>
              {(
                [
                  { id: 'private', label: 'No' },
                  { id: 'anonymous', label: 'Yes, anonymously' },
                  { id: 'first_name', label: 'Yes, first name ok' },
                ] as const
              ).map((opt) => {
                const on = answers.quote === opt.id;
                return (
                  <Pressable
                    key={opt.id}
                    accessibilityRole="button"
                    accessibilityLabel={opt.label}
                    accessibilityState={{ selected: on }}
                    onPress={() => patch({ quote: on ? null : opt.id })}
                    style={[styles.compactPill, on && styles.compactPillOn]}
                  >
                    <Text style={[styles.compactPillText, on && styles.compactPillTextOn]}>{opt.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </QuestionShell>
      );

    default:
      return null;
  }
}

/** Title + optional subcopy above each question's inputs. */
function QuestionShell({ title, required, sub, children }: { title: React.ReactNode; required?: boolean; sub?: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 20 }}>
      <View style={{ gap: 8 }}>
        <Text style={styles.title} accessibilityRole="header">
          {title}
          {required ? <Text style={styles.requiredMark}> *</Text> : null}
        </Text>
        {sub ? <Text style={styles.sub}>{sub}</Text> : null}
      </View>
      <View>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: 24,
    lineHeight: 30,
    letterSpacing: -0.4,
    color: m.ink,
    textAlign: 'center',
    ...mFont(500),
    ...(Platform.OS === 'web' ? ({ textWrap: 'balance' } as object) : null),
  },
  requiredMark: { color: '#DC2626' },
  underline: { textDecorationLine: 'underline' },
  sub: { fontSize: 15, lineHeight: 22, color: m.muted, textAlign: 'center', ...mFont(300) },
  compactPillRow: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  compactPill: {
    height: 34,
    paddingHorizontal: 16,
    borderRadius: mRadius.pill,
    borderWidth: 1,
    borderColor: m.gold,
    backgroundColor: m.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactPillOn: { backgroundColor: m.ink, borderColor: m.ink },
  compactPillText: { fontSize: 13.5, lineHeight: 18, color: m.ink, ...mFont(400) },
  compactPillTextOn: { color: m.white, ...mFont(500) },
  groupLabel: { fontSize: 14, lineHeight: 19, color: m.body, textAlign: 'center', ...mFont(500) },
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginBottom: 12 },
  chip: {
    minHeight: 34,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: mRadius.pill,
    borderWidth: 1,
    borderColor: m.gold,
    backgroundColor: m.white,
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: m.ink, borderColor: m.ink },
  chipText: { fontSize: 13.5, lineHeight: 18, color: m.ink, ...mFont(400) },
  chipTextOn: { color: m.white, ...mFont(500) },
  card: {
    backgroundColor: m.white,
    borderWidth: 1,
    borderColor: m.lineWarm,
    borderRadius: mRadius.lg,
    padding: 16,
    gap: 12,
    marginBottom: 14,
  },
  cardTitle: { fontSize: 16, lineHeight: 22, color: m.ink, textAlign: 'center', ...mFont(500) },
  jlPrompt: {
    fontSize: 14,
    lineHeight: 20,
    color: m.ink,
    textAlign: 'center',
    ...mFont(500),
    ...(Platform.OS === 'web' ? ({ textWrap: 'balance' } as object) : null),
  },
  selectWrap: { width: '100%' },
  cardHint: { fontSize: 13, lineHeight: 18, color: m.muted, marginTop: -6, textAlign: 'center', ...mFont(400) },
  yesNoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 4,
  },
  yesNoLabel: { flex: 1, fontSize: 14.5, lineHeight: 20, color: m.ink, ...mFont(400) },
  yesNoPills: { flexDirection: 'row', gap: 6 },
  smallPill: {
    height: 32,
    paddingHorizontal: 14,
    borderRadius: mRadius.pill,
    borderWidth: 1,
    borderColor: m.gold,
    backgroundColor: m.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceRow: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: mRadius.md,
    borderWidth: 1,
    borderColor: m.lineWarm,
    backgroundColor: m.white,
  },
  choiceRowOn: { backgroundColor: m.ink, borderColor: m.ink },
  choiceRowText: { fontSize: 14.5, lineHeight: 20, color: m.ink, textAlign: 'center', ...mFont(400) },
  choiceRowTextOn: { color: m.white, ...mFont(500) },
});
