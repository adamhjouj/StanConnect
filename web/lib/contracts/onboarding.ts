import { z } from 'zod';
import { instagramHandleInput } from './placement';

export const onboardingSchema = z.object({
  step: z.enum(['instagram', 'stanley', 'contacts', 'profile', 'email', 'inspirations', 'placement', 'complete']),
  inspirations: z.array(instagramHandleInput).max(12),
});

export type OnboardingProgress = z.infer<typeof onboardingSchema>;
