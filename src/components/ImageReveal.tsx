import { useRef } from 'react'
import type { ReactNode } from 'react'
import { m, useInView } from 'motion/react'
import { useCinematicMotion } from './CinematicMotion'

export function ImageReveal({ children, className = '' }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const inView = useInView(ref, { amount: 0.18, once: false })
  const { enabled } = useCinematicMotion()
  return <div ref={ref} className={`image-reveal ${className}`}>
    <m.div className="image-reveal-frame" data-image-reveal="wipe" initial={false} animate={{ clipPath: !enabled || inView ? 'inset(0% 0% 0% 0%)' : 'inset(0% 100% 0% 0%)', scale: !enabled || inView ? 1 : 1.12 }} transition={{ duration: enabled ? 1.15 : 0, ease: [0.22, 1, 0.36, 1] }}>{children}</m.div>
  </div>
}
