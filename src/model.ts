export const interests = [
  'Photography', 'Film', 'Design', 'Music', 'Illustration', 'Writing',
  'Fashion', 'Food', 'Podcasts', 'Technology',
] as const;

export type Interest = (typeof interests)[number];

export type ProfileDraft = {
  name: string;
  role: string;
  city: string;
  neighborhood: string;
  bio: string;
  interests: Interest[];
};

export type Profile = ProfileDraft & { id: string };

export const activities = ['Coffee chat', 'Creative collab', 'Photo walk', 'Coworking'] as const;
export type Activity = (typeof activities)[number];

export type MeetupDraft = {
  id: string;
  recipientId: string;
  activity: Activity;
  venue: string;
  startsAt: string;
  note: string;
};

export type MeetupAction = 'accept' | 'decline' | 'cancel';

export type Meetup = MeetupDraft & {
  senderId: string;
  other: Pick<Profile, 'id' | 'name' | 'role'>;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
};

export type Network = {
  profile: Profile | null;
  creators: Profile[];
  meetups: Meetup[];
};

export const blankProfile: ProfileDraft = {
  name: '', role: '', city: '', neighborhood: '', bio: '', interests: [],
};

export const profileLimits = {
  name: 48, role: 60, city: 64, neighborhood: 48, bio: 400,
} as const;

export const meetupLimits = { venue: 100, note: 400 } as const;

export function cityKey(city: string) {
  return city.trim().normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
}

export function sharedInterests(creator: Profile, selected: readonly Interest[] = []) {
  return creator.interests.filter((interest) => selected.includes(interest));
}

export function cleanProfile(profile: ProfileDraft): ProfileDraft {
  return {
    name: profile.name.trim(),
    role: profile.role.trim(),
    city: profile.city.trim().replace(/\s+/g, ' '),
    neighborhood: profile.neighborhood.trim(),
    bio: profile.bio.trim(),
    interests: [...new Set(profile.interests)],
  };
}

export function profileError(profile: ProfileDraft) {
  if (!profile.name || !profile.role || !profile.city) {
    return 'Add your name, what you create, and your city.';
  }
  if (!profile.interests.length) {
    return 'Pick at least one creative interest.';
  }
  return null;
}
