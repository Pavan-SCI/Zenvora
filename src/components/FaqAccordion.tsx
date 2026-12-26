import { useState } from 'react'
import { AnimatePresence, m } from 'motion/react'
import { ArrowUpRight, Minus, Plus } from 'lucide-react'
import { faqs } from '../data/faqs'
import { whatsappLink } from '../lib/booking'
import { Reveal } from './Reveal'
import { ScrollSection } from './ScrollSection'
import { TextReveal } from './TextReveal'
import { useCinematicMotion } from './CinematicMotion'

export function FaqAccordion() {
  const [open, setOpen] = useState<number | null>(0)
  const { enabled } = useCinematicMotion()
  return (
    <ScrollSection id="faqs" className="faq-section container section-space" effect="lift">
      <Reveal className="faq-intro">
        <span className="eyebrow"><span className="eyebrow-line" /> GOOD TO KNOW</span>
        <TextReveal lines={['A few things', 'you might wonder.']} />
        <p>A little clarity before your adventure.<br />Still have a question? We’re right here.</p>
        <a className="text-link" href={whatsappLink('Hello Zenvora! I have a question about your tours.')} target="_blank" rel="noopener noreferrer">
          Ask us anything <ArrowUpRight size={17} />
        </a>
      </Reveal>
      <div className="faq-list">
        {faqs.map((faq, index) => (
          <m.div
            className={`faq-item ${open === index ? 'is-open' : ''}`}
            key={faq.question}
            data-faq-reveal="row"
            initial={enabled ? { opacity: 0, x: 42 } : false}
            animate={!enabled ? { opacity: 1, x: 0 } : undefined}
            whileInView={enabled ? { opacity: 1, x: 0 } : undefined}
            viewport={{ once: false, amount: 'some' }}
            transition={{ duration: enabled ? 0.58 : 0, delay: enabled ? (index % 3) * 0.045 : 0, ease: [0.22, 1, 0.36, 1] }}
          >
            <h3>
              <button
                aria-expanded={open === index}
                aria-controls={`faq-answer-${index}`}
                id={`faq-question-${index}`}
                onClick={() => setOpen(open === index ? null : index)}
              >
                <span>{faq.question}</span>
                {open === index ? <Minus size={17} /> : <Plus size={17} />}
              </button>
            </h3>
            <AnimatePresence initial={false}>
              {open === index && (
                <m.div
                  id={`faq-answer-${index}`}
                  role="region"
                  aria-labelledby={`faq-question-${index}`}
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                >
                  <p>{faq.answer}</p>
                </m.div>
              )}
            </AnimatePresence>
          </m.div>
        ))}
      </div>
    </ScrollSection>
  )
}
