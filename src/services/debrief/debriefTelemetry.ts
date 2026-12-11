/**
 * Debrief funnel telemetry: GA4 events (drop-off by step), Microsoft Clarity tags and events
 * (filter session recordings by where someone stopped), and Sentry errors tagged with the step.
 * Every call is best-effort: analytics must never break the survey.
 *
 * GA4 honors `ga-disable-<id>` (see googleAnalytics.ts), so suppressed sessions send nothing.
 */
import { Platform } from 'react-native';
import { Sentry } from '../monitoring/sentry';

type ClarityFn = (command: string, ...args: unknown[]) => void;

function webWindow(): (Window & { gtag?: unknown; clarity?: ClarityFn }) | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  return window as Window & { gtag?: unknown; clarity?: ClarityFn };
}

/** GA4 custom event, e.g. `debrief_step_view` with `{ step_id, step_index }`. */
export function trackDebriefEvent(name: string, params: Record<string, string | number | boolean | null>): void {
  try {
    const w = webWindow();
    if (!w || typeof w.gtag !== 'function') return;
    (w.gtag as (c: string, n: string, p: Record<string, unknown>) => void)('event', name, params);
  } catch {
    // Analytics must never break the app.
  }
}

/** Clarity session tag. Tags are queued by the Clarity snippet, so calling early is safe. */
export function setDebriefClarityTag(key: string, value: string): void {
  try {
    const w = webWindow();
    if (!w || typeof w.clarity !== 'function') return;
    w.clarity('set', key, value);
  } catch {
    // ignore
  }
}

/** Clarity custom event, used to mark completions in recordings. */
export function trackDebriefClarityEvent(name: string): void {
  try {
    const w = webWindow();
    if (!w || typeof w.clarity !== 'function') return;
    w.clarity('event', name);
  } catch {
    // ignore
  }
}

/** Sentry error tagged with the debrief area and the step the person was on. */
export function reportDebriefError(area: string, step: string, err: unknown): void {
  try {
    Sentry.captureException(err, { tags: { area: 'debrief', debrief_area: area, debrief_step: step } });
  } catch {
    // ignore
  }
}
