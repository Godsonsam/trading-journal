// Suggested tags shown in the UI. Users can add their own; these lists only
// drive suggestions and the "negative emotion" check in loss diagnosis.

export const SESSIONS = ['Asian', 'London', 'New York', 'Overlap'] as const;

export const SUGGESTED_CONDITION_TAGS = [
  'Trending',
  'Ranging',
  'High volatility',
  'Low volatility',
  'News day',
  'Choppy',
] as const;

/** Emotions that the diagnosis treats as a risk to decision quality (compared lowercase). */
export const NEGATIVE_EMOTIONS = [
  'fomo',
  'revenge',
  'anxious',
  'angry',
  'frustrated',
  'overconfident',
  'bored',
  'impatient',
  'greedy',
  'fearful',
  'tired',
] as const;

export const SUGGESTED_EMOTION_TAGS = [
  'Calm',
  'Focused',
  'Confident',
  'Patient',
  ...NEGATIVE_EMOTIONS.map((e) => (e === 'fomo' ? 'FOMO' : e[0].toUpperCase() + e.slice(1))),
] as const;
