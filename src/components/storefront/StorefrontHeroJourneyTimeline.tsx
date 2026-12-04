import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Icon } from '../ui/Icon';
import { icons } from '../../constants/icons';
import { usePreviewNow } from '../../hooks/useUserStatePreview';
import { getHanukkahStatus } from '../../services/hanukkah/dates';
import { etCalendarDayGap, isCloseLockLabel, lockMomentLabel } from '../../constants/hanukkahBoxLock';
import { semanticColors, spacing, typeface, typography } from '../../constants/theme';

export type BoxJourneyDates = {
  startsOn: string | null;
  lockAt: string | null;
  estimatedDeliveryBy: string | null;
};

type Milestone = {
  id: string;
  label: string;
  /** Calendar date under the node; omit for milestones that are already done. */
  date: Date | null;
  /** Override for the date row (e.g. Hanukkah span “Dec 5-12”). */
  dateText?: string | null;
  /** When true, this milestone is behind the “you are here” pin. */
  completed: boolean;
};

function parseIsoDate(iso: string): Date {
  // Date-only → local midnight; full ISO → as parsed.
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  return new Date(iso);
}

function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function sameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function formatMilestoneDate(date: Date): string {
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

/** Eight-night span from first candle, e.g. “Dec 5-12”. */
function formatHanukkahDateRange(start: Date): string {
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7);
  const startLabel = formatMilestoneDate(start);
  if (start.getMonth() === end.getMonth()) {
    return `${startLabel}-${end.getDate()}`;
  }
  return `${startLabel}-${formatMilestoneDate(end)}`;
}

function daysUntil(target: Date, now: Date): number {
  const ms = startOfLocalDay(target).getTime() - startOfLocalDay(now).getTime();
  return Math.max(0, Math.ceil(ms / 86_400_000));
}

/**
 * Pin position 0–1 along milestone indices (0 = first node, 1 = last).
 * On a milestone’s calendar day the pin sits on that node; between days it
 * interpolates. Uses local start-of-day so noon preview dates don’t overshoot.
 */
function pinProgress(milestones: Milestone[], now: Date): number {
  const n = milestones.length;
  if (n < 2) return 0;

  const today = startOfLocalDay(now).getTime();

  const times = milestones.map((m, i) => {
    if (m.date) return startOfLocalDay(m.date).getTime();
    // Undated reveal: two weeks before the next dated milestone (or before now).
    for (let j = i + 1; j < n; j += 1) {
      if (milestones[j].date) {
        return startOfLocalDay(milestones[j].date!).getTime() - 14 * 86_400_000;
      }
    }
    return today - (n - i) * 86_400_000;
  });

  // Exact milestone day → sit on that node (not past it).
  for (let i = 0; i < n; i += 1) {
    if (milestones[i].date && sameLocalDay(milestones[i].date!, now)) {
      return i / (n - 1);
    }
  }

  if (today <= times[0]!) return 0;
  if (today >= times[n - 1]!) return 1;

  for (let i = 0; i < n - 1; i += 1) {
    const a = times[i]!;
    const b = times[i + 1]!;
    if (today >= a && today <= b) {
      const seg = b === a ? 0 : (today - a) / (b - a);
      return (i + seg) / (n - 1);
    }
  }
  return 1;
}

/** Map 0–1 milestone progress to the horizontal center of equal-width columns. */
function pinLeftPercent(progress: number, count: number): number {
  if (count <= 1) return 50;
  const index = progress * (count - 1);
  return ((index + 0.5) / count) * 100;
}

export function boxJourneyCopy(journey: BoxJourneyDates, now = new Date()) {
  const status = getHanukkahStatus(journey.startsOn, now);
  let headline = 'Your Hanukkah box is underway';
  if (status.phase === 'before' && status.daysUntilStart != null) {
    const d = status.daysUntilStart;
    // Jewish days begin at sundown, so the eve of the first day is already night one.
    if (d === 1) headline = 'Tonight is the first\nnight of Hanukkah';
    else headline = `${d} days\nuntil hanukkah`;
  } else if (status.phase === 'during') {
    headline = status.night ? `Night ${status.night} of Hanukkah` : 'Hanukkah is here';
  } else if (status.phase === 'after') {
    headline = 'Hanukkah 2026';
  }

  const lockDate = journey.lockAt ? parseIsoDate(journey.lockAt) : null;
  const gap = lockDate ? etCalendarDayGap(now, lockDate) : null;
  const lockDays = gap == null || gap < 0 ? null : gap;
  const lockMoment = journey.lockAt ? lockMomentLabel(journey.lockAt, now) : '';
  const lockLine =
    lockDays == null
      ? lockDate && (gap == null || gap < 0)
        ? 'Your box is started — locked.'
        : 'Your box is started — customize anytime before it locks.'
      : isCloseLockLabel(lockMoment)
        ? `Your box is started — locks ${lockMoment}.`
        : `Your box is started · locks in ${lockDays} day${lockDays === 1 ? '' : 's'}`;

  return { headline, lockLine, lockDays, lockMoment };
}

