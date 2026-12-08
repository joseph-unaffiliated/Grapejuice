import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { m, mFont, mRadius } from '../../components/mobile/mobileTheme';
import type { DebriefBoxItem } from '../../services/debrief/debriefApi';
import type { DebriefItemAnswer } from './debriefAnswers';
import { DebriefSlider } from './DebriefSlider';

type Props = {
  items: DebriefBoxItem[];
  answers: Record<string, DebriefItemAnswer>;
  onChange: (itemId: string, patch: Partial<DebriefItemAnswer>) => void;
};

const BLANK: DebriefItemAnswer = { used: null, rating: null, note: '' };

/**
 * Q5. Compact per-item check: small Unused/Used toggle on the top row, Disliked–Loved slider below,
 * and an optional note link that opens only when tapped.
 */
export function DebriefBoxItemsStep({ items, answers, onChange }: Props) {
  return (
    <View style={{ gap: 10 }}>
      {items.map((item) => (
        <ItemCard
          key={item.itemId}
          item={item}
          answer={answers[item.itemId] ?? BLANK}
          onChange={(patch) => onChange(item.itemId, patch)}
        />
      ))}
    </View>
  );
}

function ItemCard({
  item,
  answer,
  onChange,
}: {
  item: DebriefBoxItem;
  answer: DebriefItemAnswer;
  onChange: (patch: Partial<DebriefItemAnswer>) => void;
}) {
  const [noteOpen, setNoteOpen] = useState(answer.note.length > 0);
  const toggleUsed = (next: boolean) => onChange({ used: answer.used === next ? null : next });

  return (
    <View style={styles.card} accessibilityLabel={`Box item: ${item.title}`}>
      <View style={styles.head}>
        {item.imageUrl ? (
          <Image source={{ uri: item.imageUrl }} style={styles.photo} resizeMode="cover" accessibilityIgnoresInvertColors />
        ) : (
          <View style={[styles.photo, styles.photoFallback]} />
        )}
        <View style={styles.headText}>
          <Text style={styles.title} numberOfLines={2}>
            {item.title}
          </Text>
          {item.pilot ? (
            <View style={styles.pilotBadge}>
              <Text style={styles.pilotText}>Pilot pick</Text>
            </View>
          ) : null}
        </View>
        <View style={styles.usedRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${item.title}: Unused`}
            accessibilityState={{ selected: answer.used === false }}
            onPress={() => toggleUsed(false)}
            style={[styles.usedPill, answer.used === false && styles.usedPillOn]}
          >
            <Text style={[styles.usedText, answer.used === false && styles.usedTextOn]}>Unused</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${item.title}: Used`}
            accessibilityState={{ selected: answer.used === true }}
            onPress={() => toggleUsed(true)}
            style={[styles.usedPill, answer.used === true && styles.usedPillOn]}
          >
            <Text style={[styles.usedText, answer.used === true && styles.usedTextOn]}>Used</Text>
          </Pressable>
        </View>
      </View>

      <View style={styles.sliderWrap}>
        <DebriefSlider
          value={answer.rating}
          tickLabels={['Disliked', 'Loved']}
          onChange={(rating) => onChange({ rating })}
          accessibilityLabel={`How ${item.title} landed, from disliked to loved`}
        />
      </View>

      {noteOpen ? (
        <TextInput
          value={answer.note}
          onChangeText={(note) => onChange({ note: note.slice(0, 2000) })}
          accessibilityLabel={`Note about ${item.title}`}
          placeholder="Quick note (optional)"
          placeholderTextColor={m.muted}
          multiline
          style={styles.note}
          maxLength={2000}
        />
      ) : (
        <Pressable onPress={() => setNoteOpen(true)} accessibilityRole="button" style={styles.noteLink} hitSlop={6}>
          <Text style={styles.noteLinkText}>+ Add a note</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: m.white,
    borderWidth: 1,
    borderColor: m.lineWarm,
    borderRadius: mRadius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 6,
  },
  head: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  headText: { flex: 1, gap: 4 },
  photo: { width: 40, height: 40, borderRadius: mRadius.sm, backgroundColor: m.img },
  photoFallback: { backgroundColor: m.beige },
  title: { fontSize: 15, lineHeight: 20, color: m.ink, ...mFont(500) },
  pilotBadge: {
    alignSelf: 'flex-start',
    backgroundColor: m.beige,
    borderRadius: mRadius.pill,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  pilotText: { fontSize: 11, lineHeight: 14, color: m.goldDark, ...mFont(500) },
  usedRow: { flexDirection: 'row', gap: 6 },
  usedPill: {
    height: 30,
    paddingHorizontal: 11,
    borderRadius: mRadius.pill,
    borderWidth: 1,
    borderColor: m.gold,
    backgroundColor: m.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  usedPillOn: { backgroundColor: m.ink, borderColor: m.ink },
  usedText: { fontSize: 12.5, lineHeight: 16, color: m.ink, ...mFont(400) },
  usedTextOn: { color: m.white, ...mFont(500) },
  sliderWrap: { paddingHorizontal: 4, marginTop: 2 },
  noteLink: { alignSelf: 'flex-start', paddingVertical: 2 },
  noteLinkText: { fontSize: 12.5, lineHeight: 16, color: m.goldDark, ...mFont(500) },
  note: {
    minHeight: 36,
    borderWidth: 1,
    borderColor: m.gold,
    borderRadius: mRadius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 14,
    color: m.ink,
    ...mFont(400),
  },
});
