import { useRef } from 'react'
import type { ReactNode } from 'react'
import { m, useInView } from 'motion/react'
import { useCinematicMotion } from './CinematicMotion'

export function ImageReveal({ children, className = '' }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const inView = useInView(ref, { amount: 'some', once: false })
  const { enabled } = useCinematicMotion()
  const shown = !enabled || inView

  return (
    <div ref={ref} className={`image-reveal ${className}`}>
      <m.div
        className="image-reveal-frame"
        data-image-reveal="wipe"
        initial={false}
        animate={{ scale: shown ? 1 : 1.12 }}
        transition={{ duration: enabled ? 1.05 : 0, ease: [0.22, 1, 0.36, 1] }}
      >
        {children}
      </m.div>
      {enabled && (
        <m.div
          className="image-reveal-veil"
          aria-hidden="true"
          initial={false}
          animate={{ scaleX: shown ? 0 : 1 }}
          transition={{ duration: 0.95, ease: [0.22, 1, 0.36, 1] }}
        />
      )}
    </div>
  )
}