export type BoxJourneyStatusMode = 'guest_box' | 'customize' | 'needs_payment' | 'locked';

/** Mode-specific subline under the Hanukkah countdown headline. */
export function boxJourneyStatusLine(
  journey: BoxJourneyDates,
  mode: BoxJourneyStatusMode,
  now = new Date()
): string {
  const { lockDays, lockMoment } = boxJourneyCopy(journey, now);
  const lockSuffix =
    lockDays == null
      ? null
      : isCloseLockLabel(lockMoment)
        ? `locks ${lockMoment}`
        : `locks in ${lockDays} day${lockDays === 1 ? '' : 's'}`;

  if (mode === 'guest_box') {
    return lockSuffix
      ? `Create an account to save your box · ${lockSuffix}`
      : 'Create an account to save your box.';
  }
  if (mode === 'needs_payment') {
    return lockSuffix
      ? `Add payment to secure your box · ${lockSuffix}`
      : 'Add payment to secure your box — you won’t be charged until it ships.';
  }
  if (mode === 'locked') {
    const delivery = journey.estimatedDeliveryBy
      ? parseIsoDate(journey.estimatedDeliveryBy)
      : null;
    if (!delivery) return 'Your box is locked — shipping soon.';
    if (startOfLocalDay(delivery).getTime() < startOfLocalDay(now).getTime()) {
      return 'Your box has arrived.';
    }
    if (sameLocalDay(delivery, now)) return 'Your box arrives today.';
    const shipDays = daysUntil(delivery, now);
    if (shipDays === 0) return 'Your box is locked — shipping soon.';
    return `Your box is locked · ships in ${shipDays} day${shipDays === 1 ? '' : 's'}`;
  }
  return boxJourneyCopy(journey, now).lockLine;
}

export type JourneyTimelineVariant = 'overlay' | 'banner';

type Props = {
  journey: BoxJourneyDates;
  compact?: boolean;
  /** `banner` = slim bar above hero (dark type on cream). Default `overlay` for dark scrim. */
  variant?: JourneyTimelineVariant;
};

/**
 * Horizontal box-journey timeline for the storefront.
 * Overlay: gold/white on dark hero scrim. Banner: compact dark type on cream.
 */
