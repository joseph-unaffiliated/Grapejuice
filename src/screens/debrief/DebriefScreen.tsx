/**
 * Post-Hanukkah debrief. One mobile-first, one-question-at-a-time survey for paid Hanukkah box
 * families and pilot participants. Entered from the email link `/debrief/<token>` (no sign-in) or
 * from `/debrief` when signed in. Answers autosave to the server and to localStorage.
 * Backend: functions/src/debriefSession.ts. Preview: `?preview=debrief` (box), `&mode=pilot`, `&mode=jan`.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { RouteProp, useRoute } from '@react-navigation/native';
import { StorefrontChrome, useStorefrontActions } from '../../components/storefront/StorefrontChrome';
import { MobileButton } from '../../components/mobile/MobileButton';
import { MobileField } from '../../components/mobile/MobileField';
import { m, mFont, mRadius } from '../../components/mobile/mobileTheme';
import { useWebLayout } from '../../hooks/useWebLayout';
import { useAuthStore } from '../../stores/authStore';
import { useAuthFlowStore } from '../../stores/authFlowStore';
import type { MainStackParamList } from '../../navigation/types';
import {
  reportDebriefError,
  setDebriefClarityTag,
  trackDebriefClarityEvent,
  trackDebriefEvent,
} from '../../services/debrief/debriefTelemetry';
import {
  fetchDebriefSession,
  saveDebriefProgress,
  submitDebrief,
  type DebriefBoxItem,
  type DebriefSession,
} from '../../services/debrief/debriefApi';
import {
  clearLocalDraft,
  DEBRIEF_QUESTION_TOTAL,
  emptyDebriefAnswers,
  mergeDebriefAnswers,
  missingRequired,
  readLocalDraft,
  writeLocalDraft,
  type DebriefAnswers,
  type DebriefReward,
  type RequiredStep,
} from './debriefAnswers';
import { DebriefQuestion, QUESTION_NUMBER, type DebriefStepId } from './DebriefQuestions';
import { DebriefOptionList } from './DebriefChoices';

type DebriefPreviewMode = 'box' | 'pilot' | 'jan' | 'late';

type Phase = 'loading' | 'ready' | 'signed_out' | 'error' | 'done';
type SaveState = 'idle' | 'saving' | 'saved' | 'error';
type Done = { reward: DebriefReward | null; awardedCents: number; giftCardEmail: string };

/** Steps needed before "Continue" enables. Multi-field and optional screens have none. */
const REQUIRED_FOR_STEP: Partial<Record<DebriefStepId, RequiredStep[]>> = {
  overall: ['overall'],
  nights: ['nightsThisYear', 'nightsLastYear'],
  difference: ['difference'],
  fit: ['fit'],
  hitOrMiss: ['hitOrMiss'],
  valueAndNps: ['nps', 'price'],
  future: ['futureHolidays'],
};

const MISSING_HINT: Record<RequiredStep, string> = {
  overall: 'Slide to rate your overall experience to continue.',
  nightsThisYear: 'Slide to pick how many nights you celebrated this year.',
  nightsLastYear: 'Slide to pick how many nights you celebrated last year.',
  difference: 'Slide to say whether Hanukkah felt different this year.',
  fit: 'Slide to rate how well the box fit.',
  hitOrMiss: 'Fill in at least one field above to continue.',
  nps: 'Slide to pick how likely you are to recommend Grapejuice.',
  price: 'Slide to rate how the price felt.',
  futureHolidays: 'Pick Yes, Maybe, or No for all three holidays to continue.',
};

function buildSteps(_hasItems: boolean, needsRewardChoice: boolean): DebriefStepId[] {
  return [
    'welcome',
    'overall',
    'nights',
    'difference',
    'jewishLife',
    'items',
    'fit',
    'hitOrMiss',
    'valueAndNps',
    'future',
    'optIns',
    ...(needsRewardChoice ? (['reward'] as const) : []),
  ];
}

const SAVE_DEBOUNCE_MS = 600;

/** HttpsError codes thrown deliberately by functions/src/debriefSession.ts, with user-facing messages. */
const OWN_ERROR_CODES = ['not-found', 'failed-precondition', 'permission-denied'];

export function DebriefScreen() {
  return (
    <StorefrontChrome bodyMode="fill" hideServicesNav>
      <DebriefBody />
    </StorefrontChrome>
  );
}

