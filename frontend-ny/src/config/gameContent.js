/**
 * Single source of truth for Part 2 ("Road to the Party") text, choices,
 * player-type titles, allergy presets, map link, and invite details.
 */
export const GAME_CONTENT = {
  title: 'Road to the Party',
  subtitle: 'Dodge police & potholes. Grab party supplies. Top the leaderboard!',
  mapUrl: 'https://maps.app.goo.gl/5Vk1uhMbb3ji4iBC8',
  invite: {
    heading: 'Thanks for playing, you’re officially invited! 🎉',
    date: '31 December',
    time: '6:00 PM onwards',
    venue: 'Sree Eshwara Nilayam',
    calendarTitle: 'New Year’s Eve Party — Sree Eshwara Nilayam',
    calendarStartIso: '2026-12-31T18:00:00+05:30',
    calendarEndIso: '2027-01-01T01:00:00+05:30',
    calendarLocation: 'Sree Eshwara Nilayam (https://maps.app.goo.gl/5Vk1uhMbb3ji4iBC8)',
    calendarDescription:
      'You’re officially invited to the New Year’s Eve House Party at Sree Eshwara Nilayam! See you there.',
  },
  rides: [
    { id: 'cab', label: 'Cab', emoji: '🚕', short: 'Cab' },
    { id: 'bike', label: 'Bike', emoji: '🏍️', short: 'Bike' },
    { id: 'auto', label: 'Autorickshaw', emoji: '🛺', short: 'Auto' },
  ],
  bottles: [
    { id: 'alcohol', label: 'Alcohol bottles', emoji: '🍾', short: 'Alcohol', note: 'Party supplies — never on the road!' },
    { id: 'water', label: 'Water bottles', emoji: '💧', short: 'Water', note: 'Party supplies — stay hydrated!' },
  ],
  foods: [
    { id: 'veg', label: 'Veg', emoji: '🥦' },
    { id: 'non_veg', label: 'Non-veg', emoji: '🍗' },
  ],
  allergyPresets: ['Peanuts', 'Dairy', 'Gluten', 'Seafood', 'Eggs', 'Soy'],
  howToPlay: [
    'Swipe left / right (or ← / → keys) to switch lanes.',
    'Swipe up (or Space / ↑) to jump over potholes.',
    'Dodge police barricades — hitting one ends the try.',
    'Both bottle types give the same points. Nobody drinks on the road!',
    'You get 1 unscored practice run, then 3 scored tries. Best try counts!',
  ],
  // Easy to edit! Matches `backend-ny/games.gs` PLAYER_TYPES
  playerTypes: {
    'cab:alcohol:non_veg': 'Full Tank Legend',
    'cab:alcohol:veg': 'VIP Lounge Cruiser',
    'cab:water:non_veg': 'Smooth Operator',
    'cab:water:veg': 'Zen Chauffeur',
    'bike:alcohol:non_veg': 'Turbo Party Rebel',
    'bike:alcohol:veg': 'Midnight Rider',
    'bike:water:non_veg': 'Streetwise Sprinter',
    'bike:water:veg': 'Hydration Hero',
    'auto:alcohol:non_veg': 'Meter-Down Maverick',
    'auto:alcohol:veg': 'Turbo Rickshaw Boss',
    'auto:water:non_veg': 'Masala Express',
    'auto:water:veg': 'Eco Auto Captain',
  },
};

export function rideMeta(id) {
  return GAME_CONTENT.rides.find((r) => r.id === id) || GAME_CONTENT.rides[0];
}

export function bottleMeta(id) {
  return GAME_CONTENT.bottles.find((b) => b.id === id) || GAME_CONTENT.bottles[1];
}
