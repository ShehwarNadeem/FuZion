import { useEffect, type RefObject } from 'react'

export function useChatKeyboard(
  area: RefObject<HTMLDivElement>,
  pinned: RefObject<boolean>,
) {
  useEffect(() => {
    const viewport = window.visualViewport
    const frame = area.current?.closest<HTMLElement>('.workspace')
    if (!viewport || !frame) return
    let id = 0
    const resize = () => {
      cancelAnimationFrame(id)
      id = requestAnimationFrame(() => {
        if (
          viewport.scale !== 1 ||
          !frame.contains(document.activeElement) ||
          !document.activeElement?.matches('.compose :is(input, textarea)') ||
          window.innerHeight - viewport.height < 90
        ) {
          frame.style.removeProperty('--keyboard-height')
          frame.style.removeProperty('--keyboard-top')
        } else {
          frame.style.setProperty('--keyboard-height', viewport.height + 'px')
          frame.style.setProperty('--keyboard-top', viewport.offsetTop + 'px')
        }
        if (area.current && pinned.current)
          area.current.scrollTop = area.current.scrollHeight
      })
    }
    viewport.addEventListener('resize', resize)
    viewport.addEventListener('scroll', resize)
    frame.addEventListener('focusin', resize)
    frame.addEventListener('focusout', resize)
    return () => {
      cancelAnimationFrame(id)
      viewport.removeEventListener('resize', resize)
      viewport.removeEventListener('scroll', resize)
      frame.removeEventListener('focusin', resize)
      frame.removeEventListener('focusout', resize)
      frame.style.removeProperty('--keyboard-height')
      frame.style.removeProperty('--keyboard-top')
    }
  }, [area, pinned])
}