function DebriefBody() {
  const route = useRoute<RouteProp<MainStackParamList, 'Debrief'>>();
  const token = route.params?.token?.trim() || null;
  const previewMode = route.params?.preview ?? null;
  const { goHome } = useStorefrontActions();
  const { isDesktop } = useWebLayout();
  const uid = useAuthStore((s) => s.user?.uid ?? null);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  /** True until Firebase Auth has restored the session. Until then we don't know if they're signed in. */
  const authLoading = useAuthStore((s) => s.isLoading);

  const [phase, setPhase] = useState<Phase>('loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [session, setSession] = useState<DebriefSession | null>(null);
  const [answers, setAnswers] = useState<DebriefAnswers>(emptyDebriefAnswers);
  const [stepIndex, setStepIndex] = useState(0);
  const [resumeStep, setResumeStep] = useState(0);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [chosenReward, setChosenReward] = useState<DebriefReward | null>(null);
  const [giftEmail, setGiftEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [missingTip, setMissingTip] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);

  /** Set by user edits only, so loading the server state doesn't trigger a save. */
  const dirtyRef = useRef(false);
  const scrollRef = useRef<ScrollView>(null);

  const boxItems: DebriefBoxItem[] = session?.boxItems ?? [];
  const isPilot = session?.audience === 'pilot';
  const rewardWindow = session?.rewardWindow ?? 'dec';
  const needsRewardChoice = !isPilot && rewardWindow === 'jan';
  const steps = useMemo(() => buildSteps(boxItems.length > 0, needsRewardChoice), [boxItems.length, needsRewardChoice]);
  const lastIndex = steps.length - 1;
  const step = steps[Math.min(stepIndex, lastIndex)] ?? 'welcome';

  const load = async () => {
    setPhase('loading');
    setLoadError(null);
    if (previewMode) {
      initialize(previewSession(previewMode), null);
      return;
    }
    if (!token && !isAuthenticated) {
      // Still restoring the session: keep the loader up instead of flashing "sign in" at a signed-in person.
      if (authLoading) return;
      setPhase('signed_out');
      return;
    }
    try {
      const s = await fetchDebriefSession(token);
      initialize(s, token);
    } catch (err) {
      const code = (err as { code?: string }).code ?? '';
      if (code.includes('unauthenticated')) {
        setPhase('signed_out');
        return;
      }
      // Our callables throw user-facing messages for these codes; anything else gets generic copy.
      const ownMessage = OWN_ERROR_CODES.some((c) => code.endsWith(c));
      if (!ownMessage) reportDebriefError('load', 'load', err);
      setLoadError(
        ownMessage
          ? (err as { message?: string }).message?.replace(/^Error:\s*/, '') ?? null
          : 'We could not open this debrief just now. Try again in a moment.'
      );
      setPhase('error');
    }
  };

  const initialize = (s: DebriefSession, forToken: string | null) => {
    setSession(s);
    if (s.status === 'completed') {
      clearLocalDraft(forToken);
      setAnswers(mergeDebriefAnswers(s.answers));
      setDone({
        reward: s.completedReward?.reward ?? null,
        awardedCents: s.completedReward?.awardedCents ?? 0,
        giftCardEmail: s.email,
      });
      setPhase('done');
      return;
    }
    // Local autosave is written on every change, so it is never behind the server for this device.
    const local = previewMode ? null : readLocalDraft(forToken);
    const start = local ?? { answers: mergeDebriefAnswers(s.answers), step: s.currentStep ?? 0 };
    setAnswers(start.answers);
    setResumeStep(start.step);
    setStepIndex(0);
    setGiftEmail(s.email);
    setPhase('ready');
  };

  useEffect(() => {
    void load();
    // load depends on token, preview mode and auth; re-run when those change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, previewMode, uid, isAuthenticated, authLoading]);

  // Funnel telemetry. Preview mode (internal sample data) is never tracked.
  const entryType = token ? 'email_link' : 'signed_in';
  useEffect(() => {
    if (previewMode) return;
    if (phase === 'signed_out') {
      trackDebriefEvent('debrief_signed_out', { entry_type: entryType });
      setDebriefClarityTag('debrief_status', 'signed_out');
      return;
    }
    if (phase !== 'ready') return;
    trackDebriefEvent('debrief_view', {
      audience: session?.audience ?? 'unknown',
      entry_type: entryType,
      status: session?.status ?? 'unknown',
      resumed: resumeStep > 0 ? 1 : 0,
    });
    setDebriefClarityTag('debrief_audience', session?.audience ?? 'unknown');
    setDebriefClarityTag('debrief_entry', entryType);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  /** Furthest step reached this visit, so a recording can be filtered by where someone stopped. */
  const maxStepRef = useRef(0);
  useEffect(() => {
    if (phase !== 'ready' || previewMode) return;
    trackDebriefEvent('debrief_step_view', {
      step_id: step,
      step_index: stepIndex,
      audience: session?.audience ?? 'unknown',
    });
    if (stepIndex >= maxStepRef.current) {
      maxStepRef.current = stepIndex;
      setDebriefClarityTag('debrief_max_step', step);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, stepIndex]);

  // Autosave: local immediately, server after a short pause.
  useEffect(() => {
    if (phase !== 'ready' || !dirtyRef.current || previewMode) return;
    writeLocalDraft(token, { answers, step: stepIndex });
    setSaveState('saving');
    const t = setTimeout(async () => {
      try {
        const res = await saveDebriefProgress(token, answers, stepIndex);
        if (res.locked) {
          void load();
          return;
        }
        setSaveState('saved');
      } catch (err) {
        setSaveState('error');
        reportDebriefError('autosave', step, err);
      }
    }, SAVE_DEBOUNCE_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers, stepIndex, phase]);

  const patch = (p: Partial<DebriefAnswers>) => {
    dirtyRef.current = true;
    setMissingTip(null);
    setAnswers((prev) => ({ ...prev, ...p }));
  };

  const goTo = (next: number, opts?: { fromHistory?: boolean }) => {
    const clamped = Math.max(0, Math.min(lastIndex, next));
    dirtyRef.current = true;
    setMissingTip(null);
    setStepIndex(clamped);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    if (!opts?.fromHistory && Platform.OS === 'web' && typeof window !== 'undefined') {
      try {
        const cur = window.history.state;
        if (!cur || typeof cur.gjDebriefStep !== 'number') {
          window.history.replaceState({ ...(cur ?? {}), gjDebriefStep: stepIndex }, '');
        }
        window.history.pushState({ ...(window.history.state ?? {}), gjDebriefStep: clamped }, '');
      } catch {
        // ignore history errors in restricted frames
      }
    }
  };

  // Browser Back steps backwards within the debrief instead of leaving the page.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || phase !== 'ready') return;
    try {
      const cur = window.history.state;
      if (!cur || typeof cur.gjDebriefStep !== 'number') {
        window.history.replaceState({ ...(cur ?? {}), gjDebriefStep: 0 }, '');
      }
    } catch {
      // ignore
    }
    const onPopState = (e: PopStateEvent) => {
      const target = (e.state as { gjDebriefStep?: unknown } | null)?.gjDebriefStep;
      if (typeof target === 'number') {
        goTo(target, { fromHistory: true });
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, lastIndex]);

  const advance = () => goTo(stepIndex + 1);

  const missing = useMemo(() => missingRequired(answers), [answers]);
  const canContinue = (REQUIRED_FOR_STEP[step] ?? []).every((k) => !missing.includes(k));

  const giftEmailValid = /^\S+@\S+\.\S+$/.test(giftEmail.trim());
  const canFinish =
    !submitting &&
    (!needsRewardChoice || chosenReward === 'credit' || (chosenReward === 'gift_card' && giftEmailValid));

  // Desktop keyboard convenience: Enter advances (skipped inside multiline textareas unless Cmd/Ctrl+Enter).
  useEffect(() => {
    if (Platform.OS !== 'web' || !isDesktop || phase !== 'ready' || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Enter') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'TEXTAREA' && !e.metaKey && !e.ctrlKey) return;
      if (tag === 'BUTTON') return;
      e.preventDefault();
      if (step === 'welcome') {
        goTo(resumeStep > 0 ? resumeStep : 1);
      } else if (stepIndex === lastIndex) {
        if (canFinish) void finish();
      } else if (canContinue) {
        advance();
      } else {
        const first = (REQUIRED_FOR_STEP[step] ?? []).find((k) => missing.includes(k));
        if (first) {
          setMissingTip(MISSING_HINT[first]);
          trackDebriefEvent('debrief_validation_blocked', { step_id: step, missing: first });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDesktop, phase, step, stepIndex, lastIndex, resumeStep, canContinue, canFinish, missing]);

  const finish = async () => {
    if (!session) return;
    setSubmitting(true);
    setSubmitError(null);
    const reward = rewardWindow === 'jan' && !isPilot ? chosenReward ?? 'credit' : undefined;
    const emailForGift = reward === 'gift_card' ? giftEmail.trim() : undefined;
    try {
      if (previewMode) {
        const previewReward: DebriefReward | null = isPilot ? null : reward ?? 'credit';
        setDone({
          reward: previewReward,
          awardedCents: isPilot ? 0 : previewReward === 'gift_card' ? session.rewardGiftCardCents : session.rewardCreditCents,
          giftCardEmail: giftEmail,
        });
        setPhase('done');
        return;
      }
      const res = await submitDebrief({ token, answers, reward, giftCardEmail: emailForGift });
      clearLocalDraft(token);
      if (res.referralCode) setSession((prev) => (prev ? { ...prev, referralCode: res.referralCode } : prev));
      setDone({ reward: res.reward, awardedCents: res.awardedCents, giftCardEmail: giftEmail });
      setPhase('done');
      trackDebriefEvent('debrief_complete', {
        audience: session.audience,
        reward: res.reward ?? 'none',
        already_completed: res.alreadyCompleted ? 1 : 0,
      });
      trackDebriefClarityEvent('debrief_complete');
      setDebriefClarityTag('debrief_status', 'completed');
    } catch (err) {
      const code = (err as { code?: string }).code ?? '';
      // Missing answers and similar come back as user-facing text; anything else gets generic copy.
      const ownMessage = OWN_ERROR_CODES.some((c) => code.endsWith(c));
      trackDebriefEvent('debrief_submit_error', { step_id: step, own_message: ownMessage ? 1 : 0, code: code || 'unknown' });
      if (!ownMessage) reportDebriefError('submit', step, err);
      setSubmitError(
        ownMessage
          ? (err as { message?: string }).message?.replace(/^Error:\s*/, '') ?? null
          : 'We could not finish just now. Your answers are saved. Try again in a moment.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const questionNumber = QUESTION_NUMBER[step];
  const progress = lastIndex > 0 ? stepIndex / lastIndex : 0;
  const column = isDesktop ? styles.columnDesktop : styles.columnMobile;

  if (phase === 'loading') {
    return (
      <View style={styles.centerWrap}>
        <ActivityIndicator color={m.goldDark} />
      </View>
    );
  }

  if (phase === 'signed_out') {
    return (
      <CenteredMessage
        title="Sign in to finish your debrief"
        body="Open the debrief from the link in your email, or sign in with the account you used for your box."
        isDesktop={isDesktop}
      >
        <MobileButton label="Sign in" onPress={() => useAuthFlowStore.getState().startAuthInPlace('signin')} />
      </CenteredMessage>
    );
  }

  if (phase === 'error') {
    return (
      <CenteredMessage title="This link did not open" body={loadError ?? 'Try the newest email from us, or sign in.'} isDesktop={isDesktop}>
        <MobileButton label="Back to the shop" variant="secondary" onPress={goHome} />
      </CenteredMessage>
    );
  }

  if (phase === 'done' && done) {
    const passoverInterest = answers.futureHolidays.passover === 'yes' || answers.futureHolidays.passover === 'maybe';
    const anyOtherInterest =
      answers.futureHolidays.highHolidays === 'yes' ||
      answers.futureHolidays.highHolidays === 'maybe' ||
      answers.futureHolidays.hanukkah === 'yes' ||
      answers.futureHolidays.hanukkah === 'maybe';
    const futureUpdateLine = passoverInterest
      ? "We'll let you know when there is an update about the Passover collection."
      : anyOtherInterest
      ? "We'll let you know when there is an update about upcoming collections."
      : null;
    const referralCode = session?.referralCode || defaultReferralCode(session?.firstName);
    return (
      <DoneScreen
        body={doneCopy(done, isPilot)}
        futureUpdateLine={futureUpdateLine}
        referralCode={referralCode}
        isDesktop={isDesktop}
        onHome={goHome}
      />
    );
  }

  const canBack = stepIndex > 0;

  const stickyFooter = !isDesktop || step === 'items';

  const missingForStep = (REQUIRED_FOR_STEP[step] ?? []).filter((k) => missing.includes(k));
  const showMissingTip = () => {
    const first = missingForStep[0];
    if (first) {
      setMissingTip(MISSING_HINT[first]);
      trackDebriefEvent('debrief_validation_blocked', { step_id: step, missing: first });
    }
  };

  const actions = (
    <View style={!stickyFooter ? styles.desktopActionsWrap : undefined}>
      {missingTip ? (
        <View style={styles.tooltip} accessibilityLiveRegion="polite">
          <Text style={styles.tooltipText}>{missingTip}</Text>
        </View>
      ) : null}
      <View style={[styles.footerRow, !stickyFooter && styles.desktopActions]}>
        {step !== 'welcome' && canBack ? (
          <MobileButton label="Back" variant="secondary" onPress={() => goTo(stepIndex - 1)} style={styles.backBtn} />
        ) : null}
        {step === 'welcome' ? (
          <MobileButton
            label={resumeStep > 0 ? 'Pick up where you left off' : 'Start'}
            onPress={() => goTo(resumeStep > 0 ? resumeStep : 1)}
            style={!stickyFooter ? styles.desktopPrimaryBtn : styles.primaryBtn}
          />
        ) : stepIndex === lastIndex ? (
          <MobileButton
            label={rewardCta(rewardWindow, isPilot)}
            busy={submitting}
            disabled={!canFinish}
            onPress={finish}
            style={!stickyFooter ? styles.desktopPrimaryBtn : styles.primaryBtn}
          />
        ) : !canContinue ? (
          <Pressable
            onPress={showMissingTip}
            accessibilityRole="button"
            accessibilityLabel="Continue (disabled)"
            style={[
              styles.disabledContinue,
              !stickyFooter ? styles.desktopPrimaryBtn : styles.primaryBtn,
              Platform.OS === 'web' && ({ cursor: 'default' } as never),
            ]}
          >
            <Text style={styles.disabledContinueText} selectable={false}>
              Continue
            </Text>
          </Pressable>
        ) : (
          <MobileButton
            label="Continue"
            onPress={advance}
            style={!stickyFooter ? styles.desktopPrimaryBtn : styles.primaryBtn}
          />
        )}
      </View>
    </View>
  );

  return (
    <View style={styles.root}>
      {previewMode ? (
        <View style={styles.previewBar}>
          <Text style={styles.previewText}>Preview: sample data, nothing is saved.</Text>
        </View>
      ) : null}

      {step !== 'welcome' ? (
        <View style={styles.header}>
          <View style={column}>
            <View style={styles.headerRow}>
              <Text style={styles.headerLabel}>
                {questionNumber ? `Question ${questionNumber} of ${DEBRIEF_QUESTION_TOTAL}` : 'Almost done'}
              </Text>
              <Text style={[styles.saveText, saveState === 'error' && styles.saveTextError]} accessibilityLiveRegion="polite">
                {saveLabel(saveState)}
              </Text>
            </View>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${Math.round(progress * 100)}%` }]} />
            </View>
          </View>
        </View>
      ) : null}

      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          isDesktop && step !== 'items' && step !== 'jewishLife' && styles.scrollContentDesktop,
          (step === 'items' || step === 'jewishLife') && styles.scrollContentItems,
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={column}>
          <FadeIn key={step}>
            {step === 'welcome' ? (
              <Welcome session={session!} resumeStep={resumeStep} />
            ) : step === 'reward' ? (
              <RewardStep
                session={session!}
                chosen={chosenReward}
                onChoose={setChosenReward}
                giftEmail={giftEmail}
                onGiftEmail={setGiftEmail}
                giftEmailValid={giftEmailValid}
              />
            ) : (
              <DebriefQuestion
                step={step}
                answers={answers}
                patch={patch}
                boxItems={boxItems}
                isPilot={isPilot}
                hasKids={session?.hasKids ?? false}
                onAutoAdvance={advance}
              />
            )}
          </FadeIn>
          {submitError ? <Text style={styles.submitError}>{submitError}</Text> : null}
          {!stickyFooter ? actions : null}
        </View>
      </ScrollView>

      {stickyFooter ? (
        <View style={[styles.footer, !isDesktop && styles.footerMobile]}>
          <View style={column}>{actions}</View>
        </View>
      ) : null}
    </View>
  );
}

function Welcome({ session, resumeStep }: { session: DebriefSession; resumeStep: number }) {
  return (
    <View style={styles.welcomeWrap}>
      <Text style={styles.eyebrow}>After Hanukkah</Text>
      <Text style={styles.title} accessibilityRole="header">
        Thank you for sharing your experience with us
      </Text>
      <Text style={styles.sub}>
        This is our first year, and hearing how Hanukkah actually went for your family helps us make every box better. It takes about 3 minutes, and your answers save as you go.
      </Text>
      <Text style={styles.rewardSentence}>{welcomeReward(session)}</Text>
      {resumeStep > 0 ? <Text style={styles.sub}>You have answers saved from earlier. We will pick up where you stopped.</Text> : null}
    </View>
  );
}

function RewardStep({
  session,
  chosen,
  onChoose,
  giftEmail,
  onGiftEmail,
  giftEmailValid,
}: {
  session: DebriefSession;
  chosen: DebriefReward | null;
  onChoose: (r: DebriefReward | null) => void;
  giftEmail: string;
  onGiftEmail: (e: string) => void;
  giftEmailValid: boolean;
}) {
  if (session.audience === 'pilot') {
    return (
      <View style={{ gap: 16 }}>
        <Text style={styles.title} accessibilityRole="header">
          Almost there
        </Text>
        <View style={styles.rewardCard}>
          <Text style={styles.rewardText}>
            Your 3 pilot items stay free. We will not charge you for them.
          </Text>
        </View>
        <Text style={styles.sub}>Finish to send your answers. Thank you for being part of the pilot.</Text>
      </View>
    );
  }

  if (session.rewardWindow === 'jan') {
    return (
      <View style={{ gap: 16 }}>
        <Text style={styles.title} accessibilityRole="header">
          Choose your thank-you
        </Text>
        <Text style={styles.sub}>Pick one. You can finish on this page either way.</Text>
        <DebriefOptionList<DebriefReward>
          options={[
            { id: 'credit', label: `$${Math.round(session.rewardCreditCents / 100)} Grapejuice credit`, hint: 'Applied to your account right away, toward your next box.' },
            { id: 'gift_card', label: `$${Math.round(session.rewardGiftCardCents / 100)} Amazon gift card`, hint: 'Sent via email in the next 3–5 business days.' },
          ]}
          value={chosen}
          onChange={onChoose}
        />
        {chosen === 'gift_card' ? (
          <MobileField
            label="Send the gift card to"
            value={giftEmail}
            onChangeText={onGiftEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="emailAddress"
            error={giftEmail.length > 0 && !giftEmailValid ? 'Check the email address.' : null}
          />
        ) : null}
      </View>
    );
  }

  return (
    <View style={{ gap: 16 }}>
      <Text style={styles.title} accessibilityRole="header">
        Almost there
      </Text>
      <View style={styles.rewardCard}>
        <Text style={styles.rewardText}>
          Finish to add ${Math.round(session.rewardCreditCents / 100)} toward your next box. It is applied to your account as soon as you finish.
        </Text>
      </View>
    </View>
  );
}

function DoneScreen({
  body,
  futureUpdateLine,
  referralCode,
  isDesktop,
  onHome,
}: {
  body: string;
  futureUpdateLine: string | null;
  referralCode: string;
  isDesktop: boolean;
  onHome: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const referralUrl = `https://grapejuice.co/?ref=${referralCode}`;
  const copy = () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        void navigator.clipboard.writeText(referralUrl);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore
    }
  };

  return (
    <View style={styles.centerWrap}>
      <View style={[isDesktop ? styles.columnDesktop : styles.columnMobile, styles.doneWrap]}>
        <Text style={styles.doneTitle} accessibilityRole="header">
          Thank you!
        </Text>
        <Text style={styles.sub}>{body}</Text>
        {futureUpdateLine ? <Text style={styles.sub}>{futureUpdateLine}</Text> : null}

        <View style={styles.referralCard}>
          <Text style={styles.referralHeading}>Share Grapejuice and earn credit</Text>
          <Text style={styles.referralBody}>
            For any family that sets up an account with your link, you&apos;ll get a $10 credit (up to 5 families).
          </Text>
          <Pressable onPress={copy} accessibilityRole="button" accessibilityLabel="Copy referral link" style={styles.referralLinkWrap}>
            <Text style={styles.referralLink} selectable>
              {referralUrl}
            </Text>
          </Pressable>
        </View>

        <View style={styles.doneActions}>
          <MobileButton
            label={copied ? 'Copied to clipboard' : 'Copy my link'}
            onPress={copy}
            style={isDesktop ? styles.desktopPrimaryBtn : { width: '100%' }}
          />
          <Pressable onPress={onHome} accessibilityRole="link" hitSlop={8} style={styles.backToShopLink}>
            <Text style={styles.backToShopText}>Back to the shop</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function defaultReferralCode(firstName?: string): string {
  const base = (firstName || 'FAMILY').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 6) || 'FAMILY';
  return `${base}-10`;
}

function CenteredMessage({ title, body, isDesktop, children }: { title: string; body: string; isDesktop: boolean; children?: React.ReactNode }) {
  return (
    <View style={styles.centerWrap}>
      <View style={[isDesktop ? styles.columnDesktop : styles.columnMobile, { gap: 16 }]}>
        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
        <Text style={styles.sub}>{body}</Text>
        <View style={{ marginTop: 8 }}>{children}</View>
      </View>
    </View>
  );
}

/** Fades each new step in. Keyed by step so it replays on every screen. */
function FadeIn({ children }: { children: React.ReactNode }) {
  const opacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: true }).start();
  }, [opacity]);
  return <Animated.View style={{ opacity }}>{children}</Animated.View>;
}

function saveLabel(s: SaveState): string {
  switch (s) {
    case 'saving':
      return 'Saving';
    case 'saved':
      return 'Saved';
    case 'error':
      return 'Not saved yet';
    default:
      return '';
  }
}

function rewardCta(window: DebriefSession['rewardWindow'], pilot: boolean): string {
  if (pilot) return 'Finish';
  return window === 'jan' ? 'Finish and claim' : 'Finish';
}

function welcomeReward(s: DebriefSession): string {
  if (s.audience === 'pilot') {
    return `Submit by ${s.pilotDueLabel ?? 'Jan 15'} and your 3 pilot items stay free, with no charge.`;
  }
  const credit = Math.round(s.rewardCreditCents / 100);
  const gift = Math.round(s.rewardGiftCardCents / 100);
  if (s.rewardWindow === 'dec') return `Finish by Dec 31 and you will be given $${credit} in Grapejuice credit toward your next box.`;
  if (s.rewardWindow === 'jan') return `Finish by Jan 31 and you will be given your choice of $${credit} in Grapejuice credit toward your next box or a $${gift} Amazon gift card.`;
  return `When you finish, you will be given $${credit} in Grapejuice credit toward your next box.`;
}

function doneCopy(d: Done, pilot: boolean): string {
  if (pilot || d.reward == null) {
    return 'Your feedback is in. Your 3 pilot items stay free, with no charge.';
  }
  if (d.reward === 'gift_card') {
    return `Your $${Math.round(d.awardedCents / 100)} Amazon gift card will be sent via email to ${d.giftCardEmail.trim() || 'your email'} in the next 3–5 business days.`;
  }
  return `Your $${Math.round(d.awardedCents / 100)} credit is on your account, ready for your next box.`;
}

/**
 * Sample session for `?preview=debrief` (plus `&mode=pilot`, `&mode=jan`, `&mode=late`). Nothing is
 * read or written: every callable is skipped in preview mode.
 */
function previewSession(mode: DebriefPreviewMode): DebriefSession {
  const pilot = mode === 'pilot';
  const window: DebriefSession['rewardWindow'] = mode === 'jan' ? 'jan' : mode === 'late' ? 'late' : 'dec';
  const items: DebriefBoxItem[] = [
    { itemId: 'preview-candles', title: 'Candle set', imageUrl: null, pilot: false },
    { itemId: 'preview-dreidel', title: 'Dreidel set', imageUrl: null, pilot: pilot },
    { itemId: 'preview-storybook', title: 'Storybook', imageUrl: null, pilot: false },
    { itemId: 'preview-latke', title: 'Latke mix', imageUrl: null, pilot: false },
  ];
  return {
    audience: pilot ? 'pilot' : 'box',
    firstName: 'Sam',
    email: 'sam@example.com',
    hasKids: true,
    status: 'new',
    currentStep: 0,
    answers: null,
    boxItems: items,
    rewardWindow: window,
    rewardOptions: pilot ? [] : window === 'jan' ? ['credit', 'gift_card'] : ['credit'],
    rewardCreditCents: window === 'late' ? 1500 : 8000,
    rewardGiftCardCents: 2000,
    pilotDueLabel: 'Jan 15',
    completedReward: null,
  };
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: m.white },
  previewBar: { backgroundColor: m.warnBg, paddingHorizontal: 16, paddingVertical: 8 },
  previewText: { fontSize: 12.5, color: m.warn, textAlign: 'center', ...mFont(500) },
  header: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 12, gap: 10 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  headerLabel: { fontSize: 13, lineHeight: 18, color: m.goldDark, ...mFont(500) },
  saveText: { fontSize: 12.5, lineHeight: 16, color: m.muted, ...mFont(400) },
  saveTextError: { color: m.warn },
  progressTrack: { height: 4, borderRadius: 2, backgroundColor: m.beige, overflow: 'hidden' },
  progressFill: { height: 4, borderRadius: 2, backgroundColor: m.gold },
  scroll: { flex: 1 },
  scrollContent: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 72, alignItems: 'center' },
  scrollContentDesktop: { paddingBottom: 160 },
  scrollContentItems: { justifyContent: 'flex-start', paddingTop: 32, paddingBottom: 32 },
  columnMobile: { width: '100%' },
  columnDesktop: { width: '100%', maxWidth: 560, alignSelf: 'center' },
  footer: {
    borderTopWidth: 1,
    borderTopColor: m.lineWarm,
    backgroundColor: m.white,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
  },
  /** Clears the floating Rav launcher the storefront keeps in the bottom-left corner on phones. */
  footerMobile: { paddingBottom: 88 },
  footerRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  desktopActionsWrap: { marginTop: 28, alignItems: 'center' },
  desktopActions: { justifyContent: 'center' },
  tooltip: {
    alignSelf: 'center',
    backgroundColor: m.ink,
    borderRadius: mRadius.md,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginBottom: 10,
  },
  tooltipText: { fontSize: 13, lineHeight: 18, color: m.white, textAlign: 'center', ...mFont(400) },
  backBtn: { width: 104 },
  primaryBtn: { flex: 1 },
  desktopPrimaryBtn: { width: 220, paddingHorizontal: 28 },
  disabledContinue: {
    height: 52,
    borderRadius: mRadius.md,
    backgroundColor: '#E5E7EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledContinueText: { fontSize: 16, lineHeight: 20, color: '#9CA3AF', ...mFont(500) },
  centerWrap: { flex: 1, backgroundColor: m.white, paddingHorizontal: 16, justifyContent: 'center', alignItems: 'center' },
  welcomeWrap: { gap: 16, alignItems: 'center', width: '100%', maxWidth: 440, alignSelf: 'center' },
  eyebrow: { fontSize: 13, lineHeight: 18, color: m.goldDark, textAlign: 'center', ...mFont(500) },
  title: {
    fontSize: 26,
    lineHeight: 32,
    letterSpacing: -0.5,
    color: m.ink,
    textAlign: 'center',
    ...mFont(500),
    ...(Platform.OS === 'web' ? ({ textWrap: 'balance' } as object) : null),
  },
  sub: { fontSize: 15, lineHeight: 22, color: m.muted, textAlign: 'center', ...mFont(300) },
  rewardSentence: { fontSize: 16, lineHeight: 23, color: m.ink, textAlign: 'center', ...mFont(400) },
  rewardCard: {
    backgroundColor: m.beige,
    borderRadius: mRadius.lg,
    padding: 16,
    borderWidth: 1,
    borderColor: m.lineWarm,
  },
  rewardText: { fontSize: 16, lineHeight: 23, color: m.ink, textAlign: 'center', ...mFont(400) },
  submitError: { marginTop: 16, fontSize: 14, lineHeight: 20, color: m.warn, textAlign: 'center', ...mFont(400) },
  doneWrap: { gap: 16, alignItems: 'center', maxWidth: 460 },
  doneTitle: {
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -0.6,
    color: m.ink,
    textAlign: 'center',
    ...mFont(500),
    ...(Platform.OS === 'web' ? ({ textWrap: 'balance' } as object) : null),
  },
  referralCard: {
    width: '100%',
    backgroundColor: m.beige,
    borderRadius: mRadius.lg,
    padding: 18,
    borderWidth: 1,
    borderColor: m.lineWarm,
    gap: 10,
    alignItems: 'center',
    marginTop: 6,
  },
  referralHeading: { fontSize: 16, lineHeight: 22, color: m.ink, textAlign: 'center', ...mFont(500) },
  referralBody: { fontSize: 14, lineHeight: 20, color: m.muted, textAlign: 'center', ...mFont(400) },
  referralLinkWrap: {
    backgroundColor: m.white,
    borderWidth: 1,
    borderColor: m.gold,
    borderRadius: mRadius.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 4,
  },
  referralLink: { fontSize: 14, lineHeight: 20, color: m.ink, textAlign: 'center', textDecorationLine: 'underline', ...mFont(500) },
  copiedText: { fontSize: 12.5, lineHeight: 16, color: m.goldDark, textAlign: 'center', ...mFont(500) },
  doneActions: { width: '100%', alignItems: 'center', gap: 14, marginTop: 8 },
  backToShopLink: { paddingVertical: 4 },
  backToShopText: { fontSize: 14, lineHeight: 20, color: m.muted, textDecorationLine: 'underline', ...mFont(400) },
});
