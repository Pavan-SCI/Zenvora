import { useRef, useState } from 'react'
import type { FocusEvent, ReactNode } from 'react'
import { m, useScroll, useSpring, useTransform } from 'motion/react'
import { useCinematicMotion } from './CinematicMotion'

type Effect = 'lift' | 'unfold' | 'curtain' | 'slide'

export function ScrollSection({ id, className = '', effect = 'lift', children }: { id: string; className?: string; effect?: Effect; children: ReactNode }) {
  const sectionRef = useRef<HTMLElement>(null)
  const [keyboardFocused, setKeyboardFocused] = useState(false)
  const { enabled } = useCinematicMotion()
  const { scrollYProgress } = useScroll({ target: sectionRef, offset: ['start 96%', 'start 20%'] })
  const progress = useSpring(scrollYProgress, { stiffness: 165, damping: 28, mass: 0.3, restDelta: 0.002 })

  const yOffset = effect === 'unfold' ? 92 : effect === 'lift' ? 68 : 48
  const xOffset = effect === 'slide' ? 60 : effect === 'curtain' ? -24 : 0
  const startScale = effect === 'unfold' ? 0.915 : effect === 'curtain' ? 0.96 : 0.97
  const startRotateX = effect === 'unfold' ? 6.5 : 0

  const y = useTransform(progress, [0, 1], [yOffset, 0])
  const x = useTransform(progress, [0, 1], [xOffset, 0])
  const scale = useTransform(progress, [0, 1], [startScale, 1])
  const rotateX = useTransform(progress, [0, 1], [startRotateX, 0])
  const opacity = useTransform(progress, [0, 0.45], [effect === 'unfold' ? 0.65 : 0.8, 1])
  const curtainScale = useTransform(progress, [0, 0.88], [0.34, 0])
  const animate = enabled && !keyboardFocused

  function revealForKeyboard(event: FocusEvent) {
    if (event.target instanceof HTMLElement && event.target.matches(':focus-visible')) setKeyboardFocused(true)
  }

  return (
    <section id={id} ref={sectionRef} className={`scroll-section scroll-section-${effect}`} data-scroll-section={id} data-scroll-effect={effect}>
      <m.div
        className={`scroll-section-surface ${className}`}
        data-scroll-surface={id}
        onFocusCapture={revealForKeyboard}
        style={animate ? { y, x, scale, rotateX, opacity } : undefined}
      >
        {children}
        {effect === 'curtain' && animate && (
          <m.div className="scroll-section-veil" aria-hidden="true" style={{ scaleX: curtainScale }} />
        )}
      </m.div>
    </section>
  )
}
