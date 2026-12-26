import { useEffect, useRef, useState } from 'react'
import { m, useInView } from 'motion/react'
import type { MotionValue } from 'motion/react'
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, Eye, EyeOff, ImagePlus, Pencil, Trash2 } from 'lucide-react'
import { useSiteData } from '../contexts/SiteDataContext'
import { useAdminMode } from '../contexts/AdminModeContext'
import { useCinematicMotion } from './CinematicMotion'

export function HeroSlideshow({ imageY, imageScale }: { imageY: MotionValue<string>; imageScale: MotionValue<number> }) {
  const { heroSlides: publicSlides } = useSiteData()
  const {
    editMode,
    adminSlides,
    busyKey,
    openAddSlide,
    openEditSlide,
    toggleSlideActive,
    moveSlide,
    removeSlide,
  } = useAdminMode()

  const slides = editMode && adminSlides.length > 0 ? adminSlides : publicSlides

  const ref = useRef<HTMLDivElement>(null)
  const imgRefs = useRef<(HTMLImageElement | null)[]>([])
  const inView = useInView(ref, { amount: 0.15 })
  const { enabled } = useCinematicMotion()
  const [activeIndex, setActiveIndex] = useState(0)
  const [loaded, setLoaded] = useState<string[]>([])
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [pageVisible, setPageVisible] = useState(true)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const playing = !editMode && enabled && inView && pageVisible && !hovered && !focused && slides.length > 1

  const safeIndex = activeIndex < slides.length ? activeIndex : 0

  useEffect(() => {
    const alreadyLoaded: string[] = []
    slides.forEach((slide, index) => {
      const img = imgRefs.current[index]
      if (img?.complete && img.naturalWidth > 0) alreadyLoaded.push(slide.id)
    })
    if (alreadyLoaded.length > 0) {
      setLoaded(prev => {
        if (alreadyLoaded.every(id => prev.includes(id))) return prev
        return Array.from(new Set([...prev, ...alreadyLoaded]))
      })
    }
  }, [slides])

  useEffect(() => {
    setConfirmDeleteId(null)
  }, [safeIndex])

  useEffect(() => {
    const updateVisibility = () => setPageVisible(document.visibilityState === 'visible')
    updateVisibility()
    document.addEventListener('visibilitychange', updateVisibility)
    return () => document.removeEventListener('visibilitychange', updateVisibility)
  }, [])

  useEffect(() => {
    if (!playing) return
    const next = Array.from({ length: slides.length - 1 }, (_, offset) => (safeIndex + offset + 1) % slides.length).find(
      index => loaded.includes(slides[index].id)
    )
    if (next === undefined) return
    const timer = window.setTimeout(() => setActiveIndex(next), 6500)
    return () => window.clearTimeout(timer)
  }, [safeIndex, loaded, playing, slides])

  function step(direction: number) {
    for (let offset = 1; offset < slides.length; offset++) {
      const next = (safeIndex + offset * direction + slides.length) % slides.length
      if (editMode || loaded.includes(slides[next].id)) {
        setActiveIndex(next)
        return
      }
    }
  }

  const active = slides[safeIndex]
  if (!active) return null
  const isBusy = busyKey === `slide:${active.id}`

  return (
    <div ref={ref} className="hero-gallery" role="region" aria-roledescription="carousel" aria-label="Sri Lanka destinations">
      <m.div id="hero-photographs" className="hero-image" data-scroll-motion="hero-camera" style={{ y: enabled ? imageY : 0, scale: enabled ? imageScale : 1 }}>
        {slides.map((slide, index) => (
          <div
            key={slide.id}
            className={`hero-photo-slide${index === safeIndex ? ' is-active' : ''}${editMode && !slide.active ? ' is-admin-hidden' : ''}`}
            aria-hidden={index !== safeIndex}
            role="group"
            aria-roledescription="slide"
            aria-label={`${index + 1} of ${slides.length}: ${slide.name}`}
          >
            <img
              ref={el => { imgRefs.current[index] = el }}
              src={slide.imageUrl}
              width="1920"
              height="1080"
              alt={slide.alt}
              referrerPolicy="no-referrer"
              fetchPriority={index === 0 ? 'high' : 'low'}
              decoding="async"
              style={{ objectPosition: slide.position }}
              onLoad={() => setLoaded(previous => previous.includes(slide.id) ? previous : [...previous, slide.id])}
            />
          </div>
        ))}
      </m.div>

      {editMode && (
        <div className="inline-admin-hero-bar" role="toolbar" aria-label="Edit hero photo">
          <span className="inline-admin-tag">
            Hero {safeIndex + 1}/{slides.length}
            {!active.active && <em className="inline-admin-hidden-chip">Hidden</em>}
          </span>
          <button type="button" className="inline-admin-btn" onClick={() => openEditSlide(active)}>
            <Pencil size={13} /> Edit photo
          </button>
          <button type="button" className="inline-admin-btn" onClick={openAddSlide}>
            <ImagePlus size={13} /> Add photo
          </button>
          <button
            type="button"
            className="inline-admin-icon-btn"
            aria-label="Move slide earlier"
            disabled={safeIndex === 0 || isBusy}
            onClick={async () => {
              await moveSlide(slides, safeIndex, -1)
              setActiveIndex(Math.max(0, safeIndex - 1))
            }}
          >
            <ArrowLeft size={13} />
          </button>
          <button
            type="button"
            className="inline-admin-icon-btn"
            aria-label="Move slide later"
            disabled={safeIndex === slides.length - 1 || isBusy}
            onClick={async () => {
              await moveSlide(slides, safeIndex, 1)
              setActiveIndex(Math.min(slides.length - 1, safeIndex + 1))
            }}
          >
            <ArrowRight size={13} />
          </button>
          <button
            type="button"
            className="inline-admin-icon-btn"
            aria-label={active.active ? 'Hide slide from guests' : 'Show slide to guests'}
            disabled={isBusy}
            onClick={() => toggleSlideActive(active)}
          >
            {active.active ? <Eye size={13} /> : <EyeOff size={13} />}
          </button>
          {confirmDeleteId === active.id ? (
            <>
              <button
                type="button"
                className="inline-admin-btn is-danger"
                disabled={isBusy}
                onClick={async () => {
                  await removeSlide(active.id)
                  setConfirmDeleteId(null)
                  setActiveIndex(0)
                }}
              >
                Delete?
              </button>
              <button
                type="button"
                className="inline-admin-btn"
                onClick={() => setConfirmDeleteId(null)}
              >
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              className="inline-admin-icon-btn is-danger"
              aria-label={`Delete ${active.name} hero photo`}
              disabled={isBusy}
              onClick={() => setConfirmDeleteId(active.id)}
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>
      )}

      <m.div
        className="hero-scene-label"
        initial={enabled ? { opacity: 0 } : false}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.9, delay: enabled ? 0.5 : 0 }}
      >
        <span className="hero-scene-caption">{active.caption}</span>
        <span className="hero-scene-sep" aria-hidden="true">·</span>
        <span className="hero-scene-location">{active.location}</span>
      </m.div>

      {slides.length > 1 && (
        <div
          className="hero-gallery-controls"
          data-playing={playing}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          onFocusCapture={() => setFocused(true)}
          onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false) }}
        >
          <span className="hero-gallery-count" aria-hidden="true">
            <strong>{String(safeIndex + 1).padStart(2, '0')}</strong>
            <span>/ {String(slides.length).padStart(2, '0')}</span>
          </span>
          <div className="hero-gallery-dots" role="group" aria-label="Choose a hero photo">
            {slides.map((slide, index) => (
              <button
                type="button"
                key={slide.id}
                className={`hero-gallery-dot${index === safeIndex ? ' is-active' : ''}`}
                aria-label={`Show ${slide.name} photo`}
                aria-pressed={index === safeIndex}
                aria-controls="hero-photographs"
                disabled={!editMode && !loaded.includes(slide.id)}
                onClick={() => setActiveIndex(index)}
              >
                <span />
              </button>
            ))}
          </div>
          <div className="hero-gallery-arrows">
            <button
              type="button"
              className="hero-gallery-arrow"
              aria-label="Previous hero photo"
              aria-controls="hero-photographs"
              onClick={() => step(-1)}
              disabled={!editMode && loaded.length < 2}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              className="hero-gallery-arrow"
              aria-label="Next hero photo"
              aria-controls="hero-photographs"
              onClick={() => step(1)}
              disabled={!editMode && loaded.length < 2}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
