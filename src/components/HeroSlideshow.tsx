import { useEffect, useRef, useState } from 'react'
import { m, useInView } from 'motion/react'
import type { MotionValue } from 'motion/react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { site } from '../config/site'
import { useCinematicMotion } from './CinematicMotion'

const slides = [
  { image: site.images.hero, srcSet: '/images/ella-bridge-mobile.webp 960w, /images/ella-bridge.webp 1920w', name: 'Ella', location: 'ELLA, SRI LANKA', alt: 'Nine Arch Bridge winding through the lush green hills of Ella, Sri Lanka', position: '61% 57%' },
  { image: site.images.kandy, name: 'Kandy', location: 'KANDY, SRI LANKA', alt: 'Temple of the Sacred Tooth Relic beside Kandy Lake in Sri Lanka', position: '62% 54%' },
  { image: site.images.river, name: 'Bentota River', location: 'BENTOTA, SRI LANKA', alt: 'Sunlit tropical mangroves reflected in the calm waters of Bentota River', position: '56% center' },
  { image: site.images.story, name: 'Sri Lanka coast', location: 'THE SOUTH COAST', alt: 'Palm trees overlooking the golden sands and turquoise waters of Sri Lanka’s south coast', position: '56% center' },
]

export function HeroSlideshow({ imageY, imageScale }: { imageY: MotionValue<string>; imageScale: MotionValue<number> }) {
  const ref = useRef<HTMLDivElement>(null)
  const inView = useInView(ref, { amount: 0.15 })
  const { enabled } = useCinematicMotion()
  const [activeIndex, setActiveIndex] = useState(0)
  const [loaded, setLoaded] = useState<number[]>([])
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [pageVisible, setPageVisible] = useState(true)
  const playing = enabled && inView && pageVisible && !hovered && !focused

  useEffect(() => {
    const updateVisibility = () => setPageVisible(document.visibilityState === 'visible')
    updateVisibility()
    document.addEventListener('visibilitychange', updateVisibility)
    return () => document.removeEventListener('visibilitychange', updateVisibility)
  }, [])

  useEffect(() => {
    if (!playing) return
    // Keep the current photograph visible until another image has finished loading.
    const next = Array.from({ length: slides.length - 1 }, (_, offset) => (activeIndex + offset + 1) % slides.length).find(index => loaded.includes(index))
    if (next === undefined) return
    const timer = window.setTimeout(() => setActiveIndex(next), 6500)
    return () => window.clearTimeout(timer)
  }, [activeIndex, loaded, playing])

  function step(direction: number) {
    for (let offset = 1; offset < slides.length; offset++) {
      const next = (activeIndex + offset * direction + slides.length) % slides.length
      if (loaded.includes(next)) { setActiveIndex(next); return }
    }
  }

  return <div ref={ref} className="hero-gallery" role="region" aria-roledescription="carousel" aria-label="Sri Lanka destinations">
    <m.div id="hero-photographs" className="hero-image" data-scroll-motion="hero-camera" style={{ y: enabled ? imageY : 0, scale: enabled ? imageScale : 1 }}>
      {slides.map((slide, index) => <div key={slide.image} className={`hero-photo-slide${index === activeIndex ? ' is-active' : ''}`} aria-hidden={index !== activeIndex} role="group" aria-roledescription="slide" aria-label={`${index + 1} of ${slides.length}: ${slide.name}`}>
        <img src={slide.image} srcSet={slide.srcSet} sizes={slide.srcSet ? '100vw' : undefined} width="1920" height="1440" alt={slide.alt} fetchPriority={index === 0 ? 'high' : 'low'} decoding="async" style={{ objectPosition: slide.position }} onLoad={() => setLoaded(previous => previous.includes(index) ? previous : [...previous, index])} />
      </div>)}
    </m.div>
    <m.div className="hero-scene-label" initial={enabled ? { opacity: 0 } : false} animate={{ opacity: 1 }} transition={{ duration: 0.9, delay: enabled ? 0.5 : 0 }}><span className="hero-scene-dot" /> YOUR ISLAND ESCAPE<span className="hero-scene-location">{slides[activeIndex].location}</span></m.div>
    <div className="hero-gallery-controls" data-playing={playing} onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)} onFocusCapture={() => setFocused(true)} onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false) }}>
      <span className="hero-gallery-count" aria-hidden="true"><strong>{String(activeIndex + 1).padStart(2, '0')}</strong><span>/ 04</span></span>
      <button type="button" className="hero-gallery-arrow" aria-label="Previous hero photo" aria-controls="hero-photographs" onClick={() => step(-1)} disabled={loaded.length < 2}><ChevronLeft size={17} /></button>
      <div className="hero-gallery-dots" role="group" aria-label="Choose a hero photo">{slides.map((slide, index) => <button type="button" key={slide.name} className={`hero-gallery-dot${index === activeIndex ? ' is-active' : ''}`} aria-label={`Show ${slide.name} photo`} aria-pressed={index === activeIndex} aria-controls="hero-photographs" disabled={!loaded.includes(index)} onClick={() => setActiveIndex(index)}><span /></button>)}</div>
      <button type="button" className="hero-gallery-arrow" aria-label="Next hero photo" aria-controls="hero-photographs" onClick={() => step(1)} disabled={loaded.length < 2}><ChevronRight size={17} /></button>
    </div>
  </div>
}
