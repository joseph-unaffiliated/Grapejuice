import type { NavigatorScreenParams } from '@react-navigation/native';
import type { BoxLineItem } from '../types/pilot';
import type {
  GiftChildDraft,
  GiftGiveFormValues,
  GiftPath,
  GiftStep,
} from '../screens/gift/giftGiveTypes';

export type AuthStackParamList = {
  Welcome: undefined;
  SignIn: undefined;
  SignInEmail: { email?: string } | undefined;
  ForgotPassword: { email?: string } | undefined;
  ResetPasswordConfirm: { oobCode?: string } | undefined;
  SignUp: undefined;
  SignUpEmail: undefined;
};

export type MainTabsParamList = {
  Home: undefined;
  Rav:
    | {
        /** Auto-sends as the user's first message (SearchPill / Ask Rav). */
        initialMessage?: string;
        /**
         * Seeds Rav's opening bubble only — does not send.
         * Composer stays empty/focused so the user can ask a follow-up (e.g. PDP category blurb).
         */
        openingAssistantMessage?: string;
        /** Start a fresh thread (Home search, sidebar New chat). */
        newChat?: boolean;
        /** welcome = empty Rav home; recent = thread list; thread = open by id. */
        view?: 'welcome' | 'recent' | 'thread';
        threadId?: string;
      }
    | undefined;
  Account: undefined;
  Box: undefined;
};

export type MainStackParamList = {
  MainTabs: NavigatorScreenParams<MainTabsParamList> | undefined;
  MyBox: undefined;
  /** Empty cart before a Hanukkah box exists (header cart icon). */
  StorefrontCart: undefined;
  Guide: undefined;
  KidGuide: undefined;
  Profiles: undefined;
  AlaCarteStore: undefined;
  /** C&B-style retail experiment — no global sidebar. */
  StorefrontHome: undefined;
  StorefrontFavorites: undefined;
  StorefrontCategory: {
    category: string;
    q?: string;
    avail?: 'buy-now' | 'box-only' | 'in-stock' | 'all';
    /** Style chip for menorahs/dreidels: Keepsake (`collection`) or For kids (`kids`). */
    style?: 'collection' | 'kids' | 'all';
  };
  StorefrontOurStory: undefined;
  StorefrontPassover: undefined;
  StorefrontHowToPlayDreidel: undefined;
  StorefrontHowToLightCandles: undefined;
  StorefrontPrivacy: undefined;
  StorefrontTerms: undefined;
  CatalogProduct: {
    slug: string;
    /**
     * Phone catalog "Add to my box": on arrival, do what the product page's
     * own Add button would do (open the swap-or-add sheet, or add when there
     * is nothing to swap). Consumed once so back/re-render does not repeat it.
     */
    openAdd?: boolean;
  };
  BoxDiscountEligibility: undefined;
  Checkout: undefined;
  /** Replace card on file after a failed off-session charge. */
  UpdatePayment: undefined;
  MarketplaceCheckout: undefined;
  /** `charged`: guests can't read the order, so checkout says whether the card was charged now. */
  /** `emailedLink`: signed-out buyer with an existing account; their receipt carries the sign-in link. */
  OrderConfirmation: { orderId: string; charged?: boolean; emailedLink?: boolean };
  Orders: undefined;
  /**
   * Post-Hanukkah debrief (`/debrief/<token>` from email, or `/debrief` signed in).
   * `preview` is QA only (`?preview=debrief`): sample data, no writes.
   */
  Debrief: { token?: string; preview?: 'box' | 'pilot' | 'jan' | 'late' } | undefined;
  AboutHanukkah: undefined;
  History: undefined;
  /** Campaign landing — modular gift entry (`/gift`). */
  GiftLanding: { preferredGiftPath?: GiftPath } | undefined;
  /**
   * Dynamic campaign landing (code seeds + CMS-only) by id.
   * Prefer this over the legacy per-audience screens below.
   */
  DynamicLanding: { landingId: string };
  /** @deprecated Prefer DynamicLanding — kept for back-compat deep links in flight. */
  CulturalLanding: undefined;
  /** @deprecated Prefer DynamicLanding */
  InterfaithLanding: undefined;
  /** @deprecated Prefer DynamicLanding */
  ConvenienceLanding: undefined;
  /** @deprecated Prefer DynamicLanding */
  LastMinuteLanding: undefined;
  /** @deprecated Prefer DynamicLanding */
  ForYourHomeLanding: undefined;
  GiftGive:
    | {
        initialGiftPath?: GiftPath;
        /** Restored after auth (credit-only path). */
        form?: GiftGiveFormValues;
        childDrafts?: GiftChildDraft[];
        /** After signup, open Stripe payment immediately (credit-only). */
        autoStartPayment?: boolean;
        /** Web step flow; mirrored in `?step=`. */
        step?: GiftStep;
        /** Curated box picks, handed back from the box editor for the note / send / pay steps. */
        lineItems?: BoxLineItem[];
      }
    | undefined;
  GiftGiverCustomize: {
    form: GiftGiveFormValues;
    childDrafts: GiftChildDraft[];
    /** Optional — restored after auth so swaps survive remount. */
    lineItems?: BoxLineItem[];
  };
  GiftSentConfirmation: {
    recipientEmail: string;
    customize: boolean;
    giverName?: string;
    familyName?: string;
    amountCents?: number;
    claimUrl?: string;
  };
  GiftClaim: { token?: string };
  /** `/pilot/<token>` — Pilot Participants invite: pick three free items and join. */
  PilotInvite: { token?: string };
  MyGifts: undefined;
  GiftBox: { giftInviteId: string };
  /** surprise: ship the box as picked without showing the items. */
  GiftBoxCheckout: { giftInviteId: string; surprise?: boolean };
  /** Giver finishes paying for a gift left at "Payment pending" (from Orders). */
  GiftResumePayment: { giftInviteId: string };
  GiftRecipientReveal: {
    giftInviteId: string;
    giverName: string;
    message?: string;
    giftCreditCents: number;
    hasGiverDraft: boolean;
  };
  /** `/account/set-password` — add (or change) an email password on a passwordless account. */
  SetPassword: undefined;
  /** `/account/connect-google` — link Google sign-in to the current account. */
  ConnectGoogle: undefined;
  /** Ops: list Hanukkah catalog items (admin allowlist). */
  AdminCatalog: undefined;
  /** Ops: create or edit a catalog item. Omit itemId to create. */
  AdminCatalogItem: { itemId?: string };
  /** Ops: live Hanukkah boxes, gifts and inventory dashboard (admin allowlist). */
  AdminBoxes: undefined;
  /** Ops: packing list for paid boxes, shop orders and gifts (admin allowlist). */
  AdminPacking: undefined;
  /** Ops: discount codes, direct credit and influencer links (admin allowlist). */
  AdminPromotions: undefined;
  /** Ops: Pilot Participants invites and who joined (admin allowlist). */
  AdminPilot: undefined;
  /** Ops: list marketing landings (admin allowlist). */
  AdminLandings: undefined;
  /** Ops: edit one marketing landing's sections / copy. */
  AdminLandingEditor: { audienceId: string };
  /** Dev: large grape mark + wobble knobs (`?preview=grape-wobble`). */
  GrapeWobblePreview: undefined;
};

export type RootStackParamList = {
  Auth: undefined;
  Onboarding: undefined;
  Main: NavigatorScreenParams<MainStackParamList> | undefined;
};
