import React, { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GrapejuiceBrandMark } from '../brand/GrapejuiceBrandMark';
import { isStorefrontRavOpenable, openStorefrontRav } from '../storefront/storefrontRavContext';
import { useStorefrontHomeMode } from '../../hooks/useStorefrontHomeMode';
import { getHanukkahConfig, peekHanukkahConfig } from '../../services/firestore/config';
import type { MainStackParamList } from '../../navigation/types';
import { m, mFont, mGutter } from './mobileTheme';

type Nav = StackNavigationProp<MainStackParamList>;
type Link = { label: string; onPress: () => void };

/**
 * Grows inside a phone ScrollView so a short page pins the footer to the
 * viewport bottom (empty space above the footer). Long pages leave it at 0.
 */
export function MobileFooterSpacer() {
  return <View style={styles.spacer} collapsable={false} />;
}

/** Site footer pulled to the screen edges when the scroll content is horizontally padded. */
export function MobileFooterBleed({ inset = 0 }: { inset?: number }) {
  return (
    <View style={inset ? { marginHorizontal: -inset } : undefined}>
      <MobileFooter />
    </View>
  );
}

/** contentContainerStyle for a phone scroll that pins MobileFooter on short pages. */
export const mobileFooterScrollStyle = {
  flexGrow: 1,
  flexDirection: 'column' as const,
  ...(Platform.OS === 'web' ? { minHeight: '100%' as const } : null),
};

/** Space above MobileFooterBleed so CTAs / lists don't sit tight on the ink footer. */
export const MOBILE_FOOTER_TOP_GAP = 32;

/** The phone site footer: mark and tagline, then Shop, Company and Contact columns on ink. */
export function MobileFooter() {
  const navigation = useNavigation<Nav>();
  const insets = useSafeAreaInsets();
  const [lockAt, setLockAt] = useState<string | null>(() => peekHanukkahConfig()?.lockAt ?? null);
  const [startsOn, setStartsOn] = useState<string | null>(
    () => peekHanukkahConfig()?.startsOn ?? null
  );
  const shopMode = useStorefrontHomeMode(lockAt, startsOn) === 'shop';
  useEffect(() => {
    let cancelled = false;
    void getHanukkahConfig().then((config) => {
      if (cancelled) return;
      setLockAt(config.lockAt);
      setStartsOn(config.startsOn);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  const category = (slug: string) => () => navigation.navigate('StorefrontCategory', { category: slug });
  const columns: { heading: string; links: Link[] }[] = [
    {
      heading: shopMode ? 'Browse' : 'Shop',
      links: [
        { label: shopMode ? 'All Hanukkah' : 'Shop all', onPress: category('collection') },
        { label: 'Menorahs', onPress: category('menorahs') },
        { label: 'Candles', onPress: category('candles') },
        { label: 'Stuffies', onPress: category('stuffies') },
        { label: 'Books', onPress: category('books') },
      ],
    },
    {
      heading: 'Company',
      links: [
        { label: 'Our story', onPress: () => navigation.navigate('StorefrontOurStory') },
        ...(!shopMode
          ? [{ label: 'Send a gift', onPress: () => navigation.navigate('GiftLanding') }]
          : []),
        { label: 'Account', onPress: () => navigation.navigate('MainTabs', { screen: 'Account' }) },
        { label: 'Terms', onPress: () => navigation.navigate('StorefrontTerms') },
        { label: 'Privacy', onPress: () => navigation.navigate('StorefrontPrivacy') },
      ],
    },
    {
      heading: 'Contact',
      links: [
        {
          label: 'Ask Rav',
          onPress: () => {
            if (isStorefrontRavOpenable()) return openStorefrontRav();
            navigation.navigate('MainTabs', { screen: 'Rav', params: { view: 'welcome' } });
          },
        },
        { label: 'hello@grapejuice.co', onPress: () => void Linking.openURL('mailto:hello@grapejuice.co') },
        { label: 'Instagram', onPress: () => void Linking.openURL('https://www.instagram.com/grapejuice_co') },
      ],
    },
  ];
  return (
    <View style={[styles.root, { paddingBottom: 104 + insets.bottom }]} role="contentinfo">
      <View style={styles.top}>
        <GrapejuiceBrandMark markOnly width={24} height={24} color={m.gold} decorative />
      </View>
      <View style={styles.cols}>
        {columns.map((col) => (
          <View key={col.heading} style={[styles.col, COL_MIN_CONTENT]}>
            <Text style={styles.heading}>{col.heading}</Text>
            {col.links.map((l) => (
              <Pressable key={l.label} onPress={l.onPress} accessibilityRole="link" hitSlop={4}>
                <Text style={styles.link}>
                  {l.label}
                </Text>
              </Pressable>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

/** Like the mockup's 1fr grid: a column never shrinks below its longest link (the email). */
const COL_MIN_CONTENT = (Platform.OS === 'web' ? { minWidth: 'auto' } : {}) as object;

const styles = StyleSheet.create({
  spacer: {
    flexGrow: 1,
    flexShrink: 0,
    flexBasis: 0,
    minHeight: 0,
  },
  root: {
    backgroundColor: m.ink,
    paddingHorizontal: mGutter,
    paddingTop: 32,
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 2px 0 0 #111827', marginBottom: -1 } as object) : null),
  },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 24 },
  cols: { flexDirection: 'row', gap: 12 },
  col: { flex: 1, gap: 10 },
  heading: { fontSize: 13.5, color: m.white, marginBottom: 2, ...mFont(500) },
  link: { fontSize: 13.5, color: '#C9C9C9', ...mFont(400) },
});
