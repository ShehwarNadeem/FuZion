export const localAdapter = 'http://127.0.0.1:1235/v1/chat/completions'
export const portraits = [
  'Orbit',
  'Lynx',
  'Echo',
  'Bamboo',
  'Pixel',
  'Bloom',
  'Cosmo',
  'Frost',
] as const
export type Profile = { name: string; picture: number; personality: string }
export type Turn = { role: 'user' | 'assistant'; content: string }

export function newProfile(): Profile {
  return {
    name: 'Nova',
    picture: Math.floor(Math.random() * portraits.length),
    personality:
      'Be friendly and practical. Give clear answers and use examples when helpful.',
  }
}
export function readProfile(value: unknown): Profile | null {
  if (!value || typeof value !== 'object') return null
  const { name, picture, personality } = value as Profile
  if (
    typeof name !== 'string' ||
    !name.trim() ||
    name.length > 32 ||
    typeof personality !== 'string' ||
    personality.length > 800 ||
    !Number.isInteger(picture) ||
    picture < 0 ||
    picture >= portraits.length
  )
    return null
  return { name, picture, personality }
}
export function buildTurns(profile: Profile, turns: Turn[], url: string) {
  const content = [
    'Your name is ' + profile.name + '.',
    profile.personality.trim(),
  ]
    .filter(Boolean)
    .join(' ')
  // The local FuZion adapter accepts only user/assistant pairs.
  if (url === localAdapter && turns[0]?.role === 'user') {
    return [
      { role: 'user', content: content + '\n\n' + turns[0].content },
      ...turns.slice(1),
    ]
  }
  return [{ role: 'system', content }, ...turns]
}
