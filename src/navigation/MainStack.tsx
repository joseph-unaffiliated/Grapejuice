import React, { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { createStackNavigator } from '@react-navigation/stack';
import { CommonActions, useNavigation } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import type { MainStackParamList } from './types';
import { WebDesktopFrame } from '../components/layout/WebDesktopFrame';
import { MainTabs } from './MainTabs';
import { MyBoxScreen } from '../screens/main/MyBoxScreen';
import { AlaCarteStoreScreen } from '../screens/main/AlaCarteStoreScreen';
import { CatalogProductScreen } from '../screens/main/CatalogProductScreen';
import { StorefrontHomeScreen } from '../screens/storefront/StorefrontHomeScreen';
import { StorefrontCategoryScreen } from '../screens/storefront/StorefrontCategoryScreen';
import { StorefrontFavoritesScreen } from '../screens/storefront/StorefrontFavoritesScreen';
import { StorefrontOurStoryScreen } from '../screens/storefront/StorefrontOurStoryScreen';
import { StorefrontPassoverScreen } from '../screens/storefront/StorefrontPassoverScreen';
import { StorefrontHowToPlayDreidelScreen } from '../screens/storefront/StorefrontHowToPlayDreidelScreen';
import { StorefrontHowToLightCandlesScreen } from '../screens/storefront/StorefrontHowToLightCandlesScreen';
import { StorefrontPrivacyScreen } from '../screens/storefront/StorefrontPrivacyScreen';
import { StorefrontTermsScreen } from '../screens/storefront/StorefrontTermsScreen';
import { StorefrontCartScreen } from '../screens/storefront/StorefrontCartScreen';
import { BoxDiscountEligibilityScreen } from '../screens/main/BoxDiscountEligibilityScreen';
import { CheckoutScreen } from '../screens/main/CheckoutScreen';
import { UpdatePaymentScreen } from '../screens/main/UpdatePaymentScreen';
import { MarketplaceCheckoutScreen } from '../screens/storefront/MarketplaceCheckoutScreen';
import { OrderConfirmationScreen } from '../screens/main/OrderConfirmationScreen';
import { OrdersScreen } from '../screens/main/OrdersScreen';
import { DebriefScreen } from '../screens/debrief/DebriefScreen';
import { AboutHanukkahScreen } from '../screens/main/AboutHanukkahScreen';
import { HistoryScreen } from '../screens/main/HistoryScreen';
import { GiftGiveScreen } from '../screens/gift/GiftGiveScreen';
import { GiftGiverCustomizeScreen } from '../screens/gift/GiftGiverCustomizeScreen';
import { GiftClaimScreen } from '../screens/gift/GiftClaimScreen';
import { MyGiftsScreen } from '../screens/gift/MyGiftsScreen';
import { GiftBoxScreen } from '../screens/gift/GiftBoxScreen';
import { GiftBoxCheckoutScreen } from '../screens/gift/GiftBoxCheckoutScreen';
import { GiftResumePaymentScreen } from '../screens/gift/GiftResumePaymentScreen';
import { GiftRecipientRevealScreen } from '../screens/gift/GiftRecipientRevealScreen';
import { GiftSentConfirmationScreen } from '../screens/gift/GiftSentConfirmationScreen';
import { GiftLandingScreen } from '../screens/landing/GiftLandingScreen';
import { DynamicLandingScreen } from '../screens/landing/DynamicLandingScreen';
import { CulturalLandingScreen } from '../screens/landing/CulturalLandingScreen';
import { InterfaithLandingScreen } from '../screens/landing/InterfaithLandingScreen';
import { ConvenienceLandingScreen } from '../screens/landing/ConvenienceLandingScreen';
import { LastMinuteLandingScreen } from '../screens/landing/LastMinuteLandingScreen';
import { ForYourHomeLandingScreen } from '../screens/landing/ForYourHomeLandingScreen';
import { GuideScreen } from '../screens/main/GuideScreen';
import { KidGuideScreen } from '../screens/kids/KidGuideScreen';
import { ProfilesScreen } from '../screens/profiles/ProfilesScreen';
import { GrapeWobblePreviewScreen } from '../screens/dev/GrapeWobblePreviewScreen';
import { AdminCatalogScreen } from '../screens/admin/AdminCatalogScreen';
import { AdminCatalogItemScreen } from '../screens/admin/AdminCatalogItemScreen';
import { AdminBoxesScreen } from '../screens/admin/AdminBoxesScreen';
import { AdminPackingScreen } from '../screens/admin/AdminPackingScreen';
import { AdminPromotionsScreen } from '../screens/admin/AdminPromotionsScreen';
import { AdminPilotScreen } from '../screens/admin/AdminPilotScreen';
import { PilotInviteScreen } from '../screens/pilot/PilotInviteScreen';
import { SetPasswordScreen } from '../screens/account/SetPasswordScreen';
import { ConnectGoogleScreen } from '../screens/account/ConnectGoogleScreen';
import { AdminLandingsScreen } from '../screens/admin/AdminLandingsScreen';
import { AdminLandingEditorScreen } from '../screens/admin/AdminLandingEditorScreen';
import { PILOT_PARENT_ONLY, PILOT_HIDE_IN_APP_GUIDE } from '../constants/pilotFeatures';
import { useAuthStore } from '../stores/authStore';
import { authReturnSkipsBoxOnboarding, useAuthFlowStore } from '../stores/authFlowStore';
import { useGuestSessionStore } from '../stores/guestSessionStore';
import { useSession } from '../context/SessionContext';
import { usersService } from '../services/firestore/users';
import { consumePendingMainNav, peekPendingMainNav, resetRootToMainScreen } from './pendingMainNav';
import { navigationRef } from './navigationRef';
import { AdminControlPanel } from '../components/storefront/AdminControlPanel';
import { getBootLocation } from './bootLocation';
import { landingAudienceFromPath } from '../constants/landingAudiences';
import { normalizeLandingPath } from '../constants/landingPaths';
import {
  giftGiveParamsFromDraft,
  isGiftCustomizePath,
  isGiftGivePath,
  readGiftStepFromWindow,
} from './giftFlowLink';
import { contentRouteFromPath } from './contentLink';
import { readPersistedPilotToken, readPilotTokenFromPath } from './pilotLink';
import { isDebriefPath, readDebriefTokenFromPath } from './debriefLink';
import { readStorePathFromBoot } from './storeLink';
import {
  DEFAULT_STOREFRONT_CATEGORY,
  resolveStorefrontCategorySlug,
} from '../constants/storefrontCategories';
import { useGiftIntentStore } from '../stores/giftIntentStore';
import { DEFAULT_GIFT_CHILDREN } from '../screens/gift/giftGiveTypes';

const Stack = createStackNavigator<MainStackParamList>();

const DEFAULT_MAIN_ROUTE: keyof MainStackParamList =
  Platform.OS === 'web' ? 'StorefrontHome' : 'MainTabs';

/**
 * Prefer onboarding handoff (My Box / leave target) over the web storefront
 * default. Peek only — consume after the stack has mounted on that route.
 */
function readHandoffInitialRoute(): keyof MainStackParamList {
  const pending = peekPendingMainNav();
  if (pending?.screen && !pending.tab) return pending.screen;
  const pendingReturn = useAuthFlowStore.getState().pendingReturn;
  if (pendingReturn === 'MyBox') return 'MyBox';
  if (pendingReturn === 'Checkout') return 'Checkout';
  if (pendingReturn === 'MarketplaceCheckout') return 'MarketplaceCheckout';
  if (pendingReturn === 'GiftGiverCustomize') return 'GiftGiverCustomize';
  if (pendingReturn === 'GiftGive') return 'GiftGive';
  if (pendingReturn === 'GiftClaim') return 'GiftClaim';
  if (useAuthFlowStore.getState().pendingGiftClaimToken) return 'GiftClaim';
  if (pendingReturn === 'PilotInvite') return 'PilotInvite';
  if (useGuestSessionStore.getState().openMyBoxAfterReveal) return 'MyBox';
  const bootPath = getBootLocation()?.pathname;
  if (bootPath && isGiftCustomizePath(bootPath)) return 'GiftGiverCustomize';
  if (bootPath && isGiftGivePath(bootPath)) return 'GiftGive';
  // Refresh on /box must not land on StorefrontHome (that rewrites the URL).
  if (bootPath) {
    const normalized = bootPath.replace(/\/$/, '') || '/';
    if (normalized === '/box' || normalized === '/my-box') return 'MyBox';
    if (normalized === '/checkout') return 'Checkout';
    if (readPilotTokenFromPath(normalized)) return 'PilotInvite';
    if (isDebriefPath(normalized)) return 'Debrief';
    const contentRoute = contentRouteFromPath(normalized);
    if (contentRoute) return contentRoute;
    const store = readStorePathFromBoot();
    if (store?.kind === 'category') {
      if (store.category === 'favorites') return 'StorefrontFavorites';
      return 'StorefrontCategory';
    }
  }
  const bootAudience = bootLandingAudience();
  if (bootAudience?.id === 'gift') return 'GiftLanding';
  if (bootAudience) return 'DynamicLanding';
  return DEFAULT_MAIN_ROUTE;
}

function bootLandingAudience() {
  if (Platform.OS !== 'web') return null;
  const pathname = getBootLocation()?.pathname;
  if (!pathname) return null;
  return landingAudienceFromPath(normalizeLandingPath(pathname));
}

function resetToScreen(
  navigation: StackNavigationProp<MainStackParamList>,
  screen: keyof MainStackParamList,
  params?: object
) {
  navigation.dispatch(
    CommonActions.reset({
      index: 0,
      routes: [params ? { name: screen, params } : { name: screen }],
    })
  );
}

function GuestBoxRevealHandler({ alreadyOnMyBox }: { alreadyOnMyBox: boolean }) {
  const navigation = useNavigation<StackNavigationProp<MainStackParamList>>();
  const openMyBoxAfterReveal = useGuestSessionStore((s) => s.openMyBoxAfterReveal);
  const consumeOpenMyBoxAfterReveal = useGuestSessionStore((s) => s.consumeOpenMyBoxAfterReveal);

  useEffect(() => {
    if (!openMyBoxAfterReveal) return;
    consumeOpenMyBoxAfterReveal();
    if (alreadyOnMyBox) return;
    resetToScreen(navigation, 'MyBox');
  }, [openMyBoxAfterReveal, consumeOpenMyBoxAfterReveal, navigation, alreadyOnMyBox]);

  return null;
}

/** Applies MainStack destinations queued while the root gate was Onboarding. */
function PendingMainNavHandler({ honoredInitial }: { honoredInitial: keyof MainStackParamList }) {
  const navigation = useNavigation<StackNavigationProp<MainStackParamList>>();

  useEffect(() => {
    let attempts = 0;
    const id = setInterval(() => {
      attempts += 1;
      if (!navigationRef.isReady()) {
        if (attempts > 40) clearInterval(id);
        return;
      }
      const nav = peekPendingMainNav();
      if (!nav) {
        if (attempts > 40) clearInterval(id);
        return;
      }
      // Initial route already matched the handoff — just clear the queue.
      if (!nav.tab && nav.screen === honoredInitial) {
        consumePendingMainNav();
        clearInterval(id);
        return;
      }
      consumePendingMainNav();
      clearInterval(id);
      if (nav.tab) {
        navigation.navigate('MainTabs', {
          screen: nav.tab,
          params: nav.tabParams as never,
        });
        return;
      }
      // Reset so we don't leave StorefrontHome underneath after onboarding.
      resetToScreen(navigation, nav.screen, nav.params as object | undefined);
    }, 50);
    return () => clearInterval(id);
  }, [navigation, honoredInitial]);

  return null;
}

function AuthReturnHandler({ alreadyOnTarget }: { alreadyOnTarget: boolean }) {
  const navigation = useNavigation<StackNavigationProp<MainStackParamList>>();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const user = useAuthStore((s) => s.user);
  const pendingReturn = useAuthFlowStore((s) => s.pendingReturn);
  const pendingGiftClaimToken = useAuthFlowStore((s) => s.pendingGiftClaimToken);
  const clearPending = useAuthFlowStore((s) => s.clearPending);
  const { profile, refresh, needsOnboarding, needsBoxReveal } = useSession();

  useEffect(() => {
    if (!isAuthenticated || !pendingReturn) return;
    // My Box / gift give / gift customize return are owned by AuthResumeMainEffect so
    // pendingReturn stays set until that screen is actually showing.
    if (
      pendingReturn === 'MyBox' ||
      pendingReturn === 'GiftGiverCustomize' ||
      pendingReturn === 'GiftGive'
    ) {
      return;
    }

    let healInFlight = false;
    let attempts = 0;
    const id = setInterval(() => {
      attempts += 1;
      if (!navigationRef.isReady()) {
        if (attempts > 80) clearInterval(id);
        return;
      }

      const dest = useAuthFlowStore.getState().pendingReturn;
      if (!dest) {
        clearInterval(id);
        return;
      }

      // Heal before clearing pending — otherwise RootRoutes can remount Onboarding
      // the instant MarketplaceCheckout / Stay / etc. pendingReturn is gone.
      if (
        authReturnSkipsBoxOnboarding(dest) &&
        (needsOnboarding || needsBoxReveal || !profile?.onboardingComplete)
      ) {
        if (!healInFlight && user) {
          healInFlight = true;
          void usersService
            .upsert(user.uid, {
              onboardingComplete: true,
              boxRevealComplete: true,
            })
            .then(() => refresh({ silent: true }))
            .finally(() => {
              healInFlight = false;
            });
        }
        if (attempts > 80) {
          clearInterval(id);
        }
        return;
      }

      clearInterval(id);

      // Nav sign in/up has no destination — the user keeps the screen they were on.
      if (dest === 'Stay' || alreadyOnTarget) {
        clearPending();
        return;
      }

      const giftToken = useAuthFlowStore.getState().pendingGiftClaimToken;
      clearPending();
      if (dest === 'Checkout') {
        resetRootToMainScreen('Checkout');
        return;
      }
      if (dest === 'MarketplaceCheckout') {
        resetRootToMainScreen('MarketplaceCheckout');
        return;
      }
      if (dest === 'Rav') {
        navigation.navigate('MainTabs', { screen: 'Rav' });
        return;
      }
      if (dest === 'Account') {
        navigation.navigate('MainTabs', { screen: 'Account' });
        return;
      }
      if (dest === 'Orders') {
        navigation.navigate('Orders');
        return;
      }
      if (dest === 'MyGifts') {
        navigation.navigate('MyGifts');
        return;
      }
      if (dest === 'Profiles') {
        if (PILOT_PARENT_ONLY) {
          navigation.navigate('MainTabs', { screen: 'Account' });
        } else {
          navigation.navigate('Profiles');
        }
        return;
      }
      if (dest === 'GiftClaim') {
        if (giftToken) navigation.navigate('GiftClaim', { token: giftToken });
        return;
      }
      if (dest === 'PilotInvite') {
        navigation.navigate('PilotInvite', { token: readPersistedPilotToken() ?? undefined });
        return;
      }
      if (dest === 'History') {
        navigation.navigate('History');
      }
    }, 50);
    return () => clearInterval(id);
  }, [
    isAuthenticated,
    pendingReturn,
    pendingGiftClaimToken,
    clearPending,
    navigation,
    alreadyOnTarget,
    needsOnboarding,
    needsBoxReveal,
    profile?.onboardingComplete,
    refresh,
    user,
  ]);

  return null;
}

export function MainStack() {
  // Capture once per Main mount (gate switch). Web defaults to storefront unless
  // onboarding queued a handoff — e.g. build splash → My Box.
  const initialRouteName = useRef(readHandoffInitialRoute()).current;
  const pendingAtMount = peekPendingMainNav();
  const giftDraftAtMount =
    initialRouteName === 'GiftGiverCustomize'
      ? useAuthFlowStore.getState().pendingGiftCustomize ??
        (() => {
          const intent = useGiftIntentStore.getState();
          if (intent.status === 'incomplete' && intent.draft?.form) {
            return {
              form: { ...intent.draft.form, giftPath: 'customize' as const },
              childDrafts: intent.draft.childDrafts ?? DEFAULT_GIFT_CHILDREN,
              lineItems: intent.draft.lineItems,
            };
          }
          return {
            form: {
              recipientEmail: '',
              giverName: '',
              message: '',
              giftPath: 'customize' as const,
            },
            childDrafts: DEFAULT_GIFT_CHILDREN,
          };
        })()
      : initialRouteName === 'GiftGive'
        ? (() => {
            const authDraft = useAuthFlowStore.getState().pendingGiftGive;
            if (authDraft) {
              return {
                form: authDraft.form,
                childDrafts: authDraft.childDrafts,
                initialGiftPath: authDraft.form.giftPath,
                autoStartPayment: true,
              };
            }
            const intent = useGiftIntentStore.getState();
            return (
              giftGiveParamsFromDraft(
                intent.status === 'incomplete' ? intent.draft : null,
                readGiftStepFromWindow()
              ) ?? null
            );
          })()
        : initialRouteName === 'GiftClaim'
          ? { token: useAuthFlowStore.getState().pendingGiftClaimToken ?? undefined }
          : initialRouteName === 'PilotInvite'
            ? {
                token:
                  readPilotTokenFromPath(getBootLocation()?.pathname ?? '') ??
                  readPersistedPilotToken() ??
                  undefined,
              }
            : initialRouteName === 'Debrief'
              ? {
                  token: readDebriefTokenFromPath(getBootLocation()?.pathname ?? '') ?? undefined,
                }
              : null;
  const bootLandingAtMount =
    initialRouteName === 'DynamicLanding'
      ? (() => {
          const audience = bootLandingAudience();
          return audience && audience.id !== 'gift'
            ? { landingId: audience.id }
            : null;
        })()
      : null;
  const bootStoreAtMount =
    initialRouteName === 'StorefrontCategory'
      ? (() => {
          const store = readStorePathFromBoot();
          if (!store || store.kind !== 'category') return null;
          return {
            category: resolveStorefrontCategorySlug(
              store.category || DEFAULT_STOREFRONT_CATEGORY
            ),
            ...(store.q ? { q: store.q } : null),
            ...(store.avail ? { avail: store.avail } : null),
            ...(store.style ? { style: store.style } : null),
          };
        })()
      : null;
  const initialParams =
    pendingAtMount?.screen === initialRouteName
      ? pendingAtMount.params
      : giftDraftAtMount ?? bootLandingAtMount ?? bootStoreAtMount ?? undefined;

  return (
    <WebDesktopFrame>
      <GuestBoxRevealHandler alreadyOnMyBox={initialRouteName === 'MyBox'} />
      <PendingMainNavHandler honoredInitial={initialRouteName} />
      <AuthReturnHandler alreadyOnTarget={initialRouteName === 'MyBox'} />
      <AdminControlPanel />
      <Stack.Navigator
        initialRouteName={initialRouteName}
        screenOptions={{
          headerShown: false,
          ...(Platform.OS === 'web' ? { cardStyle: { overflow: 'visible' as const } } : {}),
        }}
      >
        <Stack.Screen name="MainTabs" component={MainTabs} options={{ title: 'Home' }} />
        <Stack.Screen name="MyBox" component={MyBoxScreen} options={{ title: 'My Box' }} />
        <Stack.Screen
          name="StorefrontCart"
          component={StorefrontCartScreen}
          options={{ title: 'Cart' }}
        />
        {!PILOT_HIDE_IN_APP_GUIDE ? (
          <Stack.Screen name="Guide" component={GuideScreen} options={{ title: 'Guide' }} />
        ) : null}
        {!PILOT_PARENT_ONLY ? (
          <>
            <Stack.Screen name="KidGuide" component={KidGuideScreen} options={{ title: 'Guide' }} />
            <Stack.Screen name="Profiles" component={ProfilesScreen} options={{ title: 'Profiles' }} />
          </>
        ) : null}
        <Stack.Screen
          name="AlaCarteStore"
          component={AlaCarteStoreScreen}
          options={{ title: 'À la carte' }}
        />
        <Stack.Screen
          name="StorefrontHome"
          component={StorefrontHomeScreen}
          options={{ title: 'Store' }}
        />
        <Stack.Screen
          name="StorefrontFavorites"
          component={StorefrontFavoritesScreen}
          options={{ title: 'Favorites' }}
        />
        <Stack.Screen
          name="StorefrontCategory"
          component={StorefrontCategoryScreen}
          options={{ title: 'Store' }}
          // Distinct stack entries per aisle so Back / URL history track category changes.
          getId={({ params }) => params?.category ?? 'collection'}
          initialParams={
            initialRouteName === 'StorefrontCategory'
              ? (initialParams as
                  | {
                      category: string;
                      q?: string;
                      avail?: 'buy-now' | 'box-only' | 'in-stock' | 'all';
                      style?: 'collection' | 'kids' | 'all';
                    }
                  | undefined)
              : undefined
          }
        />
        <Stack.Screen
          name="StorefrontOurStory"
          component={StorefrontOurStoryScreen}
          options={{ title: 'Our Story' }}
        />
        <Stack.Screen
          name="StorefrontPassover"
          component={StorefrontPassoverScreen}
          options={{ title: 'Passover 2027' }}
        />
        <Stack.Screen
          name="StorefrontHowToPlayDreidel"
          component={StorefrontHowToPlayDreidelScreen}
          options={{ title: 'How to play dreidel' }}
        />
        <Stack.Screen
          name="StorefrontHowToLightCandles"
          component={StorefrontHowToLightCandlesScreen}
          options={{ title: 'How to light candles' }}
        />
        <Stack.Screen
          name="StorefrontPrivacy"
          component={StorefrontPrivacyScreen}
          options={{ title: 'Privacy Policy' }}
        />
        <Stack.Screen
          name="StorefrontTerms"
          component={StorefrontTermsScreen}
          options={{ title: 'Terms of Use and Sale' }}
        />
        <Stack.Screen
          name="CatalogProduct"
          component={CatalogProductScreen}
          options={{ title: 'Product' }}
          initialParams={
            initialRouteName === 'CatalogProduct'
              ? (initialParams as MainStackParamList['CatalogProduct'] | undefined)
              : undefined
          }
        />
        <Stack.Screen
          name="BoxDiscountEligibility"
          component={BoxDiscountEligibilityScreen}
          options={{ title: 'Box discount' }}
        />
        <Stack.Screen name="Checkout" component={CheckoutScreen} options={{ title: 'Checkout' }} />
        <Stack.Screen
          name="UpdatePayment"
          component={UpdatePaymentScreen}
          options={{ title: 'Update payment' }}
        />
        <Stack.Screen
          name="MarketplaceCheckout"
          component={MarketplaceCheckoutScreen}
          options={{ title: 'Checkout' }}
        />
        <Stack.Screen
          name="OrderConfirmation"
          component={OrderConfirmationScreen}
          options={{ title: 'Order confirmed' }}
        />
        <Stack.Screen name="Orders" component={OrdersScreen} options={{ title: 'Orders' }} />
        <Stack.Screen name="MyGifts" component={MyGiftsScreen} options={{ title: 'My Gifts' }} />
        <Stack.Screen
          name="GiftBox"
          component={GiftBoxScreen}
          options={{ title: 'Gift box' }}
          initialParams={
            initialRouteName === 'GiftBox'
              ? (initialParams as MainStackParamList['GiftBox'] | undefined)
              : undefined
          }
        />
        <Stack.Screen
          name="GiftBoxCheckout"
          component={GiftBoxCheckoutScreen}
          options={{ title: 'Gift checkout' }}
        />
        <Stack.Screen
          name="GiftResumePayment"
          component={GiftResumePaymentScreen}
          options={{ title: 'Gift payment' }}
        />
        <Stack.Screen
          name="Debrief"
          component={DebriefScreen}
          options={{ title: 'Hanukkah debrief' }}
          initialParams={
            initialRouteName === 'Debrief'
              ? (initialParams as MainStackParamList['Debrief'] | undefined)
              : undefined
          }
        />
        <Stack.Screen
          name="AboutHanukkah"
          component={AboutHanukkahScreen}
          options={{ title: 'About Hanukkah' }}
        />
        <Stack.Screen name="History" component={HistoryScreen} options={{ title: 'History' }} />
        <Stack.Screen
          name="GiftLanding"
          component={GiftLandingScreen}
          options={{ title: 'Give a gift' }}
        />
        <Stack.Screen
          name="DynamicLanding"
          component={DynamicLandingScreen}
          options={{ title: 'Landing' }}
          initialParams={
            initialRouteName === 'DynamicLanding'
              ? (initialParams as { landingId: string } | undefined)
              : undefined
          }
        />
        <Stack.Screen
          name="CulturalLanding"
          component={CulturalLandingScreen}
          options={{ title: 'Jewish, your way' }}
        />
        <Stack.Screen
          name="InterfaithLanding"
          component={InterfaithLandingScreen}
          options={{ title: 'Interfaith homes' }}
        />
        <Stack.Screen
          name="ConvenienceLanding"
          component={ConvenienceLandingScreen}
          options={{ title: 'Easy delivery' }}
        />
        <Stack.Screen
          name="LastMinuteLanding"
          component={LastMinuteLandingScreen}
          options={{ title: 'Last-minute ready' }}
        />
        <Stack.Screen
          name="ForYourHomeLanding"
          component={ForYourHomeLandingScreen}
          options={{ title: 'For your home' }}
        />
        <Stack.Screen
          name="GiftGive"
          component={GiftGiveScreen}
          options={{ title: 'Give a gift' }}
          initialParams={
            initialRouteName === 'GiftGive'
              ? (initialParams as MainStackParamList['GiftGive'] | undefined)
              : undefined
          }
        />
        <Stack.Screen
          name="GiftGiverCustomize"
          component={GiftGiverCustomizeScreen}
          options={{ title: 'Customize gift' }}
          initialParams={
            initialRouteName === 'GiftGiverCustomize'
              ? (initialParams as MainStackParamList['GiftGiverCustomize'] | undefined)
              : undefined
          }
        />
        <Stack.Screen
          name="GiftSentConfirmation"
          component={GiftSentConfirmationScreen}
          options={{ title: 'Gift sent' }}
        />
        <Stack.Screen name="GiftClaim" component={GiftClaimScreen} options={{ title: 'Claim gift' }} />
        <Stack.Screen
          name="PilotInvite"
          component={PilotInviteScreen}
          options={{ title: 'Pilot Participants' }}
          initialParams={
            initialRouteName === 'PilotInvite'
              ? (initialParams as MainStackParamList['PilotInvite'] | undefined)
              : undefined
          }
        />
        <Stack.Screen
          name="GiftRecipientReveal"
          component={GiftRecipientRevealScreen}
          options={{ title: 'Your gift' }}
        />
        <Stack.Screen
          name="SetPassword"
          component={SetPasswordScreen}
          options={{ title: 'Set a password' }}
        />
        <Stack.Screen
          name="ConnectGoogle"
          component={ConnectGoogleScreen}
          options={{ title: 'Connect Google' }}
        />
        <Stack.Screen
          name="AdminCatalog"
          component={AdminCatalogScreen}
          options={{ title: 'Catalog admin' }}
        />
        <Stack.Screen
          name="AdminCatalogItem"
          component={AdminCatalogItemScreen}
          options={{ title: 'Edit catalog item' }}
        />
        <Stack.Screen
          name="AdminBoxes"
          component={AdminBoxesScreen}
          options={{ title: 'Orders and Inventory' }}
        />
        <Stack.Screen
          name="AdminPacking"
          component={AdminPackingScreen}
          options={{ title: 'Packing' }}
        />
        <Stack.Screen
          name="AdminPromotions"
          component={AdminPromotionsScreen}
          options={{ title: 'Promotions' }}
        />
        <Stack.Screen
          name="AdminPilot"
          component={AdminPilotScreen}
          options={{ title: 'Pilot Participants' }}
        />
        <Stack.Screen
          name="AdminLandings"
          component={AdminLandingsScreen}
          options={{ title: 'Marketing landings' }}
        />
        <Stack.Screen
          name="AdminLandingEditor"
          component={AdminLandingEditorScreen}
          options={{ title: 'Edit landing' }}
        />
        {__DEV__ ? (
          <Stack.Screen
            name="GrapeWobblePreview"
            component={GrapeWobblePreviewScreen}
            options={{ title: 'Grape wobble' }}
          />
        ) : null}
      </Stack.Navigator>
    </WebDesktopFrame>
  );
}
