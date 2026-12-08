export type BeamStatus = 'not_eligible' | 'eligible' | 'enrolled' | 'completed';

export type BeamMilestoneType = 'bat_mitzvah' | 'bar_mitzvah';

export type UpcomingBeamMilestone = {
  childId: string;
  childName: string;
  milestoneType: BeamMilestoneType;
  monthsUntil: number;
  triggeredAt: string;
};

export type ContentDepthLevel = 'introductory' | 'intermediate' | 'deep';

export type BeamContentCategory =
  | 'bible'
  | 'diaspora'
  | 'holocaust'
  | 'israel'
  | 'god'
  | 'culture';

export type RavMode = 'facilitator' | 'facilitator_kid' | 'personal_shopper' | 'project_partner';

export type SlotVoteEntry = {
  voterId: string;
  voterName: string;
  voterType: 'parent' | 'child';
  votedAt: string;
};

/** Per slot, per catalog item id → voters who thumbs-upped that option. */
export type SlotVotes = Record<string, Record<string, SlotVoteEntry[]>>;
export type AgeGroup = '0-2' | '3-5' | '6-8' | '9-12';
export type CatalogSlot = 'base' | 'story' | 'gift' | 'addon' | 'keepsake';
export type CatalogPricingTier = 'included' | 'perKid' | 'extra' | 'alaCarte';
export type AccountRole = 'parent' | 'child';
export type KeepOrToss = 'keep' | 'toss';

/** How much the household currently does Hanukkah (practice intensity, not knowledge). */
export type FamiliarityLevel = 'minimal' | 'moderate' | 'all-in';
/** Alias — same values; prefer this name in new curation code. */
export type PracticeLevel = FamiliarityLevel;

export type UserProfile = {
  uid: string;
  email: string | null;
  displayName: string | null;
  role: AccountRole;
  householdId: string | null;
  familiarityLevel?: FamiliarityLevel;
  /** Free-text notes from onboarding for Rav. */
  ravNotes?: string;
  onboardingComplete: boolean;
  boxRevealComplete?: boolean;
  notificationsOptIn?: boolean;
  /** Storefront interest keys (e.g. passover-2027-notify, bmitzvah-pilot-interest). */
  storefrontInterests?: string[];
  phone?: string;
  smsOptIn?: boolean;
  lockReminderEligible?: boolean;
  lockReminderAttempts?: number;
  hiddenHolidays?: string[];
  collaborationName?: string;
  /** Set by nightly age-trigger function when a child approaches b-mitzvah age. */
  upcomingBeamMilestone?: UpcomingBeamMilestone | null;
  /** Onboarding answers from the last box build — prefills the questionnaire on restart. */
  lastBoxAnswers?: LastBoxAnswers;
  createdAt: string;
  updatedAt: string;
};

/** Family drafts (adults + kids incl. per-kid interests), stored loosely to avoid a UI type import. */
export type LastBoxAnswers = {
  childDrafts?: Array<Record<string, unknown>>;
  childInterests?: string[];
  familiarityScore?: number;
  familiarityLevel?: FamiliarityLevel;
  /** 0–100: "Almost never" to "Every day" for Jewish practice in general. */
  practiceFrequencyScore?: number;
  ravNotes?: string;
  savedAt?: string;
};

export type Household = {
  id: string;
  name: string;
  ownerId: string;
  memberIds: string[];
  childUserIds: string[];
  stripeCustomerId?: string;
  stripeDefaultPaymentMethodId?: string;
  /** ISO timestamp when a card was saved via SetupIntent. */
  cardOnFileAt?: string;
  /** Pre-paid gift balance in cents (grandparent gift path). */
  giftCreditCents?: number;
  /** Debrief / platform credits (e.g. $80 Passover incentive). */
  platformCreditCents?: number;
  /** Catalog item ids saved as wishlist / favorites (Rav prioritizes these). */
  wishlistItemIds?: string[];
  /** Last eligibility discount code emailed to the household. */
  boxDiscountCode?: string;
  createdAt: string;
  updatedAt: string;
};

export type ChildProfile = {
  id: string;
  name?: string;
  ageGroup: AgeGroup;
  /**
   * Exact age for gift/book/dreidel planners when the intake band alone is too coarse
   * (e.g. preview smoke tests: band `3-5` with plannerAge 4 → airdry, not age-5 stuffie).
   * Persisted when set from Account / onboarding family form.
   */
  plannerAge?: number;
  /** ISO date YYYY-MM-DD — canonical; `birthday` is legacy alias. */
  birthdate?: string;
  /** @deprecated Use birthdate */
  birthday?: string;
  hebrewName?: string;
  barMitzvahDate?: string;
  beamStatus?: BeamStatus;
  /** Parent-controlled; enables kid-safe Rav tab when viewing this child's profile. */
  ravEnabled?: boolean;
};

