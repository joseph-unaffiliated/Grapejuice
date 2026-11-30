import React, { useMemo, useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import { BrandLoadingMark } from '../../components/brand/BrandLoadingMark';
import { useBoxDraft } from '../../hooks/useBoxDraft';
import { usePaymentGate } from '../../hooks/usePaymentGate';
import { useCatalog } from '../../hooks/useCatalog';
import { useCatalogInventory } from '../../hooks/useCatalogInventory';
import { useWishlist } from '../../hooks/useWishlist';
import { useBrowsingHistoryStore } from '../../stores/browsingHistoryStore';
import {
  useMarketplaceCartStore,
} from '../../stores/marketplaceCartStore';
import { CartQtyStepper } from '../../components/storefront/CartQtyStepper';
import { getHanukkahConfig, peekHanukkahConfig } from '../../services/firestore/config';
import {
  usePreviewNow,
  usePreviewedHasStartedBox,
} from '../../hooks/useUserStatePreview';
import { shopCommerceOpen, useStorefrontHomeMode } from '../../hooks/useStorefrontHomeMode';
import { useStorefrontInterest } from '../../hooks/useStorefrontInterest';
import {
  PASSOVER_NOTIFY_INTEREST,
  PRE_REGISTER_PASSOVER_CTA_LABEL,
  PRE_REGISTERED_CTA_LABEL,
  PRE_REGISTERED_NOTE,
  SHOP_SEASON_CLOSED_LABEL,
  SHOP_SEASON_CLOSED_NOTE,
} from '../../constants/pilotHolidays';
import { useLiveBoxLocked } from '../../hooks/useLiveBoxLocked';
import { usePublishRavSurface } from '../../hooks/usePublishRavSurface';
import { formatCatalogDollars, buildDefaultLineItems } from '../../services/box/buildDefaultBox';
import { lockMomentLabel, shipWindowLabel } from '../../constants/hanukkahBoxLock';
import {
  HANUKKAH_SHIP_WINDOW_LABEL,
  resolveCatalogDisplayPrices,
  boxAddOnUnitCents,
  extraUnitCents,
} from '../../services/box/pricing';
import { foodAddPlacement } from '../../services/box/foodAdd';
import {
  availabilityAllowsDirectPurchase,
  availabilityRemaining,
  emptyInventoryCounters,
  resolveAvailability,
} from '../../services/catalog/availability';
import { findSwapSourceLines } from '../../services/box/findSwapSourceLine';
import { ProductNote } from '../../components/box/ProductNote';
import { geltCeilingForPeople } from '../../services/box/boxRules';
import { isCatalogItemSoldOut } from '../../services/box/soldOutReconcile';
import { trackMetaProduct } from '../../services/analytics/metaPixel';
import { resolveIncludedGiftOptions } from '../../services/box/sectionUpsells';
import { swapCandidatesForLine, swapOptionsForLine, swapQuantities, swapUnitCents } from '../../services/box/swapPricing';
import { useMobileLayout } from '../../hooks/useMobileLayout';
import { MobileBoundary } from '../../components/mobile/MobileBoundary';
import { MobileProductBody, type RoleOption } from '../mobile/MobileProductBody';
import {
  assignKidGiftLines,
  isGiftSlotLine,
  restoreIncludedUnit,
  transferLiveIncludedBaselineOnSwap,
} from '../../components/box/boxLineDisplay';
import { similarCatalogItems } from '../../constants/catalogCuration';
import { pdpBodyCopyForItem } from '../../constants/pdpCategoryCopy';
import { howToLinkForItem } from '../../constants/pdpHowToLink';
import { storefrontCategoryForItem, isBookItem } from '../../constants/storefrontCategories';
import { ProductImageGallery } from '../../components/catalog/ProductImageGallery';
import { ProductPricingBlock } from '../../components/catalog/ProductPricingBlock';
import { SimilarProductsRail } from '../../components/catalog/SimilarProductsRail';
import {
  StorefrontChrome,
  useStorefrontActions,
} from '../../components/storefront/StorefrontChrome';
import {
  SwapIntoBoxModal,
  swapOutTitleForSources,
  swapTitleForItem,
} from '../../components/storefront/SwapIntoBoxModal';
import { useGuestFavoritesPrompt } from '../../components/storefront/GuestFavoritesAuthBanner';
import { Icon } from '../../components/ui/Icon';
import { icons } from '../../constants/icons';
import type { MainStackParamList } from '../../navigation/types';
import type { BoxLineItem, CatalogItem } from '../../types/pilot';
import {
  MOBILE_GUTTER,
  PRODUCT_SPLIT_GUTTER,
  borderRadius,
  semanticColors,
  spacing,
  typeface,
  typography,
} from '../../constants/theme';
import { useSeoMeta } from '../../navigation/useSeoMeta';

type DetailRow = { label: string; value: string };

/** Spec rows for PDP — only include fields that have real values. */
function detailRowsFromItem(item: CatalogItem): DetailRow[] {
  const rows: DetailRow[] = [];
  if (item.dimensions?.trim()) rows.push({ label: 'Dimensions', value: item.dimensions.trim() });
  if (item.weight?.trim()) rows.push({ label: 'Weight', value: item.weight.trim() });
  if (item.materials?.trim()) rows.push({ label: 'Materials', value: item.materials.trim() });
  if (item.whatsIncluded?.trim()) {
    rows.push({ label: 'What’s included', value: item.whatsIncluded.trim() });
  }
  if (item.careNotes?.trim()) rows.push({ label: 'Care', value: item.careNotes.trim() });
  return rows;
}

export function CatalogProductScreen() {
  const navigation = useNavigation<StackNavigationProp<MainStackParamList>>();
  const route = useRoute<RouteProp<MainStackParamList, 'CatalogProduct'>>();
  const { slug } = route.params;
  const openAdd = route.params.openAdd === true;
  const { width, height } = useWindowDimensions();
  const desktop = width >= 768;
  const {
    lineItems,
    children,
    people,
    loading: draftLoading,
    persist: saveDraft,
  } = useBoxDraft();
  const cartItems = useMarketplaceCartStore((s) => s.items);
  const addCartItem = useMarketplaceCartStore((s) => s.addItem);
  const removeCartItem = useMarketplaceCartStore((s) => s.removeItem);
  const changeCartQuantity = useMarketplaceCartStore((s) => s.changeQuantity);
  const hasStartedBoxRaw = usePreviewedHasStartedBox();
  const { guardMutation } = usePaymentGate();
  const mobileLayout = useMobileLayout();
  const { isWishlisted, toggleWishlist, saving: wishlistSaving } = useWishlist();
  const guestFavoritesPrompt = useGuestFavoritesPrompt();
  const recordBrowseView = useBrowsingHistoryStore((s) => s.recordView);
  const { items: catalog, loading: catalogLoading } = useCatalog();
  const { byId: inventoryById } = useCatalogInventory();
  const previewNow = usePreviewNow();
  const { goHome, goCategory, startBox, startBoxWithItem, goHowToPlayDreidel, goHowToLightCandles } =
    useStorefrontActions();
  const item = useMemo(
    () => catalog.find((c) => c.id === slug) ?? null,
    [catalog, slug]
  );
  const aisle = useMemo(
    () => (item ? storefrontCategoryForItem(item) : undefined),
    [item]
  );

  usePublishRavSurface(
    item
      ? { type: 'product', id: item.id, label: item.name }
      : { type: 'product', id: slug, label: slug }
  );

  useEffect(() => {
    navigation.setOptions({
      title: item?.name?.trim() || 'Product',
    });
  }, [navigation, item?.name]);
  useSeoMeta({ description: item?.description });

  useEffect(() => {
    if (!item?.id) return;
    recordBrowseView({ id: item.id, name: item.name });
  }, [item?.id, item?.name, recordBrowseView]);

  const [loadingConfig, setLoadingConfig] = useState(() => peekHanukkahConfig() == null);
  const [saving, setSaving] = useState(false);
  const [lockAt, setLockAt] = useState<string | null>(() => peekHanukkahConfig()?.lockAt ?? null);
  const [startsOn, setStartsOn] = useState<string | null>(
    () => peekHanukkahConfig()?.startsOn ?? null
  );
  const locked = useLiveBoxLocked(lockAt);
  /** Post-lock shop: buy à la carte even if a Hanukkah box exists (no add/swap into box). */
  const homeMode = useStorefrontHomeMode(lockAt, startsOn);
  const shopCheckout = homeMode === 'shop';
  const commerceOpen = shopCommerceOpen(homeMode);
  const seasonClosed = shopCheckout && !commerceOpen;
  const passoverInterest = useStorefrontInterest(PASSOVER_NOTIFY_INTEREST);
  const hasStartedBox = hasStartedBoxRaw && !shopCheckout;
  const [shipWindow, setShipWindow] = useState(() => {
    const cached = peekHanukkahConfig();
    return cached ? shipWindowLabel(cached.estimatedDeliveryBy) : HANUKKAH_SHIP_WINDOW_LABEL;
  });
  const [detailsOpen, setDetailsOpen] = useState(true);

  const availability = useMemo(() => {
    if (!item) return undefined;
    return resolveAvailability(
      item,
      inventoryById[item.id] ?? emptyInventoryCounters(item.id),
      lockAt,
      previewNow
    );
  }, [item, inventoryById, lockAt, previewNow]);

  const directOk = availability ? availabilityAllowsDirectPurchase(availability) : false;
  const directRemaining = availability ? availabilityRemaining(availability) : null;
  const lockLabel = useMemo(() => (lockAt ? lockMomentLabel(lockAt, previewNow) : null), [lockAt, previewNow]);

  useEffect(() => {
    setDetailsOpen(true);
  }, [slug]);

  const viewedItemId = item?.id;
  useEffect(() => {
    if (!item) return;
    trackMetaProduct('ViewContent', {
      id: item.id,
      name: item.name,
      priceCents: resolveCatalogDisplayPrices(item).nonMemberCents,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per product shown
  }, [viewedItemId]);

  useEffect(() => {
    let cancelled = false;
    getHanukkahConfig().then((config) => {
      if (cancelled) return;
      setLockAt(config.lockAt);
      setStartsOn(config.startsOn);
      setShipWindow(shipWindowLabel(config.estimatedDeliveryBy));
      setLoadingConfig(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const loading = catalogLoading || draftLoading || loadingConfig;
  const inMarketplaceCart = useMemo(
    () => cartItems.some((li) => li.itemId === slug),
    [cartItems, slug]
  );
  const marketplaceQty = useMemo(() => {
    const line = cartItems.find((li) => li.itemId === slug);
    return line ? Math.max(1, line.quantity || 1) : 0;
  }, [cartItems, slug]);
  const inBox = useMemo(() => lineItems.some((li) => li.itemId === slug), [lineItems, slug]);
  /** Cart CTA when no box yet; box membership once a Hanukkah box exists. */
  const inCart = hasStartedBox ? inBox : inMarketplaceCart;
  const inBoxLines = useMemo(
    () => lineItems.filter((li) => li.itemId === slug),
    [lineItems, slug]
  );
  const inBoxPrimary = inBoxLines[0] ?? null;
  const boxQuantity = useMemo(
    () => inBoxLines.reduce((sum, li) => sum + Math.max(1, li.quantity ?? 1), 0),
    [inBoxLines]
  );
  const inBoxUnitCents = inBoxPrimary?.unitCents ?? 0;
  const wishlisted = item ? isWishlisted(item.id) : false;
  const { memberCents, nonMemberCents } = item
    ? resolveCatalogDisplayPrices(item)
    : { memberCents: 0, nonMemberCents: 0 };
  /** Box-path charge: member list for à la carte; existing tier rules otherwise. */
  const foodPlacement = item ? foodAddPlacement(item, lineItems) : null;
  const boxUnitCents = foodPlacement ? foodPlacement.unitCents : item ? boxAddOnUnitCents(item) : 0;
  const bodyCopy = useMemo(() => (item ? pdpBodyCopyForItem(item) : undefined), [item]);
  const details = useMemo(() => (item ? detailRowsFromItem(item) : []), [item]);
  const howTo = useMemo(() => (item ? howToLinkForItem(item) : null), [item]);
  const similar = useMemo(
    () => (item ? similarCatalogItems(item, catalog, 12) : []),
    [item, catalog]
  );
  const alsoLike = useMemo(() => {
    if (!item) return [];
    const mine = storefrontCategoryForItem(item)?.slug;
    const skip = new Set([item.id, ...similar.map((s) => s.id)]);
    return catalog
      .filter((c) => {
        if (skip.has(c.id)) return false;
        const slug = storefrontCategoryForItem(c)?.slug;
        return !!slug && slug !== 'collection' && slug !== mine;
      })
      .sort((a, b) => {
        const ar = a.storefrontRank ?? Number.POSITIVE_INFINITY;
        const br = b.storefrontRank ?? Number.POSITIVE_INFINITY;
        if (ar !== br) return ar - br;
        return a.name.localeCompare(b.name);
      })
      .slice(0, 8);
  }, [item, catalog, similar]);

  const similarAvailability = useMemo(() => {
    const map: Record<string, ReturnType<typeof resolveAvailability>> = {};
    for (const it of [...similar, ...alsoLike]) {
      map[it.id] = resolveAvailability(it, inventoryById[it.id] ?? emptyInventoryCounters(it.id), lockAt, previewNow);
    }
    return map;
  }, [similar, alsoLike, inventoryById, lockAt, previewNow]);
  /**
   * Preview / empty-draft “has box” states still need something to swap against.
   * Prefer the live draft; otherwise seed a default curated box for detection only.
   */
  const swapLineItems = useMemo(() => {
    if (lineItems.length > 0) return lineItems;
    if (!hasStartedBox || !catalog.length) return lineItems;
    return buildDefaultLineItems(catalog, children, []);
  }, [lineItems, hasStartedBox, catalog, children]);
  const swapSources = useMemo(() => {
    if (!item || !hasStartedBox || inBox) return [];
    return findSwapSourceLines(item, swapLineItems, catalog, null, { geltCeiling: geltCeilingForPeople(people) });
  }, [item, hasStartedBox, inBox, swapLineItems, catalog, people]);
  /** When already in box: alternate SKUs to swap this line for. */
  const inBoxSwapOptions = useMemo(() => {
    if (!item || !inBox || !inBoxPrimary) return [];
    if (inBoxUnitCents > 0) return [];
    const geltCeiling = geltCeilingForPeople(people);
    const opts = swapCandidatesForLine(inBoxPrimary, item, catalog, 12, { geltCeiling });
    return swapOptionsForLine(inBoxPrimary, item, opts, { catalog, geltCeiling }).filter((o) => o.id !== item.id);
  }, [item, inBox, inBoxPrimary, inBoxUnitCents, catalog, people]);
  const [swapModalOpen, setSwapModalOpen] = useState(false);

  const persist = async (next: BoxLineItem[]) => {
    setSaving(true);
    try {
      await saveDraft(next);
    } finally {
      setSaving(false);
    }
  };

  const addToCart = async () => {
    if (!item || !directOk) return;
    if (directRemaining != null && marketplaceQty >= directRemaining) return;
    setSaving(true);
    try {
      addCartItem({
        slotId: item.slotId,
        itemId: item.id,
        quantity: 1,
        unitCents: nonMemberCents,
        label: item.name,
      });
    } finally {
      setSaving(false);
    }
  };

  const addToBox = async () => {
    if (!item || locked || inBox || isCatalogItemSoldOut(item)) return;
    if (boxUnitCents > 0 && !guardMutation()) return;
    const placed = foodAddPlacement(item, lineItems);
    await persist([
      ...lineItems,
      {
        slotId: placed?.slotId ?? item.slotId,
        itemId: item.id,
        quantity: placed?.quantity ?? 1,
        unitCents: placed?.unitCents ?? boxUnitCents,
        ...(placed ? { includedQty: placed.includedQty } : {}),
        label: item.name,
        ...(placed && placed.unitCents === 0 ? { displaySectionId: 'food' as const } : {}),
      },
    ]);
    trackMetaProduct('AddToCart', { id: item.id, name: item.name, priceCents: boxUnitCents });
    navigation.navigate('MyBox');
  };

  const buyWithBox = async () => {
    if (!item) return;
    // No box yet: the questionnaire builds the rest. Dropping them on My Box
    // with only this SKU leaves every section empty.
    if (!hasStartedBox) {
      startBoxWithItem(item.id);
      return;
    }
    await addToBox();
  };

  const swapIntoBox = async (source: BoxLineItem) => {
    if (!item || locked || inBox || isCatalogItemSoldOut(item)) return;
    const sourceItem = catalog.find((c) => c.id === source.itemId);
    const unitCents = swapUnitCents(source, sourceItem, item, {
      catalog,
      geltCeiling: geltCeilingForPeople(people),
    });
    if (unitCents === undefined) return addToBox();
    const delta = Math.max(0, unitCents - (source.unitCents ?? 0));
    if (delta > 0 && !guardMutation()) return;
    const quantity = swapQuantities(source, sourceItem, item, people)?.quantity ?? Math.max(1, source.quantity ?? 1);
    // Use live draft when present; otherwise persist the seeded default box + swap.
    const base = lineItems.length > 0 ? lineItems : swapLineItems;
    transferLiveIncludedBaselineOnSwap(source.itemId, item.id, Math.max(1, source.quantity ?? 1), unitCents, quantity);
    const next = base.map((li) =>
      li.slotId === source.slotId && li.itemId === source.itemId
        ? {
            ...li,
            itemId: item.id,
            label: item.name,
            unitCents,
            quantity,
            ...(li.includedQty && unitCents === 0 ? { includedQty: quantity } : {}),
          }
        : li
    );
    setSwapModalOpen(false);
    await persist(next);
    trackMetaProduct('AddToCart', { id: item.id, name: item.name, priceCents: delta });
    navigation.navigate('MyBox');
  };

  /** Replace the current in-box line with another eligible SKU. */
  const swapInBoxFor = async (replacement: CatalogItem) => {
    if (!item || !inBoxPrimary || locked) return;
    const unitCents = swapUnitCents(inBoxPrimary, item, replacement, {
      catalog,
      geltCeiling: geltCeilingForPeople(people),
    });
    if (unitCents === undefined) return;
    if (unitCents > (inBoxPrimary.unitCents ?? 0) && !guardMutation()) return;
    const quantity =
      swapQuantities(inBoxPrimary, item, replacement, people)?.quantity ?? Math.max(1, inBoxPrimary.quantity ?? 1);
    transferLiveIncludedBaselineOnSwap(item.id, replacement.id, Math.max(1, inBoxPrimary.quantity ?? 1), unitCents, quantity);
    const next = lineItems.map((li) =>
      li.slotId === inBoxPrimary.slotId && li.itemId === item.id
        ? {
            ...li,
            itemId: replacement.id,
            label: replacement.name,
            unitCents,
            quantity,
            ...(li.includedQty && unitCents === 0 ? { includedQty: quantity } : {}),
          }
        : li
    );
    setSwapModalOpen(false);
    await persist(next);
    navigation.replace('CatalogProduct', { slug: replacement.id });
  };

  const removeFromCartOrBox = async () => {
    if (locked) return;
    if (hasStartedBox) {
      await persist(lineItems.filter((li) => li.itemId !== slug));
      return;
    }
    removeCartItem(slug);
  };

  const changeInBoxQuantity = async (delta: 1 | -1) => {
    if (!item || locked || !inBox) return;
    if (delta === -1 && boxQuantity <= 1) {
      await removeFromCartOrBox();
      return;
    }
    if (delta === -1) {
      // A paid extra comes off before an included unit.
      const extra = inBoxLines.find((li) => li.slotId.endsWith('::x') && (li.quantity ?? 0) > 0);
      if (extra) {
        await persist(
          extra.quantity > 1
            ? lineItems.map((li) =>
                li.slotId === extra.slotId ? { ...li, quantity: extra.quantity - 1 } : li
              )
            : lineItems.filter((li) => li.slotId !== extra.slotId)
        );
        return;
      }
      const multi = inBoxLines.find((li) => (li.quantity ?? 1) > 1 && !li.slotId.endsWith('::x'));
      if (multi) {
        await persist(
          lineItems.map((li) =>
            li.slotId === multi.slotId
              ? { ...li, quantity: Math.max(1, (li.quantity ?? 1) - 1) }
              : li
          )
        );
        return;
      }
      const drop = inBoxLines[inBoxLines.length - 1];
      if (drop) await persist(lineItems.filter((li) => li.slotId !== drop.slotId));
      return;
    }
    const primary = inBoxPrimary;
    if (!primary) return;
    // Put a donated included unit back before charging. Anything past the included
    // line is a paid extra, not a higher quantity at $0.
    const restored = restoreIncludedUnit(lineItems, item.id);
    if (restored) {
      await persist(restored);
      return;
    }
    const price = extraUnitCents(item);
    const extra = lineItems.find((li) => li.itemId === item.id && li.slotId.endsWith('::x'));
    await persist(
      extra
        ? lineItems.map((li) =>
            li.slotId === extra.slotId ? { ...li, quantity: (li.quantity ?? 1) + 1 } : li
          )
        : [
            ...lineItems,
            {
              slotId: `${primary.slotId}::x`,
              itemId: item.id,
              quantity: 1,
              unitCents: price,
              label: item.name,
              ...(primary.displaySectionId ? { displaySectionId: primary.displaySectionId } : {}),
              ...(primary.childId ? { childId: primary.childId } : {}),
            },
          ]
    );
  };

  const askFollowUpAboutCopy = () => {
    if (!bodyCopy) return;
    navigation.navigate('MainTabs', {
      screen: 'Rav',
      params: {
        newChat: true,
        openingAssistantMessage: bodyCopy,
      },
    });
  };

  const isBoxOnly = availability?.status === 'box_only';
  const isSoldOut = availability?.status === 'sold_out';
  /** Every unit held by secured boxes and purchases (drafts never count). */
  const boxSoldOut = !inBox && isCatalogItemSoldOut(item ?? undefined);
  /** No box yet + box-only/sold-out: primary drives into a box (or disabled). Post-lock shop never starts a box. */
  const marketplaceBlocked =
    !hasStartedBox && (isSoldOut || (isBoxOnly && (boxSoldOut || shopCheckout)));
  const marketplaceBoxOnlyPath =
    !shopCheckout && !hasStartedBox && isBoxOnly && !marketplaceBlocked;
  const boxBlocked = hasStartedBox && boxSoldOut;

  const primaryLabel = seasonClosed
    ? passoverInterest.marked
      ? PRE_REGISTERED_CTA_LABEL
      : PRE_REGISTER_PASSOVER_CTA_LABEL
    : marketplaceBlocked || boxBlocked
      ? 'Sold out'
      : marketplaceBoxOnlyPath
        ? memberCents > 0
          ? `Add to a box (${formatCatalogDollars(memberCents)})`
          : 'Add to a box'
        : inCart && !hasStartedBox
          ? 'Add another'
          : hasStartedBox
            ? boxUnitCents > 0
              ? `Add to box (+${formatCatalogDollars(boxUnitCents)})`
              : 'Add to box'
            : shopCheckout
              ? 'Add to cart'
              : nonMemberCents > 0
                ? `Add to cart (${formatCatalogDollars(nonMemberCents)})`
                : 'Add to cart';

  const secondaryLabel = hasStartedBox
    ? inBox
      ? 'Swap'
      : 'Swap into my box'
    : memberCents > 0
      ? `Buy with a box (${formatCatalogDollars(memberCents)})`
      : 'Buy with a box';

  const showMarketplaceQty = !seasonClosed && !hasStartedBox && inMarketplaceCart && directOk;
  const showInBoxControls = hasStartedBox && inBox;
  const showSecondary = seasonClosed || shopCheckout || marketplaceBlocked || marketplaceBoxOnlyPath || boxBlocked
    ? false
    : showInBoxControls
      ? inBoxSwapOptions.length > 0
      : hasStartedBox
        ? !inCart && swapSources.length > 0
        : true;
  const atOneQty = boxQuantity <= 1;
  const qtyMinusLabel = atOneQty
    ? inBoxUnitCents === 0
      ? 'Donate'
      : 'Remove'
    : '−';

  const marketplacePrimaryDisabled =
    marketplaceBlocked || saving || (!directOk && !marketplaceBoxOnlyPath);
  const boxPrimaryDisabled = locked || saving || boxBlocked;

  const onPrimaryPress = seasonClosed
    ? () => {
        passoverInterest.toggle();
      }
    : marketplaceBlocked || boxBlocked
      ? () => undefined
      : marketplaceBoxOnlyPath
        ? buyWithBox
        : hasStartedBox
          ? addToBox
          : addToCart;

  const onSecondaryPress = hasStartedBox
    ? () => setSwapModalOpen(true)
    : buyWithBox;

  const primaryDisabled = seasonClosed
    ? false
    : hasStartedBox
      ? boxPrimaryDisabled
      : marketplacePrimaryDisabled;

  if (loading || draftLoading) {
    return (
      <StorefrontChrome activeCategory={aisle?.slug}>
        <View style={[styles.centered, { minHeight: Math.round(height * 0.65) }]}>
          <BrandLoadingMark />
        </View>
      </StorefrontChrome>
    );
  }

  if (!item) {
    return (
      <StorefrontChrome>
        <View style={styles.centered}>
          <Text style={styles.missing}>Product not found.</Text>
          <TouchableOpacity onPress={goHome} accessibilityRole="button">
            <Text style={styles.missingLink}>Back to store</Text>
          </TouchableOpacity>
        </View>
      </StorefrontChrome>
    );
  }

  if (mobileLayout) {
    const giftEligible =
      !inBox && !locked && !isCatalogItemSoldOut(item) && resolveIncludedGiftOptions(catalog, item.id, 50).some((o) => o.id === item.id);
    const roleOptions: RoleOption[] = [];
    for (const source of swapSources.slice(0, 2)) {
      const sourceItem = catalog.find((c) => c.id === source.itemId);
      if (!sourceItem) continue;
      roleOptions.push({
        key: `swap:${source.slotId}`,
        title: `Swap it in for ${sourceItem.name}`,
        detail: 'Takes its place in your box',
        price: 'Included',
        onPress: () => swapIntoBox(source),
      });
    }
    if (giftEligible) {
      for (const child of children.slice(0, 3)) {
        const kid = child.name?.trim() || 'your kid';
        roleOptions.push({
          key: `gift:${child.id}`,
          title: `Make it ${kid}'s present`,
          detail: 'Replaces their included present',
          price: 'Included',
          onPress: async () => {
            await persist(assignKidGiftLines(lineItems, child.id, item));
            trackMetaProduct('AddToCart', { id: item.id, name: item.name, priceCents: 0 });
            navigation.navigate('MyBox');
          },
        });
      }
    }
    if (!inBox && !boxBlocked) {
      roleOptions.push({
        key: 'add',
        title: 'Add it on top',
        detail: 'Keeps everything already in your box',
        price: boxUnitCents > 0 ? `+${formatCatalogDollars(boxUnitCents)}` : 'Included',
        onPress: addToBox,
      });
    }
    const kidForGift = inBoxPrimary?.childId ? children.find((c) => c.id === inBoxPrimary.childId)?.name?.trim() ?? null : null;
    return (
      <StorefrontChrome activeCategory={aisle?.slug} floatingFooter={guestFavoritesPrompt}>
        <MobileBoundary screen="product" fallback={<View style={styles.centered}><Text style={styles.missing}>{item.name}</Text></View>}>
          <MobileProductBody
            item={item}
            categoryLabel={aisle?.label}
            availability={availability}
            priceCents={nonMemberCents > 0 ? nonMemberCents : memberCents}
            memberCents={memberCents}
            details={details}
            similar={similar}
            similarTitle="More like this..."
            alsoLike={alsoLike}
            alsoTitle="You might also like..."
            hasBox={hasStartedBox}
            inBox={hasStartedBox && inBox}
            inBoxUnitCents={inBoxUnitCents}
            boxQuantity={boxQuantity}
            kidNameForGift={kidForGift}
            locked={locked}
            saving={saving}
            soldOut={isSoldOut || boxSoldOut}
            boxOnly={isBoxOnly}
            roleOptions={roleOptions}
            openAdd={openAdd}
            onConsumeOpenAdd={() => {
              if (route.params.openAdd) navigation.setParams({ openAdd: false });
            }}
            wishlisted={wishlisted}
            onToggleWishlist={() => void toggleWishlist(item.id)}
            onOpenProduct={(s) => navigation.push('CatalogProduct', { slug: s })}
            onViewBox={() => navigation.navigate('MyBox')}
            onQuantity={(d) => void changeInBoxQuantity(d)}
            onBuyJustThis={directOk && !marketplaceBlocked ? addToCart : undefined}
            cartQty={showMarketplaceQty ? marketplaceQty : 0}
            cartMaxQty={directRemaining ?? undefined}
            onCartQuantity={(delta) => changeCartQuantity(slug, delta)}
            onCheckout={() => navigation.navigate('StorefrontCart')}
            onStartBoxWithIt={() => void buyWithBox()}
            hideBoxPitch={shopCheckout}
            seasonClosed={seasonClosed}
            seasonClosedRegistered={passoverInterest.marked}
            onSeasonClosedCta={() => passoverInterest.toggle()}
            onSeeAll={aisle ? () => goCategory(aisle.slug) : undefined}
            onSeeAllAlso={() => goCategory('collection')}
            availabilityById={similarAvailability}
          />
        </MobileBoundary>
      </StorefrontChrome>
    );
  }

  return (
    <StorefrontChrome activeCategory={aisle?.slug} floatingFooter={guestFavoritesPrompt}>
      {/* Padding on body only — chrome/footer stay full-bleed like /store */}
      <View style={styles.body}>
        {desktop ? (
          <View style={styles.breadcrumb}>
            <Text style={styles.crumbLink} onPress={goHome} accessibilityRole="link">
              Store
            </Text>
            {aisle ? (
              <>
                <Text style={styles.crumbSep}> / </Text>
                <Text
                  style={styles.crumbLink}
                  onPress={() => goCategory(aisle.slug)}
                  accessibilityRole="link"
                >
                  {aisle.label}
                </Text>
              </>
            ) : null}
            <Text style={styles.crumbSep}> / </Text>
            <Text style={styles.crumbCurrent}>{item.name}</Text>
          </View>
        ) : null}

        <View style={[styles.split, desktop && styles.splitDesktop]}>
          <View
            style={[
              styles.galleryCol,
              desktop && styles.galleryColDesktop,
              desktop && Platform.OS === 'web' ? styles.galleryColSticky : null,
            ]}
          >
            <ProductImageGallery
              itemId={item.id}
              imageUrl={item.imageUrl}
              imageUrls={item.imageUrls}
              wishlisted={wishlisted}
              onToggleWishlist={() => toggleWishlist(item.id)}
              wishlistDisabled={wishlistSaving}
              hideWelcomeBadge={shopCheckout}
            />
          </View>

          <View style={[styles.buy, desktop && styles.buyDesktop]}>
            <View style={styles.titleBlock}>
              <Text style={[styles.name, !desktop && styles.nameMobile]}>{item.name}</Text>
              {isBookItem(item) && item.brand?.trim() ? (
                <Text style={styles.author}>by {item.brand.trim()}</Text>
              ) : null}
            </View>
            {bodyCopy ? (
              <Text style={styles.desc}>
                {bodyCopy}{' '}
                <Text
                  style={styles.followUpLink}
                  onPress={askFollowUpAboutCopy}
                  accessibilityRole="link"
                  accessibilityLabel="I have a follow up question"
                >
                  I have a follow up question {'>'}
                </Text>
              </Text>
            ) : null}
            <ProductNote
              itemId={item.id}
              style={[styles.desc, styles.note]}
              linkStyle={styles.followUpLink}
              onOpenProduct={(s) => navigation.push('CatalogProduct', { slug: s })}
            />

            {howTo ? (
              <TouchableOpacity
                style={styles.howToLink}
                onPress={() => {
                  if (howTo.kind === 'play-dreidel') goHowToPlayDreidel();
                  else goHowToLightCandles();
                }}
                accessibilityRole="link"
                accessibilityLabel={howTo.label}
              >
                <Text style={styles.howToLinkText}>{howTo.label} {'>'}</Text>
              </TouchableOpacity>
            ) : null}

            <View style={styles.priceRule}>
              <ProductPricingBlock
                item={item}
                hasBox={hasStartedBox}
                availability={availability}
                boxLocked={locked}
                lockLabel={lockLabel}
                shopMode={shopCheckout}
                onWhatsInTheBox={
                  hasStartedBox || shopCheckout ? undefined : () => startBox()
                }
              />
            </View>

            <View style={styles.ctaBlock}>
              <View style={styles.ctaRow}>
                {showMarketplaceQty ? (
                  <>
                    <CartQtyStepper
                      quantity={marketplaceQty}
                      label={item.name}
                      disabled={saving}
                      maxQuantity={directRemaining ?? undefined}
                      onChange={(delta) => {
                        if (
                          delta > 0 &&
                          directRemaining != null &&
                          marketplaceQty >= directRemaining
                        ) {
                          return;
                        }
                        changeCartQuantity(slug, delta);
                      }}
                    />
                    {/* Once it's in the cart, the way to pay is one tap away, right beside the stepper. */}
                    <TouchableOpacity
                      style={styles.ctaCheckout}
                      onPress={() => navigation.navigate('StorefrontCart')}
                      accessibilityRole="button"
                      accessibilityLabel="Check Out"
                    >
                      <View style={styles.ctaCheckoutInner}>
                        <Text style={styles.ctaCheckoutText}>Check Out</Text>
                        <Icon icon={icons.arrowRight} size={10} color={semanticColors.brand} />
                      </View>
                    </TouchableOpacity>
                  </>
                ) : showInBoxControls ? (
                  <>
                    {showSecondary ? (
                      <TouchableOpacity
                        style={[
                          styles.cta,
                          styles.ctaPrimary,
                          (locked || saving) && styles.ctaDisabled,
                        ]}
                        onPress={onSecondaryPress}
                        disabled={locked || saving}
                        accessibilityRole="button"
                      >
                        <Text style={styles.ctaPrimaryText}>{secondaryLabel}</Text>
                      </TouchableOpacity>
                    ) : null}
                    <View style={styles.qtyRow}>
                      <TouchableOpacity
                        style={[styles.qtyBtn, atOneQty && styles.qtyBtnWide]}
                        onPress={() => void changeInBoxQuantity(-1)}
                        disabled={locked || saving}
                        accessibilityRole="button"
                        accessibilityLabel={
                          atOneQty
                            ? qtyMinusLabel === 'Donate'
                              ? 'Donate'
                              : 'Remove from box'
                            : 'Decrease quantity'
                        }
                      >
                        <Text
                          style={[styles.qtyBtnText, atOneQty && styles.qtyBtnTextWide]}
                        >
                          {qtyMinusLabel}
                        </Text>
                      </TouchableOpacity>
                      <Text style={styles.qtyValue}>{boxQuantity}</Text>
                      <TouchableOpacity
                        style={styles.qtyBtn}
                        onPress={() => void changeInBoxQuantity(1)}
                        disabled={locked || saving}
                        accessibilityRole="button"
                        accessibilityLabel="Increase quantity"
                      >
                        <Text style={styles.qtyBtnText}>+</Text>
                      </TouchableOpacity>
                    </View>
                  </>
                ) : (
                  <TouchableOpacity
                    style={[
                      styles.cta,
                      styles.ctaPrimary,
                      primaryDisabled && styles.ctaDisabled,
                    ]}
                    onPress={onPrimaryPress}
                    disabled={primaryDisabled}
                    accessibilityRole="button"
                  >
                    {saving ? (
                      <BrandLoadingMark large={false} color={semanticColors.textInverse} />
                    ) : (
                      <Text style={styles.ctaPrimaryText}>{primaryLabel}</Text>
                    )}
                  </TouchableOpacity>
                )}
                {!showInBoxControls && showSecondary ? (
                  <TouchableOpacity
                    style={[
                      styles.cta,
                      styles.ctaSecondary,
                      (hasStartedBox ? locked || saving : saving) && styles.ctaDisabled,
                    ]}
                    onPress={onSecondaryPress}
                    disabled={hasStartedBox ? locked || saving : saving}
                    accessibilityRole="button"
                  >
                    <Text style={styles.ctaSecondaryText}>{secondaryLabel}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
              {seasonClosed ? (
                <Text style={styles.shipNote}>
                  {passoverInterest.marked
                    ? PRE_REGISTERED_NOTE
                    : `${SHOP_SEASON_CLOSED_LABEL}. ${SHOP_SEASON_CLOSED_NOTE}`}
                </Text>
              ) : !shopCheckout &&
                !marketplaceBlocked &&
                !boxBlocked &&
                (!hasStartedBox || !inCart) ? (
                <Text style={styles.shipNote}>
                  Arrives in time for Hanukkah (est. {shipWindow})
                </Text>
              ) : null}
            </View>

            {details.length > 0 ? (
              <View style={styles.details}>
                <TouchableOpacity
                  style={styles.detailsToggle}
                  onPress={() => setDetailsOpen((open) => !open)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: detailsOpen }}
                  accessibilityLabel="Details"
                >
                  <Text style={styles.detailsHeading}>Details</Text>
                  <View
                    style={[
                      styles.detailsChevron,
                      detailsOpen ? styles.detailsChevronOpen : null,
                    ]}
                  >
                    <Icon
                      icon={icons.chevronDown}
                      size={12}
                      color={semanticColors.goldMuted}
                    />
                  </View>
                </TouchableOpacity>
                {detailsOpen
                  ? details.map((row) => (
                      <View key={row.label} style={styles.detailRow}>
                        <Text style={styles.detailLabel}>{row.label}</Text>
                        <Text style={styles.detailValue}>{row.value}</Text>
                      </View>
                    ))
                  : null}
              </View>
            ) : null}
          </View>
        </View>

        <View style={styles.similarBleed}>
          <SimilarProductsRail items={similar} />
        </View>
      </View>
      <SwapIntoBoxModal
        visible={
          swapModalOpen &&
          (showInBoxControls ? inBoxSwapOptions.length > 0 : swapSources.length > 0)
        }
        options={
          showInBoxControls
            ? inBoxSwapOptions.map((opt) => ({
                key: opt.id,
                name: opt.name,
                imageUrl: opt.imageUrl,
                itemId: opt.id,
              }))
            : swapSources.map((li) => {
                const src = catalog.find((c) => c.id === li.itemId);
                return {
                  key: `${li.slotId}:${li.itemId}`,
                  name: src?.name ?? li.label ?? li.itemId,
                  imageUrl: src?.imageUrl,
                  itemId: src?.id ?? li.itemId,
                };
              })
        }
        onSelect={(key) => {
          if (showInBoxControls) {
            const replacement = inBoxSwapOptions.find((o) => o.id === key);
            if (replacement) void swapInBoxFor(replacement);
            return;
          }
          const source = swapSources.find((li) => `${li.slotId}:${li.itemId}` === key);
          if (source) void swapIntoBox(source);
        }}
        onCancel={() => setSwapModalOpen(false)}
        title={
          showInBoxControls
            ? swapTitleForItem(item, {
                giftSlot: inBoxPrimary ? isGiftSlotLine(inBoxPrimary) : false,
              })
            : swapOutTitleForSources(
                swapSources.map((li) => ({
                  item: catalog.find((c) => c.id === li.itemId),
                  giftSlot: isGiftSlotLine(li),
                }))
              )
        }
      />
    </StorefrontChrome>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: MOBILE_GUTTER,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xxl,
    gap: spacing.xl,
  },
  similarBleed: {
    marginHorizontal: -MOBILE_GUTTER,
    alignSelf: 'stretch',
  },
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    minHeight: 280,
  },
  missing: {
    ...typeface('regular'),
    fontSize: typography.md,
    color: semanticColors.textSecondary,
    marginBottom: spacing.md,
  },
  missingLink: {
    ...typeface('medium'),
    fontSize: typography.sm,
    color: semanticColors.logoDark,
  },
  breadcrumb: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
  },
  crumbLink: {
    ...typeface('regular'),
    fontSize: typography.sm,
    color: semanticColors.goldMuted,
  },
  crumbSep: {
    ...typeface('regular'),
    fontSize: typography.sm,
    color: semanticColors.border,
  },
  crumbCurrent: {
    ...typeface('medium'),
    fontSize: typography.sm,
    color: semanticColors.logoDark,
    flexShrink: 1,
  },
  split: {
    flexDirection: 'column',
    gap: spacing.xxl,
  },
  splitDesktop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: PRODUCT_SPLIT_GUTTER,
  },
  galleryCol: { width: '100%' },
  galleryColDesktop: {
    flex: 0.55,
    maxWidth: '55%',
    minWidth: 0,
  },
  galleryColSticky: {
    alignSelf: 'flex-start',
    zIndex: 2,
    ...({ position: 'sticky', top: spacing.md } as object),
  },
  buy: {
    width: '100%',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  buyDesktop: {
    flex: 0.45,
    maxWidth: '42%',
    minWidth: 0,
    paddingTop: spacing.sm,
    paddingRight: spacing.md,
  },
  titleBlock: {
    alignItems: 'flex-start',
    gap: 6,
  },
  name: {
    ...typeface('medium'),
    fontSize: 32,
    color: semanticColors.logoDark,
    lineHeight: 38,
  },
  nameMobile: {
    fontSize: 24,
    lineHeight: 30,
  },
  author: {
    ...typeface('regular'),
    fontSize: typography.md,
    lineHeight: 24,
    color: semanticColors.textSecondary,
    maxWidth: 440,
  },
  desc: {
    ...typeface('regular'),
    fontSize: typography.md,
    lineHeight: 24,
    color: semanticColors.textSecondary,
    maxWidth: 440,
  },
  note: { marginTop: spacing.sm },
  followUpLink: {
    ...typeface('bold'),
    fontSize: typography.md,
    lineHeight: 24,
    color: semanticColors.logoDark,
    textDecorationLine: 'underline',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null),
  },
  howToLink: {
    alignSelf: 'flex-start',
    marginTop: spacing.xs,
  },
  howToLinkText: {
    ...typeface('medium'),
    fontSize: typography.md,
    lineHeight: 22,
    color: semanticColors.logoDark,
    textDecorationLine: 'underline',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null),
  },
  priceRule: {
    marginTop: 0,
    paddingTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: semanticColors.border,
    width: '100%',
  },
  ctaBlock: {
    alignSelf: 'flex-start',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  ctaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'stretch',
    alignSelf: 'flex-start',
    gap: spacing.sm,
  },
  /** Matches CartQtyStepper: 32pt pill, gold hairline, dark fill, gold label. */
  ctaCheckout: {
    minHeight: 32,
    borderRadius: borderRadius.pill,
    borderWidth: 0.5,
    borderColor: semanticColors.brand,
    backgroundColor: semanticColors.logoDark,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null),
  },
  ctaCheckoutInner: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ctaCheckoutText: {
    ...typeface('regular'),
    fontSize: 12,
    lineHeight: 14,
    color: semanticColors.textInverse,
    textAlign: 'center',
  },
  cta: {
    paddingVertical: 14,
    paddingHorizontal: spacing.lg,
    borderRadius: borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null),
  },
  ctaPrimary: {
    backgroundColor: semanticColors.logoDark,
  },
  ctaSecondary: {
    borderWidth: 1,
    borderColor: semanticColors.logoDark,
    backgroundColor: semanticColors.bgPrimary,
  },
  ctaDisabled: { opacity: 0.55 },
  ctaPrimaryText: {
    ...typeface('medium'),
    fontSize: 11,
    lineHeight: 14,
    color: semanticColors.textInverse,
    textAlign: 'center',
  },
  ctaSecondaryText: {
    ...typeface('medium'),
    fontSize: 11,
    lineHeight: 14,
    color: semanticColors.logoDark,
    textAlign: 'center',
  },
  qtyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: semanticColors.logoDark,
    borderRadius: borderRadius.md,
    paddingHorizontal: 6,
    minHeight: 42,
    backgroundColor: semanticColors.bgPrimary,
  },
  qtyBtn: {
    minWidth: 28,
    minHeight: 42,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null),
  },
  qtyBtnWide: { minWidth: 56, paddingHorizontal: 8 },
  qtyBtnText: {
    ...typeface('medium'),
    fontSize: 14,
    lineHeight: 16,
    color: semanticColors.logoDark,
  },
  qtyBtnTextWide: {
    fontSize: 11,
    lineHeight: 14,
    textTransform: 'lowercase',
    letterSpacing: -0.18,
  },
  qtyValue: {
    ...typeface('medium'),
    fontSize: 13,
    color: semanticColors.logoDark,
    minWidth: 16,
    textAlign: 'center',
  },
  shipNote: {
    ...typeface('regular'),
    fontSize: 11,
    lineHeight: 14,
    color: semanticColors.textSecondary,
    textAlign: 'left',
  },

  details: {
    width: '100%',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: semanticColors.border,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: semanticColors.border,
  },
  detailsToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null),
  },
  detailsHeading: {
    ...typeface('medium'),
    fontSize: typography.md,
    lineHeight: 22,
    color: semanticColors.logoDark,
    letterSpacing: -0.2,
  },
  detailsChevron: {
    transform: [{ rotate: '0deg' }],
  },
  detailsChevronOpen: {
    transform: [{ rotate: '180deg' }],
  },
  detailRow: {
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: semanticColors.border,
    gap: 4,
  },
  detailLabel: {
    ...typeface('medium'),
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    color: semanticColors.goldMuted,
  },
  detailValue: {
    ...typeface('regular'),
    fontSize: typography.md,
    lineHeight: 22,
    color: semanticColors.logoDark,
  },
});
