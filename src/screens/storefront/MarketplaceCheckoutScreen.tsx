import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import Constants from 'expo-constants';
import { useStripe } from '@stripe/stripe-react-native';
import { useSession } from '../../hooks/useSession';
import { useAuthStore } from '../../stores/authStore';
import { useMarketplaceCartStore } from '../../stores/marketplaceCartStore';
import { useMockFlowStore } from '../../stores/mockFlowStore';
import {
  createMarketplaceCheckout,
  type CheckoutSignIn,
} from '../../services/checkout/createMarketplaceCheckout';
import { signInAfterCheckout } from './checkoutSignIn';
import { formatDollars } from '../../services/box/buildDefaultBox';
import type { MainStackParamList } from '../../navigation/types';
import { BrandLoadingMark } from '../../components/brand/BrandLoadingMark';
import { ButtonLoadingLabel } from '../../components/brand/ButtonLoadingLabel';
import { spacing, typography, borderRadius, typeface } from '../../constants/theme';
import { useThemeMode } from '../../context/ThemeContext';
import type { SemanticColors } from '../../constants/themeMode';
import { CheckoutOrderSummary } from '../main/checkout/CheckoutOrderSummary';
import { CheckoutAddressFields } from '../main/checkout/CheckoutAddressFields';
import { useAddressDeliverability } from '../main/checkout/useAddressDeliverability';
import { useArrivesByWithWait } from '../../hooks/useArrivesByWithWait';
import { shopCommerceOpen, useStorefrontHomeMode } from '../../hooks/useStorefrontHomeMode';
import { useStorefrontInterest } from '../../hooks/useStorefrontInterest';
import {
  PASSOVER_NOTIFY_INTEREST,
  PRE_REGISTER_PASSOVER_CTA_LABEL,
  PRE_REGISTERED_CTA_LABEL,
  SHOP_SEASON_CLOSED_LABEL,
  SHOP_SEASON_CLOSED_NOTE,
} from '../../constants/pilotHolidays';
import { getHanukkahConfig, peekHanukkahConfig } from '../../services/firestore/config';
import { StorefrontChrome } from '../../components/storefront/StorefrontChrome';
import { useMarketplaceCheckout } from './useMarketplaceCheckout';
import { isValidEmail, type ShippingAddressFieldErrors } from '../../utils/formValidation';
import type { ShippingAddress } from '../../types/pilot';
import {
  marketplaceCheckoutErrorMessage,
  marketplaceCheckoutNotify,
} from './marketplaceCheckoutNotify';

export function MarketplaceCheckoutScreen() {
  return (
    <StorefrontChrome bodyMode="fill" hideServicesNav>
      <MarketplaceCheckoutBody />
    </StorefrontChrome>
  );
}