export type CatalogCurationTag =
  | 'hanukkiah'
  | 'dreidel'
  | 'apparel'
  | 'decorations'
  | 'collection';

export type CatalogItem = {
  id: string;
  name: string;
  description: string;
  slot: CatalogSlot;
  slotId: string;
  ageGroups: AgeGroup[];
  defaultFor: AgeGroup[];
  swapOptions: string[];
  imageUrl?: string;
  /** Additional photos (Airtable Other Images → Storage). */
  imageUrls?: string[];
  /** ~600px WebP per `imageUrls` entry for tiles (null until generated). */
  imageThumbUrls?: (string | null)[];
  dollarCostCents: number;
  /** What we paid (COGS). */
  unitCostCents?: number;
  /** Sell price with membership / active box. */
  memberPriceCents?: number;
  /** Sell price without membership (= à la carte / non-member). */
  nonMemberPriceCents?: number;
  /** When unset, inferred from slot in pricing.ts */
  pricingTier?: CatalogPricingTier;
  holiday: string;
  /** Home collection rails — from Firestore or catalogCuration fallback */
  curationTags?: CatalogCurationTag[];
  /**
   * Airtable "Storefront rails" multi-select.
   * Values: most-loved | menorahs-collection | menorahs-kids | dreidels | candles | books | gifts
   * Legacy: menorahs (→ menorahs-collection), decor/gifts aisle → `other`
   */
  storefrontRails?: string[];
  /** Airtable "Storefront rank" — lower first within a rail. */
  storefrontRank?: number;
  brand?: string;
  /**
   * Airtable Category multi-select (Menorah, Candles, Book, On Sale, …).
   * An item may belong to more than one aisle.
   */
  categories?: string[];
  /** First / primary Airtable Category (back-compat). Prefer `categories`. */
  category?: string;
  /** Airtable Context flags (Default, A la carte). */
  context?: string[];
  airtableRecordId?: string;
  /**
   * Warehouse / ShipStation SKU from Airtable (e.g. CDL-STR-001).
   * When unset, fulfillment falls back to catalog `id` (slug).
   */
  sku?: string;
  buyLink?: string;
  interest?: string;
  /** PDP detail rows — omit when empty. */
  dimensions?: string;
  weight?: string;
  materials?: string;
  whatsIncluded?: string;
  careNotes?: string;
  /** Airtable "Default slot" when synced — preferred by boxRules resolution. */
  defaultSlot?: string | null;
  /** Airtable "Box sections" multi-select when synced. */
  boxSections?: string[];
  /** Airtable "Default book ages" when synced. */
  defaultBookAges?: Array<string | number>;
  /** Airtable "Default gift ages" when synced. */
  defaultGiftAges?: Array<string | number>;
  inventory?: number | null;
  /**
   * Units still free for boxes: inventory − box allocations − direct sales
   * (live counters). null when inventory is untracked.
   */
  boxStockLeft?: number | null;
  /** Units sitting in unsecured account drafts (signed-out boxes don't count). They hold no stock. */
  boxDraftHeld?: number | null;
  holdInventory?: boolean | null;
  /** Copies physically ordered (sourcing tracker). Display-only; never gates. */
  procured?: number | null;
  /** Copies kept back from sale (Airtable "Set aside"). */
  setAside?: number | null;
  /** Why those copies are kept (Airtable "Set aside for"). */
  setAsideFor?: string | null;
  wrappable?: boolean | null;
  /**
   * Airtable "Available for Sale Before Box Close". A positive number means the shop
   * sells it before lock, up to leftover stock — the number itself is not a quantity cap.
   * null/0 → box-only until (and unless) post-lock release.
   */
  directSaleCapBeforeLock?: number | null;
  /**
   * Airtable "Sell After Lock via FBA".
   * yes → leftover inventory opens for direct sale after lock;
   * flag/no → stay box-only.
   */
  sellAfterLock?: 'yes' | 'flag' | 'no' | null;
  /**
   * Per-unit post-lock fulfillment fee (cents) from Airtable "FBA fee".
   * Added into marketplace "Shipping & fulfillment" — never labeled FBA/Amazon in UI.
   */
  fbaFeeCents?: number | null;
  /** Airtable "Box roles" multi-select (base, swap, upsell, gift-eligible, store-only, …). */
  boxRoles?: string[];
};

