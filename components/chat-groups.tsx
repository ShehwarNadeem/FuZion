'use client'
import { useEffect, useState } from 'react'
import * as Menu from '@radix-ui/react-dropdown-menu'
import { Star, Pin, Code2, Gamepad2, MoreHorizontal, Check } from 'lucide-react'
import type { Thread } from '@/lib/social'
import {
  categoryOf,
  type Category,
  type ChatPrefs,
  type Group,
} from '@/lib/chat-groups'
import { sound } from '@/lib/sound'

export function useChatPrefs(me: string, notify: (msg: string) => void) {
  const key = 'fuzion-chats-' + me
  const [prefs, set] = useState<ChatPrefs>({
    pins: [],
    stars: [],
    categories: {},
  })
  useEffect(() => {
    function read() {
      try {
        const parsed = JSON.parse(localStorage.getItem(key) || 'null')
        const ids = (rows: unknown) =>
          Array.isArray(rows)
            ? rows.filter((id): id is string => typeof id === 'string')
            : []
        const categories: Record<string, Category> = {}
        for (const [id, c] of Object.entries(parsed?.categories || {}))
          if (c === 'Gamer' || c === 'Coder') categories[id] = c
        const pins =
          parsed?.pins ??
          JSON.parse(localStorage.getItem('fuzion-pins-' + me) || '[]')
        set({ pins: ids(pins), stars: ids(parsed?.stars), categories })
      } catch {}
    }
    read()
    const sync = (e: StorageEvent) => {
      if (e.key === key || e.key === null) read()
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [key, me])
  function save(next: ChatPrefs) {
    set(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      notify('Chat organization will reset on reload.')
    }
  }
  function toggle(id: string, field: 'stars' | 'pins') {
    const list = prefs[field]
    save({
      ...prefs,
      [field]: list.includes(id) ? list.filter((s) => s !== id) : [id, ...list],
    })
    sound('switch')
  }
  function move(id: string, category: Category) {
    save({ ...prefs, categories: { ...prefs.categories, [id]: category } })
  }
  return { prefs, toggle, move }
}
export type Organization = ReturnType<typeof useChatPrefs>
export function GroupHeading({ name, count }: { name: Group; count: number }) {
  const Icon = name === 'Starred' ? Star : name === 'Coder' ? Code2 : Gamepad2
  return (
    <h4 className="chatHeading" data-section={name}>
      <Icon fill={name === 'Starred' ? 'currentColor' : 'none'} />
      {name === 'Starred' ? 'Starred' : name + ' chats'}
      <span>{count}</span>
    </h4>
  )
}
export function ChatMenu({
  item,
  organization,
}: {
  item: Thread
  organization: Organization
}) {
  const { prefs, toggle, move } = organization
  const pinned = prefs.pins.includes(item.id)
  const starred = prefs.stars.includes(item.id)
  const category = categoryOf(item, prefs)
  const Mark = starred ? Star : pinned ? Pin : MoreHorizontal
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger
        className="chatOptions"
        title="Organize chat"
        aria-label={'Organize ' + item.name}
        data-starred={starred}
      >
        <Mark fill={starred || pinned ? 'currentColor' : 'none'} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          className="fz profileList organizeMenu"
          sideOffset={6}
          align="end"
          collisionPadding={10}
        >
          <Menu.Item onSelect={() => toggle(item.id, 'stars')}>
            <Star fill={starred ? 'currentColor' : 'none'} />
            {starred ? 'Unstar chat' : 'Star chat'}
          </Menu.Item>
          <Menu.Item onSelect={() => toggle(item.id, 'pins')}>
            <Pin />
            {pinned ? 'Unpin chat' : 'Pin chat'}
          </Menu.Item>
          <Menu.Separator />
          <Menu.Label>Chat category</Menu.Label>
          {(['Coder', 'Gamer'] as const).map((name) => {
            const Icon = name === 'Coder' ? Code2 : Gamepad2
            return (
              <Menu.Item
                key={name}
                onSelect={() => {
                  move(item.id, name)
                  sound('switch')
                }}
              >
                <Icon />
                {name} chats{' '}
                {name === category && <Check aria-label="Current category" />}
              </Menu.Item>
            )
          })}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  )
}