export function StorefrontHeroJourneyTimeline({
  journey,
  compact,
  variant = 'overlay',
}: Props) {
  const now = usePreviewNow();
  const isBanner = variant === 'banner';
  const milestones: Milestone[] = useMemo(() => {
    const starts =
      journey.startsOn?.trim() ||
      `${now.getFullYear() === 2026 ? 2026 : now.getFullYear()}-12-05`;
    const lockDate = journey.lockAt ? parseIsoDate(journey.lockAt) : null;
    const arrivesDate = journey.estimatedDeliveryBy
      ? parseIsoDate(journey.estimatedDeliveryBy)
      : null;
    const hanukkahDate = parseIsoDate(starts);
    const today = startOfLocalDay(now);

    return [
      {
        id: 'reveal',
        label: 'Customize Box',
        date: null,
        // Customizing stays open until lock day.
        completed: !!lockDate && startOfLocalDay(lockDate).getTime() <= today.getTime(),
      },
      {
        id: 'lock',
        label: 'Box Locks',
        date: lockDate,
        dateText: journey.lockAt ? lockMomentLabel(journey.lockAt, now) : null,
        completed: !!lockDate && startOfLocalDay(lockDate).getTime() < today.getTime(),
      },
      {
        id: 'arrives',
        label: 'Box Arrives',
        date: arrivesDate,
        completed: !!arrivesDate && startOfLocalDay(arrivesDate).getTime() < today.getTime(),
      },
      {
        id: 'hanukkah',
        label: 'Hanukkah',
        date: hanukkahDate,
        dateText: formatHanukkahDateRange(hanukkahDate),
        completed: startOfLocalDay(hanukkahDate).getTime() < today.getTime(),
      },
    ];
  }, [journey, now]);

  const progress = pinProgress(milestones, now);
  const pinLeft = pinLeftPercent(progress, milestones.length);
  /** Pin index along the nodes; the date under a node the pin covers is hidden. */
  const pinIndex = progress * (milestones.length - 1);
  const dateHiddenByPin = (index: number) => Math.abs(pinIndex - index) < 0.3;
  /** Inset so the rail runs marker-center → marker-center (equal-width columns). */
  const trackInset = `${50 / milestones.length}%` as const;
  /**
   * Dense dot-dash between first and last markers. Count is high enough that
   * space-between keeps ~8–12px gaps on banner (max ~720) and overlay widths.
   */
  const railDotCount = isBanner ? 80 : 64;
  const pinColor = isBanner ? semanticColors.brand : '#FFFFFF';
  const markerBg = isBanner ? semanticColors.brand : '#FFFFFF';
  const trackDotBg = isBanner ? 'rgba(184, 172, 127, 0.45)' : 'rgba(255, 255, 255, 0.55)';

  return (
    <View
      style={[
        styles.root,
        compact && !isBanner && styles.rootCompact,
        isBanner && styles.rootBanner,
      ]}
      accessibilityRole="summary"
    >
      {/* Dates above the rail */}
      <View style={[styles.datesRow, isBanner && styles.datesRowBanner]}>
        {milestones.map((m, i) => {
          const hidden = !m.date || dateHiddenByPin(i);
          return (
            <View key={`date-${m.id}`} style={styles.labelCol}>
              <Text
                style={[
                  styles.date,
                  compact && !isBanner && styles.dateCompact,
                  isBanner && styles.dateBanner,
                  hidden && styles.datePlaceholder,
                ]}
                numberOfLines={1}
                aria-hidden={hidden}
              >
                {hidden ? ' ' : m.dateText ?? formatMilestoneDate(m.date!)}
              </Text>
            </View>
          );
        })}
      </View>

      <View style={[styles.rail, isBanner && styles.railBanner]}>
        <View style={[styles.trackDots, { left: trackInset, right: trackInset }]}>
          {Array.from({ length: railDotCount }, (_, i) => (
            <View
              key={`rail-${i}`}
              style={[styles.trackDot, isBanner && styles.trackDotBanner, { backgroundColor: trackDotBg }]}
            />
          ))}
        </View>
        <View
          style={[styles.pin, isBanner && styles.pinBanner, { left: `${pinLeft}%` }]}
          accessibilityLabel="You are here"
        >
          <Icon icon={icons.locationDot} size={isBanner ? 12 : compact ? 14 : 16} color={pinColor} />
        </View>
        <View style={styles.dotsRow}>
          {milestones.map((m) => (
            <View key={m.id} style={styles.dotCol}>
              <View
                style={[
                  styles.markerDot,
                  isBanner && styles.markerDotBanner,
                  { backgroundColor: markerBg },
                ]}
              />
            </View>
          ))}
        </View>
      </View>

      {/* Labels below the rail */}
      <View style={styles.labelsRow}>
        {milestones.map((m) => (
          <View key={m.id} style={styles.labelCol}>
            <Text
              style={[
                styles.label,
                compact && !isBanner && styles.labelCompact,
                isBanner ? styles.labelBanner : styles.labelOverlay,
                m.completed && styles.labelPassed,
              ]}
              numberOfLines={isBanner ? 2 : 3}
            >
              {m.label}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    marginBottom: spacing.lg,
    paddingHorizontal: spacing.xs,
  },
  rootCompact: {
    marginBottom: spacing.md,
    maxWidth: 420,
  },
  rootBanner: {
    maxWidth: 720,
    marginBottom: 0,
    paddingHorizontal: spacing.sm,
  },
  datesRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginBottom: spacing.xs,
  },
  datesRowBanner: {
    marginBottom: 0,
  },
  rail: {
    height: 28,
    justifyContent: 'center',
    marginBottom: spacing.sm,
    position: 'relative',
  },
  railBanner: {
    height: 22,
    marginBottom: 0,
  },
  trackDots: {
    position: 'absolute',
    top: '50%',
    marginTop: -1,
    flexDirection: 'row',
    alignItems: 'center',
    // Span first → last marker; don’t cluster in the middle.
    justifyContent: 'space-between',
    flexWrap: 'nowrap',
    overflow: 'hidden',
  },
  trackDot: {
    width: 2.5,
    height: 2.5,
    borderRadius: 1.25,
    backgroundColor: 'rgba(255, 255, 255, 0.55)',
  },
  trackDotBanner: {
    width: 2,
    height: 2,
    borderRadius: 1,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dotCol: {
    flex: 1,
    alignItems: 'center',
  },
  markerDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#FFFFFF',
  },
  markerDotBanner: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  pin: {
    position: 'absolute',
    top: -14,
    marginLeft: -8,
    zIndex: 2,
  },
  pinBanner: {
    top: -10,
    marginLeft: -6,
  },
  labelsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  labelCol: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 2,
  },
  label: {
    ...typeface('medium'),
    fontSize: 14,
    lineHeight: 18,
    color: semanticColors.textInverse,
    textAlign: 'center',
    width: '100%',
  },
  labelCompact: {
    fontSize: 12,
    lineHeight: 15,
  },
  labelOverlay: {
    textShadowColor: 'rgba(0, 0, 0, 0.45)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  labelBanner: {
    fontSize: typography.sm,
    lineHeight: 15,
    color: semanticColors.textInverse,
  },
  labelPassed: {
    opacity: 0.3,
  },
  date: {
    ...typeface('regular'),
    fontSize: 11,
    lineHeight: 14,
    color: 'rgba(255,255,255,0.72)',
    textAlign: 'center',
    width: '100%',
  },
  dateCompact: {
    fontSize: 10,
    lineHeight: 13,
  },
  dateBanner: {
    fontSize: 9,
    lineHeight: 11,
    color: semanticColors.goldMuted,
  },
  datePlaceholder: {
    opacity: 0,
  },
});
