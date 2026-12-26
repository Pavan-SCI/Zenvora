import { useRef } from 'react'
import { ArrowRight } from 'lucide-react'
import { m, useScroll, useSpring, useTransform } from 'motion/react'
import type { MotionValue } from 'motion/react'
import { Reveal } from './Reveal'
import { useCinematicMotion } from './CinematicMotion'

const lines = ['The best part of the journey?', 'The way it makes you feel.']

export function ScrollQuote() {
  const ref = useRef<HTMLElement>(null)
  const { enabled } = useCinematicMotion()
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 92%', 'start 28%'] })
  const progress = useSpring(scrollYProgress, { stiffness: 170, damping: 28, mass: 0.28, restDelta: 0.002 })
  const rotation = useTransform(progress, [0, 1], [-80, 30])
  const lineScale = useTransform(progress, [0, 1], [0, 1])

  return (
    <section ref={ref} className="island-note container scroll-quote-section" aria-label="A little island inspiration">
      <m.div className="scroll-quote-rule" aria-hidden="true" style={{ scaleX: enabled ? lineScale : 1 }} />
      <m.span className="island-note-star" aria-hidden="true" style={{ rotate: enabled ? rotation : 0 }}>✳</m.span>
      <Reveal><span className="eyebrow">COLLECT MOMENTS, NOT JUST MILES.</span></Reveal>
      <p className="scroll-quote" aria-label="The best part of the journey? The way it makes you feel.">
        {lines.map((line, row) => (
          <span key={line} className={`scroll-quote-line ${row ? 'scroll-quote-accent' : ''}`} aria-hidden="true">
            {line.split(' ').map((word, index) => (
              <QuoteWord key={`${row}-${index}`} word={word} index={row * 6 + index} progress={progress} enabled={enabled} />
            ))}
          </span>
        ))}
      </p>
      <Reveal delay={0.1}><a href="#plan-your-trip">Find your next good memory <ArrowRight size={17} /></a></Reveal>
    </section>
  )
}

function QuoteWord({ word, index, progress, enabled }: { word: string; index: number; progress: MotionValue<number>; enabled: boolean }) {
  const start = (index / 12) * 0.55
  const y = useTransform(progress, [start, start + 0.35], [46, 0])
  const rotate = useTransform(progress, [start, start + 0.35], [4, 0])
  return (
    <span className="text-reveal-mask">
      <m.span className="scroll-quote-word" style={enabled ? { y, rotate } : undefined}>
        {word}
      </m.span>
    </span>
  )
}
