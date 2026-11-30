import type { StorefrontHomeMode } from '../hooks/useStorefrontHomeMode';
import {
  PRE_REGISTERED_CTA_LABEL,
  PRE_REGISTERED_NOTE,
  PRE_REGISTER_PASSOVER_CTA_LABEL,
} from './pilotHolidays';

/** Passover strip — organic seder plate (not Hanukkah table). */
const PASSOVER_STRIP_BG = require('../../assets/storefront/passover-seder-plate.jpg');
export type StorefrontBuildBoxStripCopy = {
  headline: string;
  body: string;
  ctaLabel: string;
  /** Smaller line under the CTA label when already registered. */
  ctaNote?: string;
  backgroundSource?: number;
};

/** Passover interest module — seder-plate still. Registered note lives on the CTA, not the body. */
export function storefrontPassoverStripCopy(
  passoverPreRegistered = false
): StorefrontBuildBoxStripCopy {
  return {
    headline: 'Passover 2027 is coming',
    body: 'We’re planning the next family box. Pre-register for early access and discounts when Passover releases.',
    ctaLabel: passoverPreRegistered ? PRE_REGISTERED_CTA_LABEL : PRE_REGISTER_PASSOVER_CTA_LABEL,
    ctaNote: passoverPreRegistered ? PRE_REGISTERED_NOTE : undefined,
    backgroundSource: PASSOVER_STRIP_BG,
  };
}

/** Mode-aware copy for the lifestyle build/save box strip (home + category PLP). */
export function storefrontBuildBoxStripCopy(
  mode: StorefrontHomeMode,
  passoverPreRegistered = false
): StorefrontBuildBoxStripCopy | null {
  switch (mode) {
    case 'guest_box':
      return {
        headline: 'Save your Personalized Hanukkah Box',
        body: 'Your box is started. Create an account so we can hold your curation and lock date — pick up right where you left off on any device.',
        ctaLabel: 'Create an account',
      };
    case 'customize':
      return {
        headline: 'Customize your Hanukkah Box',
        body: 'Your box is secured. Swap pieces and add extras anytime before lock — then we ship a week or two before the first night.',
        ctaLabel: 'Customize your box',
      };
    case 'needs_payment':
      return {
        headline: 'Secure your Hanukkah Box',
        body: 'Add payment to lock in your picks. You can browse swaps now — you won’t be charged until your box ships.',
        ctaLabel: 'Add payment to secure',
      };
    case 'gift_credit_incomplete':
      return {
        headline: 'Finish your gift credit',
        body: 'Continue to payment to send gift credit. They can spend it in the store or toward a Hanukkah box after claiming.',
        ctaLabel: 'Continue to payment',
      };
    case 'gift_customize_incomplete':
      return {
        headline: 'Finish your gift box',
        body: 'Keep customizing, then pay — they’ll claim the gift by email.',
        ctaLabel: 'Continue customizing',
      };
    case 'gift_sent':
      return {
        headline: 'Send another gift',
        body: 'Or build a Hanukkah box for your own household whenever you’re ready.',
        ctaLabel: 'Send another gift',
      };
    case 'shop':
    case 'locked':
      // Season-closed message lives on the product section headline, not a strip.
      return null;
    case 'passover':
      return storefrontPassoverStripCopy(passoverPreRegistered);
    default:
      return null;
  }
}
