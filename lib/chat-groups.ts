import type { Thread } from './social'

export type Category = 'Coder' | 'Gamer'
export type Group = Category | 'Starred'
export type ChatPrefs = {
  pins: string[]
  stars: string[]
  categories: Record<string, Category>
}
export function categoryOf(t: Thread, prefs: ChatPrefs): Category {
  return prefs.categories[t.id] ?? (t.topic === 'Gaming' ? 'Gamer' : 'Coder')
}

export function groupChats(chats: Thread[], dev: boolean, prefs: ChatPrefs) {
  const stars = new Set(prefs.stars),
    pins = new Set(prefs.pins)
  const groups: Record<Group, Thread[]> = { Starred: [], Coder: [], Gamer: [] }
  for (const t of chats) {
    groups[stars.has(t.id) ? 'Starred' : categoryOf(t, prefs)].push(t)
  }
  const order: Group[] = dev
    ? ['Starred', 'Coder', 'Gamer']
    : ['Starred', 'Gamer', 'Coder']
  return order.map((name) => ({
    name,
    rows: groups[name].sort(
      (a, b) =>
        Number(pins.has(b.id)) - Number(pins.has(a.id)) ||
        (b.latest || 0) - (a.latest || 0),
    ),
  }))
}
