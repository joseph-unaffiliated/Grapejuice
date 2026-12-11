import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { m, mFont } from '../../components/mobile/mobileTheme';

type Props = {
  value: number | null;
  /** Value range. Defaults to 0–100 for opinion scales; nights use 0–8. */
  min?: number;
  max?: number;
  /** Decimal places to keep when dropping anywhere along the track (0 for 0–100, 1 for 0–8 nights). */
  decimals?: number;
  /** Tick captions spaced evenly along the track. */
  tickLabels: string[];
  /** Small captions under the track ends, e.g. "Not likely" / "Very likely". */
  endLabels?: [string, string];
  onChange: (v: number) => void;
  accessibilityLabel: string;
};

const THUMB = 28;
const TRACK_HEIGHT = 8;

/**
 * Continuous slider. Drag or click anywhere on the track, or click a tick label below.
 * Before the first interaction the thumb sits in the middle, greyed out, so the control is obvious
 * while still distinguishing an unanswered question from a real answer.
 */
export function DebriefSlider({
  value,
  min = 0,
  max = 100,
  decimals = 0,
  tickLabels,
  endLabels,
  onChange,
  accessibilityLabel,
}: Props) {
  const count = tickLabels.length;
  const [width, setWidth] = useState(0);
  const widthRef = useRef(0);
  const trackRef = useRef<View>(null);
  const startX = useRef(0);
  const valueRef = useRef<number | null>(value);
  valueRef.current = value;

  const roundValue = (raw: number) => {
    const clamped = Math.min(max, Math.max(min, raw));
    if (decimals <= 0) return Math.round(clamped);
    const factor = 10 ** decimals;
    return Math.round(clamped * factor) / factor;
  };

  const valueForX = (x: number, w: number) => {
    if (w <= 0) return null;
    const ratio = Math.min(1, Math.max(0, x / w));
    return roundValue(min + ratio * (max - min));
  };

  const commit = (next: number) => {
    if (next !== valueRef.current) onChange(next);
    valueRef.current = next;
  };

  /** Exact X relative to the track on web (avoids child-target locationX glitches). */
  const trackXFromEvent = (pageX: number | undefined, locationX: number): { x: number; w: number } => {
    if (Platform.OS === 'web' && typeof pageX === 'number') {
      const el = trackRef.current as unknown as { getBoundingClientRect?: () => DOMRect } | null;
      const rect = el?.getBoundingClientRect?.();
      if (rect && rect.width > 0) {
        const scrollX = typeof window !== 'undefined' ? window.scrollX : 0;
        return { x: pageX - scrollX - rect.left, w: rect.width };
      }
    }
    return { x: locationX, w: widthRef.current };
  };

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (evt) => {
          const { x, w } = trackXFromEvent(evt.nativeEvent.pageX, evt.nativeEvent.locationX);
          startX.current = x;
          const next = valueForX(x, w);
          if (next != null) commit(next);
        },
        onPanResponderMove: (evt, g) => {
          if (Platform.OS === 'web' && typeof evt.nativeEvent.pageX === 'number') {
            const { x, w } = trackXFromEvent(evt.nativeEvent.pageX, evt.nativeEvent.locationX);
            const next = valueForX(x, w);
            if (next != null) commit(next);
            return;
          }
          const next = valueForX(startX.current + g.dx, widthRef.current);
          if (next != null) commit(next);
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [min, max, decimals, onChange]
  );

  const answered = value != null;
  const ratio = answered ? Math.min(1, Math.max(0, (value - min) / Math.max(1e-6, max - min))) : 0.5;
  const thumbLeft = ratio * width;

  const bump = (delta: number) => {
    const step = decimals > 0 ? 0.5 : Math.max(1, Math.round((max - min) / Math.max(1, count - 1)));
    const current = valueRef.current;
    const base = current ?? (min + max) / 2;
    const next = roundValue(base + delta * step);
    if (next !== current) onChange(next);
  };

  const numericTicks = tickLabels.every((l) => l.length <= 2);
  const edgePad = numericTicks ? 14 : 38;

  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ text: answered ? `${value}` : 'Not answered' }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => bump(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      style={[styles.wrap, { paddingHorizontal: edgePad }]}
    >
      <View
        ref={trackRef}
        style={[styles.touchArea, Platform.OS === 'web' && ({ cursor: 'pointer', userSelect: 'none' } as never)]}
        onLayout={(e) => {
          widthRef.current = e.nativeEvent.layout.width;
          setWidth(e.nativeEvent.layout.width);
        }}
        {...responder.panHandlers}
      >
        <View pointerEvents="none" style={styles.track} />
        {answered && width > 0 ? <View pointerEvents="none" style={[styles.fill, { width: Math.max(0, thumbLeft) }]} /> : null}
        {width > 0
          ? tickLabels.map((label, i) => {
              const tickRatio = count <= 1 ? 0 : i / (count - 1);
              const x = tickRatio * width;
              const tickVal = roundValue(min + tickRatio * (max - min));
              const filled = answered && value >= tickVal - 1e-6;
              return (
                <View key={`${label}-${i}`} pointerEvents="none" style={[styles.tick, { left: x - 4 }]}>
                  <View style={[styles.tickDot, filled && styles.tickDotOn]} />
                </View>
              );
            })
          : null}
        {width > 0 ? (
          <View
            pointerEvents="none"
            style={[
              styles.thumb,
              !answered && styles.thumbIdle,
              { left: Math.min(width, Math.max(0, thumbLeft)) - THUMB / 2 },
            ]}
          />
        ) : null}
      </View>

      <View style={[styles.labelRow, numericTicks && styles.labelRowShort]}>
        {width > 0
          ? tickLabels.map((label, i) => {
              const tickRatio = count <= 1 ? 0 : i / (count - 1);
              const x = tickRatio * width;
              const tickVal = roundValue(min + tickRatio * (max - min));
              const active = answered && Math.abs(value - tickVal) < (max - min) / Math.max(2, (count - 1) * 2);

              const slotW = numericTicks ? 28 : Math.min(76, Math.max(58, width / Math.max(1, count - 1)));
              return (
                <Pressable
                  key={`${label}-${i}`}
                  accessibilityRole="button"
                  accessibilityLabel={label}
                  onPress={() => commit(tickVal)}
                  style={[styles.tickLabelAbs, { left: x - slotW / 2, width: slotW }]}
                >
                  <Text style={[styles.tickLabel, { textAlign: 'center' }, active && styles.tickLabelOn]}>{label}</Text>
                </Pressable>
              );
            })
          : null}
      </View>

      {/* Reserved height so the layout doesn't jump when the first answer lands. */}
      <View style={styles.idleRow}>
        <Text style={[styles.idleHint, answered && styles.idleHintHidden]}>
          Tap the scale to answer
        </Text>
      </View>

      {endLabels ? (
        <View style={styles.endRow}>
          <Text style={styles.endText}>{endLabels[0]}</Text>
          <Text style={styles.endText}>{endLabels[1]}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%' },
  touchArea: { height: 44, justifyContent: 'center' },
  track: { position: 'absolute', left: 0, right: 0, height: TRACK_HEIGHT, borderRadius: TRACK_HEIGHT / 2, backgroundColor: m.lineWarm },
  fill: { position: 'absolute', left: 0, height: TRACK_HEIGHT, borderRadius: TRACK_HEIGHT / 2, backgroundColor: m.goldDark },
  thumb: {
    position: 'absolute',
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    backgroundColor: m.white,
    borderWidth: 3,
    borderColor: m.goldDark,
    top: 44 / 2 - THUMB / 2,
  },
  thumbIdle: {
    backgroundColor: '#F3F4F6',
    borderColor: '#C4C9D0',
  },
  tick: { position: 'absolute', top: 44 / 2 - 4, width: 8, height: 8, alignItems: 'center', justifyContent: 'center' },
  tickDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: m.gold, borderWidth: 1, borderColor: m.white },
  tickDotOn: { backgroundColor: m.white, borderColor: m.goldDark },
  labelRow: { position: 'relative', height: 36, marginTop: 6 },
  labelRowShort: { height: 22 },
  tickLabel: { fontSize: 11.5, lineHeight: 14, color: m.muted, ...mFont(400) },
  tickLabelAbs: { position: 'absolute', top: 0 },
  tickLabelOn: { color: m.ink, ...mFont(500) },
  idleRow: { height: 18, marginTop: 4, alignItems: 'center', justifyContent: 'center' },
  idleHint: { fontSize: 12, lineHeight: 16, color: m.goldDark, ...mFont(500) },
  idleHintHidden: { opacity: 0 },
  endRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  endText: { fontSize: 12.5, color: m.muted, ...mFont(400) },
});
