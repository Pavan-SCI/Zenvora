import { useRef } from 'react'
import { ArrowRight } from 'lucide-react'
import { m, useScroll, useTransform } from 'motion/react'
import type { MotionValue } from 'motion/react'
import { Reveal } from './Reveal'
import { useCinematicMotion } from './CinematicMotion'

const lines = ['The best part of the journey?', 'The way it makes you feel.']

export function ScrollQuote() {
  const ref = useRef<HTMLElement>(null)
  const { enabled } = useCinematicMotion()
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 92%', 'start 28%'] })
  const rotation = useTransform(scrollYProgress, [0, 1], [-80, 30])
  const lineScale = useTransform(scrollYProgress, [0, 1], [0, 1])
  return <section ref={ref} className="island-note container scroll-quote-section" aria-label="A little island inspiration">
    <m.div className="scroll-quote-rule" aria-hidden="true" style={{ scaleX: enabled ? lineScale : 1 }} />
    <m.span className="island-note-star" aria-hidden="true" style={{ rotate: enabled ? rotation : 0 }}>✳</m.span>
    <Reveal><span className="eyebrow">COLLECT MOMENTS, NOT JUST MILES.</span></Reveal>
    <p className="scroll-quote" aria-label="The best part of the journey? The way it makes you feel.">{lines.map((line, row) => <span key={line} className={`scroll-quote-line ${row ? 'scroll-quote-accent' : ''}`} aria-hidden="true">{line.split(' ').map((word, index) => <QuoteWord key={`${row}-${index}`} word={word} index={row * 6 + index} progress={scrollYProgress} />)}</span>)}</p>
    <Reveal delay={0.1}><a href="#plan-your-trip">Find your next good memory <ArrowRight size={17} /></a></Reveal>
  </section>
}

function QuoteWord({ word, index, progress }: { word: string; index: number; progress: MotionValue<number> }) {
  const { enabled } = useCinematicMotion()
  const start = index / 12 * 0.55
  const y = useTransform(progress, [start, start + 0.35], ['115%', '0%'])
  const rotate = useTransform(progress, [start, start + 0.35], [4, 0])
  return <span className="text-reveal-mask"><m.span className="scroll-quote-word" style={{ y: enabled ? y : 0, rotate: enabled ? rotate : 0 }}>{word}</m.span></span>
}
