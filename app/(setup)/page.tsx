import { initialProfile } from '@/lib/initial-profile'
import { inbox } from '@/lib/inbox'
import { Hub } from '@/components/hub'
export default async function Home() {
  const { id, name, imageUrl } = await initialProfile()
  const initial = await inbox(id, null).catch(() => null)
  return (
    <Hub
      key={id}
      me={{ id, name, imageUrl }}
      initial={initial ? { ...initial, messages: [] } : undefined}
    />
  )
}