/** Live marketplace / box allocation counters — not overwritten by Airtable sync. */
export type CatalogInventoryCounters = {
  itemId: string;
  directReservedQty: number;
  directSoldQty: number;
  boxAllocatedQty: number;
  boxAllocatedAt?: string | null;
  updatedAt?: string | null;
};

export type CatalogAvailabilityStatus = 'direct' | 'limited' | 'box_only' | 'sold_out';

export type CatalogBoxOnlyReason =
  | 'book'
  | 'no_cap'
  | 'cap_exhausted'
  | 'post_lock_no_release'
  | 'post_lock_flag';

export type CatalogAvailability =
  | { status: 'direct'; remaining: number | null }
  | { status: 'limited'; remaining: number }
  | { status: 'box_only'; reason: CatalogBoxOnlyReason }
  | { status: 'sold_out' };

/** Box journey on Home — derived from draft + order data */
export type BoxLifecycleStatus =
  | 'not_started'
  | 'customizing'
  | 'ordered'
  | 'shipped'
  | 'in_transit'
  | 'delivered';

export type DeliveryTimelineStep = {
  id: string;
  label: string;
  detail?: string;
  completed: boolean;
  active: boolean;
};

export type BoxLineItem = {
  slotId: string;
  itemId: string;
  quantity: number;
  unitCents: number;
  childId?: string;
  label?: string;
  keepOrToss?: KeepOrToss;
  isSurprise?: boolean;
  /**
   * Free units allotted for this line (e.g. default gelt ×4). Quantity may drop
   * below this when the shopper donates down; re-adding up to `includedQty` stays $0.
   */
  includedQty?: number;
  /**
   * When a SKU can live in multiple practices (e.g. menorah plush under candles + presents),
   * pin the card to the section the shopper added it from.
   */
  displaySectionId?: 'candles' | 'dreidel' | 'food' | 'presents' | 'story';
  /** One-sentence why this item was deliberately chosen (rules deviation or Rav swap). */
  curationNote?: string;
  /** Pilot Participants pick: free, fixed once joined (functions/src/pilotParticipants.ts). */
  program?: 'pilot';
  /** Member price snapshot charged later if the pilot survey isn't done. */
  deferredChargeCents?: number;
};

/**
 * Who changed a box's lines, for box history (functions/src/boxHistory.ts). `default-build` marks
 * the box the builder (and Rav's first pass) handed them; everything after it is a change.
 */
export type BoxChangeSource =
  | 'customer'
  | 'rav'
  | 'default-build'
  | 'guest-signup'
  | 'auto-repair'
  | 'inventory-swap';

export type BoxDraft = {
  holidayId: string;
  lineItems: BoxLineItem[];
  slotVotes?: SlotVotes;
  familiarityLevel?: FamiliarityLevel;
  updatedAt: string;
  updatedBy: string;
  lockedAt?: string | null;
  /** Research panel — reading, crafts, games, cooking */
  childInterests?: string[];
  /** Gift recipient "keep surprise" — disables swaps for these display sections until arrival. */
  sealedSectionIds?: Array<'candles' | 'dreidel' | 'food' | 'presents' | 'story'>;
  /** Catalog item ids marked “to be wrapped” on My Box. */
  wrapSelectedItemIds?: string[];
  /** Sold-out items swapped out of this draft; My Box shows each once, then clears them. */
  inventorySwapNotices?: InventorySwapNotice[];
};

export type InventorySwapNotice = {
  fromItemId: string;
  fromName: string;
  /** null when nothing could replace it and the line was removed. */
  toItemId: string | null;
  toName: string | null;
  at: string;
};

export type ActiveProfile =
  | { type: 'parent' }
  | { type: 'child'; childId: string };

export type ShippingAddress = {
  name: string;
  line1: string;
  line2?: string;
  city: string;
  stateProvince: string;
  postalCode: string;
  country: 'US' | 'CA' | 'OTHER';
};

export type PilotOrderType = 'hanukkah_box' | 'marketplace' | 'received_gift';

