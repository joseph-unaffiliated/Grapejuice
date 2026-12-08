import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { m, mFont, mRadius } from '../../components/mobile/mobileTheme';

/** Segmented control: one pill per option, tap the active one again to clear it. */
export function DebriefSegment<T extends string | boolean>({
  options,
  value,
  onChange,
  accessibilityPrefix,
}: {
  options: { id: T; label: string }[];
  value: T | null;
  onChange: (v: T | null) => void;
  accessibilityPrefix: string;
}) {
  return (
    <View style={styles.segment}>
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <Pressable
            key={String(opt.id)}
            accessibilityRole="button"
            accessibilityLabel={`${opt.label}, ${accessibilityPrefix}`}
            accessibilityState={{ selected: active }}
            onPress={() => onChange(active ? null : opt.id)}
            style={({ pressed }) => [styles.segmentItem, active && styles.segmentItemOn, pressed && { opacity: 0.8 }]}
          >
            <Text style={[styles.segmentText, active && styles.segmentTextOn]}>{opt.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Stacked single-choice rows for longer labels. Tapping the selected row again clears it. */
export function DebriefOptionList<T extends string | boolean>({
  options,
  value,
  onChange,
}: {
  options: { id: T; label: string; hint?: string }[];
  value: T | null;
  onChange: (v: T | null) => void;
}) {
  return (
    <View style={{ gap: 8 }}>
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <Pressable
            key={String(opt.id)}
            accessibilityRole="radio"
            accessibilityLabel={opt.label}
            accessibilityState={{ checked: active }}
            onPress={() => onChange(active ? null : opt.id)}
            style={({ pressed }) => [styles.option, active && styles.optionOn, pressed && { opacity: 0.85 }]}
          >
            <View style={[styles.radio, active && styles.radioOn]}>
              {active ? <View style={styles.radioDot} /> : null}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.optionText, active && styles.optionTextOn]}>{opt.label}</Text>
              {opt.hint ? <Text style={styles.optionHint}>{opt.hint}</Text> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  segment: {
    flexDirection: 'row',
    backgroundColor: m.beige,
    borderRadius: mRadius.pill,
    padding: 3,
  },
  segmentItem: { flex: 1, minHeight: 40, borderRadius: mRadius.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  segmentItemOn: { backgroundColor: m.ink },
  segmentText: { fontSize: 15, lineHeight: 20, color: m.body, textAlign: 'center', ...mFont(400) },
  segmentTextOn: { color: m.white, ...mFont(500) },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 52,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: mRadius.md,
    borderWidth: 1,
    borderColor: m.lineWarm,
    backgroundColor: m.white,
  },
  optionOn: { borderColor: m.goldDark, borderWidth: 2, paddingHorizontal: 13, paddingVertical: 11 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: m.gold, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: m.goldDark },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: m.goldDark },
  optionText: { fontSize: 16, lineHeight: 21, color: m.ink, ...mFont(400) },
  optionTextOn: { ...mFont(500) },
  optionHint: { fontSize: 13, lineHeight: 18, color: m.muted, marginTop: 2, ...mFont(400) },
});
