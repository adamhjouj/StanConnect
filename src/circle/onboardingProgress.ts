import type { Me } from '../../web/lib/contracts/member';
import type { OnboardingProgress } from '../../web/lib/contracts/onboarding';

// Everyone starts by connecting Instagram through Meta, after signing in with Instagram or email.
export function initialOnboarding(_me: Me): OnboardingProgress {
  return { step: 'instagram', inspirations: [] };
}

// Stanley messages members by their Instagram handle, so his step needs one.
export function afterInstagram(hasHandle: boolean): OnboardingProgress['step'] {
  return hasHandle ? 'stanley' : 'contacts';
}

export function afterContacts(me: Me): 'email' | 'inspirations' {
  return me.hasVerifiedEmail || me.membership?.status === 'admitted' || me.curator ? 'inspirations' : 'email';
}

export function onboardingProgress(me: Me): OnboardingProgress {
  if (me.onboarding?.step === 'profile') {
    return { ...me.onboarding, step: afterContacts(me) };
  }
  // Members from before the wizard was introduced can start it from Profile.
  return me.onboarding ?? (me.membership?.status === 'admitted' || me.curator
    ? { step: 'complete', inspirations: [] }
    : initialOnboarding(me));
}

export function nativeHome(me: Me) {
  return onboardingProgress(me).step === 'complete' ? '/web' : '/onboarding';
}