export type PilotOrder = {
  id: string;
  status: 'pending' | 'committed' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled';
  /** Set on marketplace / received-gift checkouts; absent on classic box orders. */
  orderType?: PilotOrderType;
  giftInviteId?: string;
  /** Recipient chose "Keep it a surprise": don't show them the items. */
  giftSurprise?: boolean;
  /** Unclaimed gift box shipped at lock from the giver's household. */
  autoShipForGiver?: boolean;
  lineItems: BoxLineItem[];
  totalCents: number;
  /** Merchandise subtotal (box + chargeable lines) before shipping/tax/credits. */
  subtotalCents?: number;
  shippingCents?: number;
  taxCents?: number;
  shippingAddress: ShippingAddress;
  stripePaymentIntentId?: string;
  giftCreditAppliedCents?: number;
  platformCreditAppliedCents?: number;
  /** Discount code / influencer offer, off the subtotal before credit and tax. */
  discountCents?: number;
  /** Terms snapshot from checkout; box orders reprice the discount from it at lock. */
  promo?: {
    source: 'code' | 'influencer' | null;
    code: string | null;
    influencerSlug: string | null;
    percentOff: number | null;
    amountOffCents: number | null;
  };
  lockAt?: string | null;
  trackingNumber?: string | null;
  carrier?: string | null;
  shippedAt?: string;
  shippedEmailSentAt?: string;
  estimatedDelivery?: string;
  createdAt?: string;
  confirmedAt?: string;
  cancelledAt?: string;
  chargeAttemptedAt?: string;
  /** Increments on each charge try — scopes Stripe idempotency keys for retries. */
  chargeAttemptCount?: number;
  chargeFailedAt?: string;
  chargeFailureMessage?: string;
  orderConfirmedEmailSentAt?: string;
  shipStationExportedAt?: string;
  shipStationOrderId?: string;
};

export type HolidayCardStatus = 'active' | 'upcoming' | 'notify';

export type HolidayCard = {
  id: string;
  title: string;
  gregorianDateLabel: string;
  explainer: string;
  status: HolidayCardStatus;
  notifyOnly?: boolean;
};

export type RavBlock = {
  type: 'product' | 'curation' | 'swap';
  title: string;
  body?: string;
  itemId?: string;
  slotId?: string;
  swapOptions?: string[];
};

/** Server-suggested box draft mutations (applied client-side; never checkout). */
export type RavDraftAction = {
  type: 'swap' | 'add' | 'remove';
  itemId: string;
  slotId?: string;
  childId?: string;
  /** Optional one-sentence why this mutation was chosen. */
  reason?: string;
};

export type PartnerInvite = {
  id: string;
  householdId: string;
  householdName: string;
  invitedEmail: string;
  invitedByUid: string;
  invitedByName: string;
  status: 'pending' | 'accepted' | 'revoked';
  createdAt: string;
  acceptedByUid?: string;
};

export type ReceivedGiftKind = 'credit' | 'box';

export type ReceivedGiftStatus = 'available' | 'converted_to_credit' | 'accepted';

/** Gift claimed by this household — separate from the household's own box draft. */
export type ReceivedGift = {
  id: string;
  giftInviteId: string;
  giverName: string;
  message?: string;
  kind: ReceivedGiftKind;
  creditCents: number;
  /**
   * Add-on cents the giver already paid (snapshot at claim). Recipient only owes
   * chargeable line total above this.
   */
  prepaidAddOnCents?: number;
  lineItems?: BoxLineItem[];
  /** Ship-to the giver entered, if any (prefills the recipient's checkout). */
  giverShippingAddress?: ShippingAddress;
  /** Recipient chose "Keep it a surprise" at checkout. */
  surprise?: boolean;
  status: ReceivedGiftStatus;
  claimedAt: string;
  viewedAt?: string;
  convertedAt?: string;
  acceptedAt?: string;
  /** Order created when checking out add-ons on this gift. */
  checkoutOrderId?: string;
};

export type GiftInvite = {
  id: string;
  giverUid: string;
  giverName: string;
  giverEmail: string;
  recipientEmail: string;
  message?: string;
  creditCents: number;
  claimToken: string;
  /** cancelled: the giver cancelled it before paying. */
  status: 'pending' | 'claimed' | 'cancelled';
  paymentStatus?: 'pending' | 'paid';
  claimEmailSentAt?: string;
  lineItems?: BoxLineItem[];
  childInterests?: string[];
  createdAt: string;
  claimedAt?: string;
  claimedByHouseholdId?: string;
};

export type HolidayReflection = {
  holidayId: string;
  wins: string;
  hardMoments: string;
  nextYearShift: string;
  favoriteNight: string;
  updatedAt: string;
  platformCreditAwardedCents?: number;
  /** Post-holiday feedback survey (superseded by the debrief in src/screens/debrief). */
  feedback?: HolidayFeedbackResponse;
};

export type HolidayFeedbackResponse = {
  /** 1–5 overall rating. */
  overall: number | null;
  /** Nights (1–8) the family did something. */
  nights: number[];
  favoriteItem: string;
  change: string;
  /** 0–10 likelihood to recommend. */
  recommend: number | null;
  passoverInterest: 'yes' | 'maybe' | 'no' | null;
  anythingElse: string;
  submittedAt: string;
};

export const HOLIDAY_ID = 'hanukkah-2026';
