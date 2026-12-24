import { m } from 'motion/react'
import type { ReactNode } from 'react'
import { useCinematicMotion } from './CinematicMotion'

export function Reveal({ children, className = '', delay = 0, direction = 'up', effect = 'rise', as = 'div' }: { children: ReactNode; className?: string; delay?: number; direction?: 'up' | 'left' | 'right'; effect?: 'rise' | 'unfold' | 'zoom'; as?: 'div' | 'p' }) {
  const { enabled } = useCinematicMotion()
  const x = direction === 'left' ? -64 : direction === 'right' ? 64 : 0
  const Tag = as === 'p' ? m.p : m.div
  return <Tag className={className} data-content-reveal={effect} initial={enabled ? { opacity: 0, x, y: direction === 'up' ? 64 : 0, scale: effect === 'zoom' ? 0.88 : effect === 'unfold' ? 0.94 : 1, rotateX: effect === 'unfold' ? 12 : 0 } : false} animate={!enabled ? { opacity: 1, x: 0, y: 0, scale: 1, rotateX: 0 } : undefined} whileInView={{ opacity: 1, x: 0, y: 0, scale: 1, rotateX: 0 }} viewport={{ once: false, amount: 0.12 }} transition={{ duration: enabled ? 0.9 : 0, delay: enabled ? delay : 0, ease: [0.22, 1, 0.36, 1] }}>{children}</Tag>
}
