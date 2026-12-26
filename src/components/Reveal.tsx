import { m } from 'motion/react'
import type { ReactNode } from 'react'
import { useCinematicMotion } from './CinematicMotion'

export function Reveal({ children, className = '', delay = 0, direction = 'up', effect = 'rise', as = 'div' }: { children: ReactNode; className?: string; delay?: number; direction?: 'up' | 'left' | 'right'; effect?: 'rise' | 'unfold' | 'zoom'; as?: 'div' | 'p' }) {
  const { enabled } = useCinematicMotion()
  const x = direction === 'left' ? -56 : direction === 'right' ? 56 : 0
  const y = direction === 'up' ? 52 : 0
  const initialScale = effect === 'zoom' ? 0.89 : effect === 'unfold' ? 0.94 : 1
  const initialRotateX = effect === 'unfold' ? 10 : 0
  const Tag = as === 'p' ? m.p : m.div

  return (
    <Tag
      className={className}
      data-content-reveal={effect}
      initial={enabled ? { opacity: 0, x, y, scale: initialScale, rotateX: initialRotateX } : false}
      animate={!enabled ? { opacity: 1, x: 0, y: 0, scale: 1, rotateX: 0 } : undefined}
      whileInView={enabled ? { opacity: 1, x: 0, y: 0, scale: 1, rotateX: 0 } : undefined}
      viewport={{ once: false, amount: 'some', margin: '0px 0px -4% 0px' }}
      transition={{ duration: enabled ? 0.78 : 0, delay: enabled ? Math.min(delay, 0.34) : 0, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </Tag>
  )
}