function MarketplaceCheckoutBody() {
  const navigation = useNavigation<StackNavigationProp<MainStackParamList>>();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const { household, loading: sessionLoading } = useSession();
  const clearCart = useMarketplaceCartStore((s) => s.clear);
  const { initPaymentSheet, presentPaymentSheet } = useStripe();
  const { colors } = useThemeMode();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const skipShipStation = useMockFlowStore((s) => s.active);
  const arrival = useArrivesByWithWait();
  const [lockAt, setLockAt] = useState<string | null>(() => peekHanukkahConfig()?.lockAt ?? null);
  const [startsOn, setStartsOn] = useState<string | null>(
    () => peekHanukkahConfig()?.startsOn ?? null
  );
  const homeMode = useStorefrontHomeMode(lockAt, startsOn);
  const shopMode = homeMode === 'shop';
  const seasonClosed = shopMode && !shopCommerceOpen(homeMode);
  const passoverInterest = useStorefrontInterest(PASSOVER_NOTIFY_INTEREST);

  const {
    lineItems,
    catalog,
    address,
    updateAddress,
    loading: catalogLoading,
    total,
    validateAddress,
    normalizedAddress,
    subtotal,
    shippingCents,
    taxCents,
    giftCreditApplied,
    platformCreditApplied,
  } = useMarketplaceCheckout();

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

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [addressFieldErrors, setAddressFieldErrors] = useState<ShippingAddressFieldErrors>({});
  const [guestEmail, setGuestEmail] = useState('');

  const onAddressChange = (patch: Partial<ShippingAddress>) => {
    setAddressFieldErrors((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(patch) as (keyof typeof patch)[]) {
        if (key in next) delete next[key as keyof ShippingAddressFieldErrors];
      }
      return next;
    });
    if (Object.keys(patch).length) setFormError(null);
    updateAddress(patch);
  };
  const deliverability = useAddressDeliverability(address, onAddressChange);

  const extra = Constants.expoConfig?.extra as Record<string, string | undefined> | undefined;
  const stripeKey = extra?.stripePublishableKey ?? '';

  const finishOrder = useCallback(
    (orderId: string, charged: boolean, signIn: CheckoutSignIn | null | undefined) => {
      clearCart();
      const params = { orderId, charged, ...(signIn?.kind === 'email' ? { emailedLink: true } : {}) };
      navigation.replace('OrderConfirmation', params);
      void signInAfterCheckout(orderId, signIn, params);
    },
    [clearCart, navigation]
  );

  const placeOrder = async () => {
    setFormError(null);

    if (isAuthenticated) {
      if (sessionLoading) {
        setFormError('Loading your account — try again in a moment.');
        return;
      }
      if (!household?.id) {
        setFormError('We could not load your household. Refresh and try again.');
        return;
      }
    } else if (!isValidEmail(guestEmail)) {
      setFormError('Enter a valid email so we can send your receipt.');
      return;
    }

    const addressResult = validateAddress();
    if (!addressResult.ok) {
      setAddressFieldErrors(addressResult.fields);
      setFormError(addressResult.message);
      return;
    }
    setAddressFieldErrors({});
    const verdict = await deliverability.verify();
    if (!verdict.ok) {
      setAddressFieldErrors(verdict.fields);
      setFormError(verdict.message);
      return;
    }
    if (!lineItems.length) {
      setFormError('Your cart is empty.');
      return;
    }

    if (total > 0 && !stripeKey) {
      marketplaceCheckoutNotify(
        'Not configured',
        'Add EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY to .env'
      );
      return;
    }

    setSubmitting(true);
    try {
      const result = await createMarketplaceCheckout(
        isAuthenticated ? household?.id ?? null : null,
        normalizedAddress(),
        lineItems.map((li) => ({ itemId: li.itemId, quantity: li.quantity ?? 1 })),
        { skipShipStation, email: isAuthenticated ? undefined : guestEmail.trim() }
      );

      if (
        result.status === 'committed' ||
        result.status === 'confirmed' ||
        result.totalCents === 0
      ) {
        finishOrder(result.orderId, result.status === 'confirmed', result.signIn);
        return;
      }

      if (!result.clientSecret) {
        setFormError('Payment could not be started. Try again.');
        return;
      }

      const chargeNow = result.intent === 'payment';
      const { error: initError } = await initPaymentSheet({
        ...(chargeNow
          ? { paymentIntentClientSecret: result.clientSecret }
          : { setupIntentClientSecret: result.clientSecret }),
        merchantDisplayName: 'Grapejuice',
      });
      if (initError) {
        throw new Error(initError.message ?? 'Could not open payment.');
      }

      const { error: presentError } = await presentPaymentSheet();
      if (presentError) {
        if (presentError.code !== 'Canceled') {
          throw new Error(presentError.message ?? 'Payment failed.');
        }
        return;
      }

      finishOrder(result.orderId, chargeNow, result.signIn);
    } catch (e) {
      const msg = marketplaceCheckoutErrorMessage(e);
      setFormError(msg);
      marketplaceCheckoutNotify('Error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (catalogLoading || (isAuthenticated && sessionLoading)) {
    return (
      <View style={styles.centered}>
        <BrandLoadingMark color={colors.brand} />
      </View>
    );
  }

  if (seasonClosed) {
    return (
      <View style={styles.centered}>
        <Text style={styles.title}>{SHOP_SEASON_CLOSED_LABEL}</Text>
        <Text style={styles.emptyText}>{SHOP_SEASON_CLOSED_NOTE}</Text>
        <TouchableOpacity onPress={() => passoverInterest.toggle()} style={styles.backRow}>
          <Text style={styles.backLink}>
            {passoverInterest.marked ? PRE_REGISTERED_CTA_LABEL : PRE_REGISTER_PASSOVER_CTA_LABEL}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => navigation.navigate('StorefrontHome')}>
          <Text style={styles.backLink}>Browse the collection</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (!lineItems.length) {
    return (
      <View style={styles.centered}>
        <Text style={styles.emptyText}>Your cart is empty.</Text>
        <TouchableOpacity onPress={() => navigation.navigate('StorefrontCart')}>
          <Text style={styles.backLink}>Back to cart</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backRow}>
        <Text style={styles.backLink}>← Back to cart</Text>
      </TouchableOpacity>

      <Text style={styles.title}>Checkout</Text>
      <Text style={styles.chargeBanner}>
        {shopMode
          ? 'You’ll be charged today. Shipping is free.'
          : `${arrival} These items ship with our Hanukkah boxes.`}
      </Text>

      <CheckoutOrderSummary
        lineItems={lineItems}
        total={total}
        subtotal={subtotal}
        shippingCents={shippingCents}
        taxCents={taxCents}
        boxPriceCents={0}
        catalog={catalog}
        giftCreditApplied={giftCreditApplied}
        platformCreditApplied={platformCreditApplied}
        marketplaceOnly
      />

      {!isAuthenticated ? (
        <>
          <Text style={styles.emailLabel}>Email</Text>
          <TextInput
            style={styles.emailInput}
            value={guestEmail}
            onChangeText={(value) => {
              setGuestEmail(value);
              setFormError(null);
            }}
            placeholder="you@email.com"
            placeholderTextColor={colors.textTertiary}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            accessibilityLabel="Email, required"
          />
        </>
      ) : null}
      <CheckoutAddressFields
        address={address}
        onChange={onAddressChange}
        fieldErrors={addressFieldErrors}
        {...deliverability.fieldsProps}
      />

      {formError ? <Text style={styles.formError}>{formError}</Text> : null}

      <TouchableOpacity
        style={[styles.cta, submitting && styles.ctaDisabled]}
        onPress={() => void placeOrder()}
        disabled={submitting}
        accessibilityRole="button"
        accessibilityLabel="Place order"
      >
        <ButtonLoadingLabel
          label={total > 0 ? `Place order · ${formatDollars(total)}` : 'Place order'}
          loading={submitting || deliverability.checking}
          loaderColor={colors.goldMuted}
          labelStyle={styles.ctaText}
        />
      </TouchableOpacity>
    </ScrollView>
  );
}

function createStyles(colors: SemanticColors) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bgPrimary },
    content: {
      padding: spacing.lg,
      paddingTop: spacing.xxl,
      paddingBottom: 120,
    },
    authContent: {
      padding: spacing.lg,
      paddingTop: spacing.xxl,
      paddingBottom: 120,
    },
    centered: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.lg,
      backgroundColor: colors.bgPrimary,
    },
    backRow: { marginBottom: spacing.md },
    backLink: {
      color: colors.brand,
      fontSize: typography.md,
      ...typeface('medium'),
    },
    title: {
      fontSize: typography.titleLg,
      color: colors.textPrimary,
      letterSpacing: -0.32,
      marginBottom: spacing.sm,
      ...typeface('regular'),
    },
    chargeBanner: {
      backgroundColor: colors.brandLight,
      padding: spacing.md,
      borderRadius: borderRadius.md,
      color: colors.textSecondary,
      marginBottom: spacing.lg,
      fontSize: typography.md,
      lineHeight: typography.md * 1.4,
      ...typeface('regular'),
    },
    emailLabel: {
      fontSize: typography.sm,
      color: colors.textSecondary,
      marginTop: spacing.lg,
      marginBottom: spacing.xs,
      ...typeface('medium'),
    },
    emailInput: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: borderRadius.md,
      padding: spacing.md,
      fontSize: typography.md,
      color: colors.textPrimary,
      backgroundColor: colors.bgElevated,
      marginBottom: spacing.xs,
      ...typeface('regular'),
    },
    formError: {
      marginTop: spacing.md,
      fontSize: typography.md,
      color: colors.error ?? '#B91C1C',
      lineHeight: typography.md * 1.4,
      ...typeface('regular'),
    },
    cta: {
      backgroundColor: colors.textPrimary,
      padding: spacing.md,
      borderRadius: borderRadius.md,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: spacing.lg,
    },
    ctaDisabled: { opacity: 0.5 },
    ctaText: {
      color: colors.goldMuted,
      fontWeight: '700',
    },
    emptyText: {
      textAlign: 'center',
      color: colors.textSecondary,
      marginBottom: spacing.md,
      fontSize: typography.md,
      ...typeface('regular'),
    },
  });
}
