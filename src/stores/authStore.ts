import { create } from 'zustand';
import {
  signInWithEmail,
  signUpWithEmail,
  signInWithGoogle,
  signInWithApple,
  signOut,
  signInWithToken as signInWithTokenRequest,
  resetPassword,
  changePassword as changePasswordRequest,
  onAuthStateChange,
  completeGoogleRedirectIfNeeded,
  getCurrentAuthUser,
  waitForAuthStateReady,
  GOOGLE_REDIRECT_PENDING,
  GOOGLE_REDIRECT_SESSION_LOST,
  isRestrictedWebAuthEnvironment,
  type AuthUser,
} from '../services/auth/auth';
import {
  persistGuestToAccount,
  type PersistGuestOptions,
} from '../services/guest/persistGuestToAccount';
import { useGuestSessionStore } from './guestSessionStore';
import { boxRevealHandoffActive } from '../services/box/boxBuildResume';
import { useBoxPresenceStore } from './boxPresenceStore';
import { claimStoredFamilyReferral } from '../services/promo/promoSession';
import type { AuthReturnRoute } from './authFlowStore';

let guestMergeInFlight: Promise<boolean> | null = null;
let guestMergeUid: string | null = null;
/** Set before a sign-in starts: the auth-state listener can begin the merge before the caller does. */
let nextMergeOptions: PersistGuestOptions | undefined;

async function mergeGuestSession(user: AuthUser): Promise<boolean> {
  if (guestMergeInFlight && guestMergeUid === user.uid) {
    return guestMergeInFlight;
  }
  const options = nextMergeOptions;
  nextMergeOptions = undefined;
  guestMergeUid = user.uid;
  guestMergeInFlight = persistGuestToAccount(user, options)
    .then(() => true)
    .catch((error) => {
      console.warn('[auth] Guest session merge failed:', error);
      return false;
    })
    .finally(() => {
      guestMergeInFlight = null;
      guestMergeUid = null;
    });
  return guestMergeInFlight;
}

function commitAuthenticatedUser(
  set: (partial: {
    user: AuthUser;
    isAuthenticated: true;
    isLoading: false;
    error: null;
  }) => void,
  user: AuthUser,
  clearGuest: boolean
) {
  set({ user, isAuthenticated: true, isLoading: false, error: null });
  useBoxPresenceStore.getState().setWasAuthenticated(true);
  void claimStoredFamilyReferral();
  // Mid box-reveal the guest store IS the box. Wiping it before the profile
  // catches up remounts onboarding on Your Family.
  if (clearGuest && !boxRevealHandoffActive()) {
    useGuestSessionStore.getState().reset();
  }
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message === GOOGLE_REDIRECT_PENDING) {
    return 'Redirecting to Google…';
  }
  if (error instanceof Error && error.message === GOOGLE_REDIRECT_SESSION_LOST) {
    if (isRestrictedWebAuthEnvironment()) {
      return 'Google sign-in doesn’t work in this in-app browser. Use your email instead, or open this page in Safari or Chrome.';
    }
    return 'Google sign-in couldn’t finish because this browser blocked site data. Use your email instead, or try another browser.';
  }
  if (typeof error === 'object' && error !== null && 'code' in error && 'message' in error) {
    const code = String((error as { code: unknown }).code);
    const message = String((error as { message: unknown }).message);
    if (code === 'auth/popup-blocked') {
      return 'Google sign-in popup was blocked. Allow popups for this site, open in Chrome, or use email sign-in.';
    }
    if (code === 'auth/unauthorized-domain') {
      return 'This domain is not authorized for Google sign-in. Add localhost in Firebase Console → Authentication → Settings → Authorized domains.';
    }
    if (code === 'auth/internal-error') {
      if (typeof window !== 'undefined' && isRestrictedWebAuthEnvironment()) {
        return 'Google sign-in doesn’t work in this in-app browser. Use your email instead, or open this page in Safari or Chrome.';
      }
      return 'Google sign-in didn’t go through. Try again, or use your email instead.';
    }
    if (code === 'auth/wrong-password') {
      return 'Current password is incorrect.';
    }
    if (
      code === 'auth/invalid-credential' ||
      code === 'auth/invalid-login-credentials' ||
      code === 'auth/user-not-found'
    ) {
      return 'Email or password did not match. If you usually use Google, tap Continue with Google instead — or create an account if you have not signed up on this project yet.';
    }
    if (code === 'auth/invalid-email') {
      return 'That email address does not look valid.';
    }
    if (code === 'auth/too-many-requests') {
      return 'Too many failed attempts. Wait a minute and try again, or reset your password.';
    }
    if (code === 'auth/expired-action-code' || code === 'auth/invalid-action-code') {
      return 'This reset link is invalid or has expired. Request a new one from sign in.';
    }
    if (code === 'auth/weak-password') {
      return 'Use a password with at least 6 characters.';
    }
    if (code === 'auth/requires-recent-login') {
      return 'For security, sign out and sign back in, then try changing your password again.';
    }
    if (code === 'auth/missing-email') {
      return 'Enter the email address for your account.';
    }
    if (code === 'auth/operation-not-allowed') {
      return 'Email/password sign-in is disabled for this Firebase project. Enable it in Authentication → Sign-in method.';
    }
    return message;
  }
  if (error instanceof Error) return error.message;
  return 'An unexpected error occurred';
}

