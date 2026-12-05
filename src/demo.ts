import type { Network, Profile } from './model';

const maya: Profile = {
  id: 'maya',
  name: 'Maya Shah',
  role: 'Photographer & visual storyteller',
  city: 'Toronto',
  neighborhood: 'West Queen West',
  bio: 'I shoot people, places, and the little things in between. Usually carrying a film camera. Up for a photo walk, a zine swap, or an afternoon making something together.',
  interests: ['Photography', 'Film', 'Design'],
};

const jules: Profile = {
  id: 'jules',
  name: 'Jules Okafor',
  role: 'Illustrator & art director',
  city: 'Toronto',
  neighborhood: 'Parkdale',
  bio: 'I make playful illustrations, gig posters, and little printed things. I’d love to meet people who want to trade ideas or work on an indie publication.',
  interests: ['Illustration', 'Design', 'Photography', 'Fashion'],
};

const alex: Profile = {
  id: 'alex',
  name: 'Alex Lin',
  role: 'Music producer & filmmaker',
  city: 'Toronto',
  neighborhood: 'Kensington Market',
  bio: 'Independent music and moving images are my favourite pairing. I’m looking for filmmakers and musicians to experiment with.',
  interests: ['Music', 'Film', 'Podcasts'],
};

const sam: Profile = {
  id: 'sam',
  name: 'Sam Rivera',
  role: 'Writer & food creator',
  city: 'Toronto',
  neighborhood: 'Leslieville',
  bio: 'I write about food and the people who make it. Always happy to find a new coffee spot or trade notes on an idea.',
  interests: ['Writing', 'Food', 'Photography'],
};

export const demoNetwork: Network = {
  profile: {
    id: 'demo-profile',
    name: 'Alex Morgan',
    role: 'Independent creator',
    city: 'Toronto',
    neighborhood: '',
    bio: '',
    interests: ['Photography', 'Film', 'Design'],
  },
  creators: [maya, jules, alex, sam],
  meetups: [],
};
