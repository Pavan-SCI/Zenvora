import { useRef, useState } from 'react'
import type { FocusEvent, ReactNode } from 'react'
import { m, useScroll, useSpring, useTransform } from 'motion/react'
import { useCinematicMotion } from './CinematicMotion'

type Effect = 'lift' | 'unfold' | 'curtain' | 'slide'

export function ScrollSection({ id, className = '', effect = 'lift', children }: { id: string; className?: string; effect?: Effect; children: ReactNode }) {
  const sectionRef = useRef<HTMLElement>(null)
  const [keyboardFocused, setKeyboardFocused] = useState(false)
  const { enabled } = useCinematicMotion()
  const { scrollYProgress } = useScroll({ target: sectionRef, offset: ['start 96%', 'start 18%'] })
  const progress = useSpring(scrollYProgress, { stiffness: 150, damping: 30, mass: 0.35 })
  const y = useTransform(progress, [0, 1], [effect === 'unfold' ? 100 : 72, 0])
  const x = useTransform(progress, [0, 1], [effect === 'slide' ? 65 : 0, 0])
  const scale = useTransform(progress, [0, 1], [effect === 'unfold' ? 0.91 : effect === 'curtain' ? 0.96 : 0.97, 1])
  const rotateX = useTransform(progress, [0, 1], [effect === 'unfold' ? 7 : 0, 0])
  const clipPath = useTransform(progress, [0, 1], effect === 'curtain'
    ? ['inset(0% 30% 0% 0% round 30px)', 'inset(0% 0% 0% 0% round 0px)']
    : effect === 'unfold'
      ? ['inset(9% 3% 0% 3% round 45px)', 'inset(0% 0% 0% 0% round 0px)']
      : ['inset(0% 0% 0% 0% round 0px)', 'inset(0% 0% 0% 0% round 0px)'])
  const animate = enabled && !keyboardFocused

  function revealForKeyboard(event: FocusEvent) {
    if (event.target instanceof HTMLElement && event.target.matches(':focus-visible')) setKeyboardFocused(true)
  }

  return <section id={id} ref={sectionRef} className={`scroll-section scroll-section-${effect}`} data-scroll-section={id} data-scroll-effect={effect}>
    <m.div className={`scroll-section-surface ${className}`} data-scroll-surface={id} onFocusCapture={revealForKeyboard} style={{ y: animate ? y : 0, x: animate ? x : 0, scale: animate ? scale : 1, rotateX: animate ? rotateX : 0, clipPath: animate ? clipPath : 'none' }}>{children}</m.div>
  </section>
}
