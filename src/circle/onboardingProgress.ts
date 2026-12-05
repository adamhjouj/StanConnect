import type { Me } from '../../web/lib/contracts/member';
import type { OnboardingProgress } from '../../web/lib/contracts/onboarding';

export function initialOnboarding(me: Me): OnboardingProgress {
  return { step: me.instagramHandle ? 'stanley' : 'contacts', inspirations: [] };
}

export function onboardingProgress(me: Me): OnboardingProgress {
  if (me.onboarding?.step === 'complete' && me.destination === '/onboarding' && !me.curator) {
    return { ...me.onboarding, step: 'profile' };
  }
  // Members from before the wizard was introduced can start it from Profile.
  return me.onboarding ?? (me.membership?.status === 'admitted' || me.curator
    ? { step: 'complete', inspirations: [] }
    : initialOnboarding(me));
}

export function nativeHome(me: Me) {
  return onboardingProgress(me).step === 'complete' ? '/web' : '/onboarding';
}
