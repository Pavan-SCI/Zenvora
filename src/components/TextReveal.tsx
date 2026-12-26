import { m } from 'motion/react'
import { useCinematicMotion } from './CinematicMotion'

export function TextReveal({ lines, className = '', accentLine = -1 }: { lines: string[]; className?: string; accentLine?: number }) {
  const { enabled } = useCinematicMotion()
  return (
    <m.h2
      className={`text-reveal ${className}`}
      aria-label={lines.join(' ')}
      initial={enabled ? 'hidden' : false}
      animate={!enabled ? 'visible' : undefined}
      whileInView={enabled ? 'visible' : undefined}
      viewport={{ once: false, amount: 'some', margin: '0px 0px -4% 0px' }}
      variants={{
        hidden: {},
        visible: { transition: { staggerChildren: enabled ? 0.055 : 0, delayChildren: enabled ? 0.03 : 0 } },
      }}
    >
      {lines.map((line, lineIndex) => (
        <span className={`text-reveal-line ${lineIndex === accentLine ? 'text-reveal-accent' : ''}`} aria-hidden="true" key={line}>
          {line.split(' ').map((word, index) => (
            <span className="text-reveal-mask" key={`${word}-${index}`}>
              <m.span
                className="text-reveal-word"
                variants={{
                  hidden: { y: '115%', rotate: 3, opacity: 0 },
                  visible: { y: 0, rotate: 0, opacity: 1, transition: { duration: enabled ? 0.72 : 0, ease: [0.22, 1, 0.36, 1] } },
                }}
              >
                {word}
              </m.span>
            </span>
          ))}
        </span>
      ))}
    </m.h2>
  )
}
