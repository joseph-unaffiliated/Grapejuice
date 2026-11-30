import React, { useEffect, useMemo, useState } from 'react';
import { Platform, View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { BrandLoadingMark } from '../brand/BrandLoadingMark';
import { STOREFRONT_HOME_AISLE_CARDS } from '../../constants/landingAudiences';
import { excludeBooks, itemsForStorefrontRail } from '../../constants/storefrontCategories';
import { filterCatalogByTag } from '../../constants/catalogCuration';
import { PRE_REGISTERED_CTA_LABEL } from '../../constants/pilotHolidays';
import {
  borderRadius,
  MOBILE_GUTTER,
  semanticColors,
  spacing,
  typeface,
  typography,
} from '../../constants/theme';
import { useLayoutBreakpoint } from '../../hooks/useLayoutBreakpoint';
import { useCatalogAvailabilityMap } from '../../hooks/useCatalogAvailabilityMap';
import { useWishlist } from '../../hooks/useWishlist';
import { useStorefrontHomeMode } from '../../hooks/useStorefrontHomeMode';
import { getHanukkahConfig, peekHanukkahConfig } from '../../services/firestore/config';
import { allShopBuyableItems, buildShopRail } from '../../services/catalog/shopMerch';
import { shopCommerceOpen } from '../../hooks/useStorefrontHomeMode';
import type { CatalogItem } from '../../types/pilot';
import { StorefrontCategoryRail } from './StorefrontCategoryRail';
import { StorefrontProductGrid } from './StorefrontProductGrid';

type Props = {
  /** Required for the `home` variant (Top Picks). */
  items?: CatalogItem[];
  loading?: boolean;
  onCategory: (category: string) => void;
  /** Drop the first header's top padding when a section above already spaces it. */
  flushTop?: boolean;
  /** `aisles` = category rail only, under a smaller "Browse all Products" header on every breakpoint. */
  variant?: 'home' | 'aisles';
  /** Season-closed: omit the aisle rail (home places it later). */
  hideAisles?: boolean;
  /** Override the products section subtitle (pass `null` to hide). */
  productsSubtitle?: string | null;
  /** Season-closed: hero-style Passover CTA under the closed headline. */
  onPassoverRegister?: () => void;
  passoverRegistered?: boolean;
};

const EMPTY_ITEMS: CatalogItem[] = [];

/** Home "Top Picks" products + "Browse by Aisle" category rail. */
export function StorefrontTopPicksAisles({
  items = EMPTY_ITEMS,
  loading = false,
  onCategory,
  flushTop,
  variant = 'home',
  hideAisles = false,
  productsSubtitle,
  onPassoverRegister,
  passoverRegistered = false,
}: Props) {
  const { isCompact: compact } = useLayoutBreakpoint();
  const { byId: availability } = useCatalogAvailabilityMap();
  const { ids: favoriteIds } = useWishlist();
  const [lockAt, setLockAt] = useState<string | null>(() => peekHanukkahConfig()?.lockAt ?? null);
  const [startsOn, setStartsOn] = useState<string | null>(
    () => peekHanukkahConfig()?.startsOn ?? null
  );
  const homeMode = useStorefrontHomeMode(lockAt, startsOn);
  const shopMode = homeMode === 'shop';
  const commerceOpen = shopCommerceOpen(homeMode);
  const railLimit = compact ? 24 : 6;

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
  const gridLimit = compact ? 24 : 3;
  const gridLayout = compact ? 'rail' : 'grid';

  const loved = useMemo(() => {
    if (shopMode) {
      // Season-closed browse: keep sold-out SKUs so the product section doesn’t
      // vanish after availability loads (buildShopRail hides thin in-stock rails).
      if (!commerceOpen) {
        return allShopBuyableItems(items, availability, favoriteIds).slice(0, railLimit);
      }
      return buildShopRail(items, availability, favoriteIds, true, railLimit);
    }
    const nonBooks = excludeBooks(items);
    const tagged = filterCatalogByTag(nonBooks, 'collection');
    const fallback = tagged.length ? tagged : nonBooks;
    const rail = itemsForStorefrontRail(items, 'most-loved', fallback, railLimit * 2);
    return buildShopRail(rail, availability, favoriteIds, false, railLimit);
  }, [items, railLimit, availability, favoriteIds, shopMode, commerceOpen]);

  if (variant === 'aisles') {
    return (
      <View style={styles.root}>
        <SectionHeader
          title="Browse all Products"
          subtitle="Explore the whole Hanukkah collection"
          flushTop={flushTop}
          small
        />
        <StorefrontCategoryRail
          heading={null}
          cards={STOREFRONT_HOME_AISLE_CARDS}
          onCategoryPress={onCategory}
        />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {loved.length || loading ? (
        <>
          {shopMode ? (
            <View
              style={[
                styles.closedHead,
                flushTop ? styles.sectionHeadFlushTop : null,
              ]}
            >
              <Text style={[styles.closedHeadline, compact && styles.closedHeadlineCompact]}>
                Shop is closed for the season
              </Text>
              <View style={[styles.closedBodyBlock, compact && styles.closedBodyBlockCompact]}>
                <Text style={[styles.closedBody, compact && styles.closedBodyCompact]}>
                  The store will reopen in the early spring with our Passover collection.
                </Text>
              </View>
              {onPassoverRegister ? (
                <View style={[styles.closedCtas, compact && styles.closedCtasCompact]}>
                  <TouchableOpacity
                    style={[styles.heroCta, compact && styles.heroCtaCompact]}
                    onPress={onPassoverRegister}
                    accessibilityRole="button"
                    accessibilityLabel={
                      passoverRegistered ? PRE_REGISTERED_CTA_LABEL : 'Pre-register now'
                    }
                  >
                    <Text style={styles.heroCtaText}>
                      {passoverRegistered ? PRE_REGISTERED_CTA_LABEL : 'Pre-register now'}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </View>
          ) : (
            <SectionHeader
              title="Top Picks"
              subtitle={
                productsSubtitle !== undefined
                  ? productsSubtitle ?? undefined
                  : 'The most favorited products from our collection'
              }
              onPress={() => onCategory('collection')}
              flushTop={flushTop}
            />
          )}
          <View style={styles.topPicksBody}>
            {loading ? (
              <View style={styles.loader}>
                <BrandLoadingMark />
              </View>
            ) : (
              <StorefrontProductGrid
                items={loved}
                limit={gridLimit}
                layout={gridLayout}
                flushBottom
                browseMoreLabel={shopMode ? 'the collection' : 'top picks'}
                onBrowseMore={() => onCategory('collection')}
              />
            )}
          </View>
        </>
      ) : null}

      {hideAisles ? null : (
        <>
          {!compact ? (
            <SectionHeader
              title="Browse by Aisle"
              subtitle="Explore the whole Hanukkah collection"
              compactTop
            />
          ) : null}
          <View style={compact ? styles.aisleRailCompact : null}>
            <StorefrontCategoryRail
              heading={null}
              cards={STOREFRONT_HOME_AISLE_CARDS}
              onCategoryPress={onCategory}
            />
          </View>
        </>
      )}
    </View>
  );
}

function SectionHeader({
  title,
  subtitle,
  onPress,
  /** After a product rail: less paddingTop so gap matches hero → Top picks (rail already has marginBottom). */
  compactTop,
  flushTop,
  small,
}: {
  title: string;
  subtitle?: string;
  /** Navigate when tapping the title/subtitle block. */
  onPress?: () => void;
  compactTop?: boolean;
  flushTop?: boolean;
  /** Article-hero title size (32) instead of the 40px section headline. */
  small?: boolean;
}) {
  const text = (
    <>
      <Text style={[styles.sectionTitle, small ? styles.sectionTitleSmall : null]}>{title}</Text>
      {subtitle ? <Text style={styles.sectionSub}>{subtitle}</Text> : null}
    </>
  );

  return (
    <View
      style={[
        styles.sectionHead,
        compactTop ? styles.sectionHeadCompactTop : null,
        flushTop ? styles.sectionHeadFlushTop : null,
      ]}
    >
      <View style={styles.sectionHeadRow}>
        {onPress ? (
          <TouchableOpacity
            style={styles.sectionHeadText}
            onPress={onPress}
            accessibilityRole="link"
            accessibilityLabel={subtitle ? `${title}. ${subtitle}` : title}
          >
            {text}
          </TouchableOpacity>
        ) : (
          <View style={styles.sectionHeadText}>{text}</View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  /** Rails size tiles from their measured width; a centering parent would let them grow unbounded. */
  root: {
    width: '100%',
    alignSelf: 'stretch',
  },
  loader: {
    minHeight: 280,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** Keep Top picks from collapsing → expanding when catalog arrives. */
  topPicksBody: {
    minHeight: 280,
  },
  /** Matches former Browse-by-Aisle sectionHead compactTop when the headline is hidden. */
  aisleRailCompact: {
    paddingTop: spacing.md,
  },
  sectionHead: {
    width: '100%',
    maxWidth: 1024,
    alignSelf: 'center',
    paddingHorizontal: MOBILE_GUTTER,
    paddingTop: spacing.xxl,
    paddingBottom: 32,
  },
  /**
   * Flush rail + xl would match tallest tile → title; visible cards are often shorter,
   * so use md so the optical gap from on-screen tiles ≈ hero → Top picks (xl).
   */
  sectionHeadCompactTop: {
    paddingTop: spacing.md,
  },
  sectionHeadFlushTop: {
    paddingTop: 0,
  },
  sectionHeadRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: spacing.md,
  },
  sectionHeadText: {
    flex: 1,
    gap: 4,
    alignItems: 'center',
  },
  sectionTitle: {
    ...typeface('medium'),
    // Match Build Box strip headline (“Secure your Hanukkah Box”).
    fontSize: 40,
    lineHeight: 38,
    letterSpacing: -0.2,
    color: semanticColors.logoDark,
    textAlign: 'center',
  },
  sectionTitleSmall: {
    fontSize: 32,
    lineHeight: 32 * 1.15,
    letterSpacing: 0,
  },
  sectionSub: {
    ...typeface('regular'),
    fontSize: typography.md,
    color: semanticColors.textSecondary,
    textAlign: 'center',
  },
  /** Season-closed head — Ask Rav headline scale; hero body / CTA geometry. */
  closedHead: {
    width: '100%',
    maxWidth: 1024,
    alignSelf: 'center',
    paddingHorizontal: MOBILE_GUTTER,
    paddingTop: spacing.xxl,
    paddingBottom: 32,
    alignItems: 'center',
  },
  closedHeadline: {
    ...typeface('medium'),
    fontSize: 28,
    lineHeight: 28 * 1.15,
    letterSpacing: -0.6,
    color: semanticColors.logoDark,
    textAlign: 'center',
    marginBottom: 16,
  },
  closedHeadlineCompact: {
    marginBottom: 12,
  },
  closedBodyBlock: {
    alignItems: 'center',
    maxWidth: 480,
    marginBottom: spacing.lg,
    gap: 2,
  },
  closedBodyBlockCompact: {
    marginBottom: spacing.md,
    paddingHorizontal: spacing.xs,
  },
  closedBody: {
    ...typeface('regular'),
    fontSize: 16,
    lineHeight: 24,
    color: semanticColors.textSecondary,
    textAlign: 'center',
    ...(Platform.OS === 'web' ? ({ textWrap: 'balance' } as object) : null),
  },
  closedBodyCompact: {
    fontSize: 14,
    lineHeight: 20,
  },
  closedCtas: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
    width: '100%',
  },
  closedCtasCompact: {
    flexDirection: 'column',
    alignItems: 'stretch',
    maxWidth: 280,
    alignSelf: 'center',
  },
  heroCta: {
    minHeight: 40,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: semanticColors.logoDark,
  },
  heroCtaCompact: {
    width: '100%',
  },
  heroCtaText: {
    ...typeface('medium'),
    fontSize: 12,
    color: semanticColors.textInverse,
    textAlign: 'center',
  },
});