/** Any auth return — RootNavigator restores the same set after the redirect. */
export type GoogleSignInReturnTo = AuthReturnRoute;

interface AuthState {
  user: AuthUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  error: string | null;
  initialize: () => () => void;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, displayName: string) => Promise<void>;
  googleSignIn: (returnTo?: GoogleSignInReturnTo | null) => Promise<void>;
  appleSignIn: () => Promise<void>;
  /** Server-minted custom token (email gate / login link); merges the guest box like any sign-in. */
  signInWithToken: (customToken: string, options?: PersistGuestOptions) => Promise<void>;
  /** Refresh provider flags after linking a password or Google. */
  setUser: (user: AuthUser) => void;
  logout: () => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  changePassword: (currentPassword: string, nextPassword: string) => Promise<void>;
  clearError: () => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  isLoading: true,
  isAuthenticated: false,
  error: null,

  initialize: () => {
    let cancelled = false;
    let redirectSettled = false;
    let authStateSettled = false;

    const finishLoadingIfReady = () => {
      if (cancelled || !redirectSettled || !authStateSettled) return;
      set((s) => (s.isLoading ? { isLoading: false } : s));
    };

    void (async () => {
      try {
        const redirected = await completeGoogleRedirectIfNeeded();
        if (cancelled) return;
        if (redirected) {
          const merged = await mergeGuestSession(redirected);
          commitAuthenticatedUser(set, redirected, merged);
        }
      } catch (error) {
        if (cancelled) return;
        set({ error: getErrorMessage(error) });
      } finally {
        redirectSettled = true;
        // The guest's null auth event usually fires before the redirect check settles and is
        // ignored above; without this, guests wait on the 8s fallback.
        if (!authStateSettled) {
          try {
            await waitForAuthStateReady();
          } catch {
            /* fallback timer covers it */
          }
          if (!cancelled && !authStateSettled && !getCurrentAuthUser()) {
            authStateSettled = true;
            set({ user: null, isAuthenticated: false });
          }
        }
        finishLoadingIfReady();
      }
    })();

    const unsubscribe = onAuthStateChange((user) => {
      if (cancelled) return;
      if (user) {
        const prev = get().user;
        const needsMerge = !prev || prev.uid !== user.uid;
        if (needsMerge) {
          // Persist the guest box before SessionContext loads a stub profile
          // with onboardingComplete: false (that gate dumps them into onboarding).
          void (async () => {
            const merged = await mergeGuestSession(user);
            if (cancelled) return;
            authStateSettled = true;
            commitAuthenticatedUser(set, user, merged);
            finishLoadingIfReady();
          })();
          return;
        }
        authStateSettled = true;
        useBoxPresenceStore.getState().setWasAuthenticated(true);
        set({ user, isAuthenticated: true });
      } else if (redirectSettled) {
        // Ignore null until redirect completion — Auth often emits null before getRedirectResult.
        // If Firebase already has a currentUser, prefer that over a stale null event.
        authStateSettled = true;
        const current = getCurrentAuthUser();
        if (current) {
          useBoxPresenceStore.getState().setWasAuthenticated(true);
          set({ user: current, isAuthenticated: true });
        } else {
          set({ user: null, isAuthenticated: false });
        }
      }
      // Premature null before redirect settles: do not mark auth settled — that used to
      // clear isLoading as a guest, then flash into the restored signed-in session.
      finishLoadingIfReady();
    });

    const fallback = setTimeout(() => {
      redirectSettled = true;
      authStateSettled = true;
      finishLoadingIfReady();
    }, 8000);

    return () => {
      cancelled = true;
      unsubscribe();
      clearTimeout(fallback);
    };
  },

  signIn: async (email, password) => {
    set({ isLoading: true, error: null });
    try {
      const user = await signInWithEmail(email, password);
      const merged = await mergeGuestSession(user);
      commitAuthenticatedUser(set, user, merged);
    } catch (error) {
      set({ error: getErrorMessage(error), isLoading: false });
      throw error;
    }
  },

  signUp: async (email, password, displayName) => {
    set({ isLoading: true, error: null });
    try {
      const user = await signUpWithEmail(email, password, displayName);
      const merged = await mergeGuestSession(user);
      commitAuthenticatedUser(set, user, merged);
    } catch (error) {
      set({ error: getErrorMessage(error), isLoading: false });
      throw error;
    }
  },

  googleSignIn: async (returnTo) => {
    set({ isLoading: true, error: null });
    try {
      const user = await signInWithGoogle(returnTo ?? null);
      const merged = await mergeGuestSession(user);
      commitAuthenticatedUser(set, user, merged);
    } catch (error) {
      if (error instanceof Error && error.message === GOOGLE_REDIRECT_PENDING) {
        // Keep loading while the browser navigates to Google.
        set({ error: null, isLoading: true });
        return;
      }
      set({ error: getErrorMessage(error), isLoading: false });
      throw error;
    }
  },

  appleSignIn: async () => {
    set({ isLoading: true, error: null });
    try {
      const user = await signInWithApple();
      const merged = await mergeGuestSession(user);
      commitAuthenticatedUser(set, user, merged);
    } catch (error) {
      set({ error: getErrorMessage(error), isLoading: false });
      throw error;
    }
  },

  signInWithToken: async (customToken, options) => {
    set({ isLoading: true, error: null });
    nextMergeOptions = options;
    try {
      const user = await signInWithTokenRequest(customToken);
      const merged = await mergeGuestSession(user);
      commitAuthenticatedUser(set, user, merged);
    } catch (error) {
      nextMergeOptions = undefined;
      set({ error: getErrorMessage(error), isLoading: false });
      throw error;
    }
  },

  setUser: (user) => set({ user }),

  logout: async () => {
    await signOut();
    useBoxPresenceStore.getState().clearLastSignedIn();
    set({ user: null, isAuthenticated: false, error: null });
  },

  sendPasswordReset: async (email) => {
    set({ error: null });
    try {
      await resetPassword(email);
    } catch (error) {
      // Don’t reveal whether the email exists — show a generic path via the UI success state.
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code: unknown }).code)
          : null;
      if (code === 'auth/user-not-found' || code === 'auth/invalid-email') {
        // Still surface invalid-email; swallow user-not-found for privacy.
        if (code === 'auth/invalid-email') {
          set({ error: getErrorMessage(error) });
          throw error;
        }
        return;
      }
      set({ error: getErrorMessage(error) });
      throw error;
    }
  },

  changePassword: async (currentPassword, nextPassword) => {
    set({ error: null });
    try {
      await changePasswordRequest(currentPassword, nextPassword);
    } catch (error) {
      set({ error: getErrorMessage(error) });
      throw error;
    }
  },

  clearError: () => set({ error: null }),
}));
