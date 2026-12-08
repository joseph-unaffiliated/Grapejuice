import React, { forwardRef, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import { m, mFont } from './mobileTheme';

type Props = Omit<TextInputProps, 'style'> & {
  label: string;
  hint?: string | null;
  error?: string | null;
  /** Taller box for notes (starts at 68px, expands up to 240px). */
  area?: boolean;
  /** Single-line height (50px) that wraps and expands one line at a time up to 140px. */
  autoGrow?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** The mockups' field: muted label, 50px box with a gold edge (soft once filled, dark while typing). */
export const MobileField = forwardRef<TextInput, Props>(function MobileField({ label, hint, error, area, autoGrow, style, onFocus, onBlur, onContentSizeChange, value, ...input }, ref) {
  const [focused, setFocused] = useState(false);
  const innerRef = useRef<TextInput | null>(null);
  const minH = area ? 68 : 50;
  const maxH = area ? 240 : 140;
  const grows = Boolean(area || autoGrow);
  const [boxHeight, setBoxHeight] = useState(minH);
  const filled = typeof value === 'string' && value.length > 0;

  // On web, measure textarea scrollHeight cleanly without feedback-looping height.
  useEffect(() => {
    if (Platform.OS !== 'web' || !grows) return;
    const el = innerRef.current as unknown as HTMLTextAreaElement | null;
    if (!el || typeof el.scrollHeight !== 'number') return;
    if (!filled) {
      setBoxHeight(minH);
      return;
    }
    const prev = el.style.height;
    el.style.height = '0px';
    const next = Math.max(minH, Math.min(maxH, el.scrollHeight + 2));
    el.style.height = prev;
    setBoxHeight(next);
  }, [value, filled, grows, minH, maxH]);

  const setRefs = (node: TextInput | null) => {
    innerRef.current = node;
    if (typeof ref === 'function') ref(node);
    else if (ref) (ref as React.MutableRefObject<TextInput | null>).current = node;
  };

  return (
    <View style={[styles.wrap, style]}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        ref={setRefs}
        value={value}
        placeholderTextColor="#9CA3AF"
        accessibilityLabel={input.accessibilityLabel ?? label}
        multiline={grows}
        textAlignVertical={area ? 'top' : 'center'}
        {...input}
        onContentSizeChange={(e) => {
          if (Platform.OS !== 'web' && grows) {
            const h = Math.ceil(e.nativeEvent.contentSize.height) + 20;
            setBoxHeight(Math.max(minH, Math.min(maxH, h)));
          }
          onContentSizeChange?.(e);
        }}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          styles.input,
          area && styles.area,
          autoGrow && styles.autoGrow,
          grows && { height: filled ? boxHeight : minH },
          Platform.OS === 'web' && grows && ({ overflowY: boxHeight >= maxH ? 'auto' : 'hidden' } as never),
          filled && !focused && styles.done,
          focused && styles.focus,
          error ? styles.errorBox : null,
        ]}
      />
      {error ? <Text style={styles.error}>{error}</Text> : hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { marginBottom: 12 },
  label: { fontSize: 12.5, color: m.muted, marginBottom: 6, ...mFont(400) },
  input: { height: 50, borderWidth: 1, borderColor: m.gold, borderRadius: 12, paddingHorizontal: 14, fontSize: 16, color: m.ink, backgroundColor: m.white, ...mFont(400) },
  area: { height: 68, paddingTop: 12, lineHeight: 22 },
  autoGrow: { paddingTop: 13, paddingBottom: 13, lineHeight: 22 },
  done: { borderColor: m.lineWarm },
  focus: { borderWidth: 2, borderColor: m.goldDark, paddingHorizontal: 13 },
  errorBox: { borderColor: m.warn },
  hint: { fontSize: 12.5, color: m.muted, marginTop: 6, lineHeight: 17, ...mFont(400) },
  error: { fontSize: 12.5, color: m.warn, marginTop: 6, lineHeight: 17, ...mFont(400) },
});
