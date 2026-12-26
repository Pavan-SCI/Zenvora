import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Expand, Images, X } from 'lucide-react'
import type { Tour } from '../types'

export function TourGallery({ tour }: { tour: Tour }) {
  const [selected, setSelected] = useState(0)
  const [open, setOpen] = useState(false)
  const [imgErrorSrc, setImgErrorSrc] = useState<string | null>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const photos = tour.gallery.length > 0 ? tour.gallery : [{ src: tour.image, alt: tour.imageAlt, caption: tour.shortName }]
  const photo = photos[selected] ?? photos[0]
  const imageSet = photo.src === '/images/ella-bridge.webp' ? '/images/ella-bridge-mobile.webp 960w, /images/ella-bridge.webp 1920w' : undefined
  const isCoverPhoto = photo.src === tour.image || selected === 0
  const mainObjectPosition = isCoverPhoto ? (tour.imagePosition ?? '50% 50%') : '50% 50%'

  useEffect(() => {
    if (!open || !dialogRef.current) return
    const dialog = dialogRef.current
    const overflow = document.body.style.overflow
    dialog.showModal()
    document.body.style.overflow = 'hidden'
    return () => { dialog.close(); document.body.style.overflow = overflow }
  }, [open])

  function step(direction: number) {
    setSelected(previous => (previous + direction + photos.length) % photos.length)
  }

  return <section className="tour-gallery" aria-label={`${tour.shortName} photo gallery`}>
    <button type="button" className="tour-page-photo" onClick={() => setOpen(true)} aria-label={`Open photo gallery: ${photo.caption}`} aria-haspopup="dialog">
      {imgErrorSrc !== photo.src ? (
        <img
          src={photo.src}
          srcSet={imageSet}
          sizes="(max-width: 1280px) calc(100vw - 40px), 1216px"
          alt={photo.alt}
          width="1600"
          height="1000"
          fetchPriority="high"
          decoding="async"
          referrerPolicy="no-referrer"
          style={{ objectPosition: mainObjectPosition }}
          onError={() => setImgErrorSrc(photo.src)}
        />
      ) : (
        <div className="tour-photo-fallback" role="img" aria-label={photo.alt}>
          <span>{tour.shortName}</span>
        </div>
      )}
      <span className="tour-badge">{tour.badge}</span>
      <span className="tour-gallery-caption">{photo.caption}</span>
      <span className="tour-gallery-expand"><Expand size={16} aria-hidden="true" /><span>View photos</span><span className="tour-gallery-total">{photos.length}</span></span>
    </button>
    <div className="tour-gallery-bottom">
      <div className="tour-gallery-thumbnails" role="group" aria-label="Choose a tour photo">{photos.map((item, index) => <button key={`${index}-${item.src.slice(0, 48)}`} type="button" className={`tour-gallery-thumbnail${selected === index ? ' is-selected' : ''}`} aria-label={`Show photo ${index + 1}: ${item.caption}`} aria-pressed={selected === index} onClick={() => setSelected(index)}><img src={item.src} alt="" width="120" height="80" loading="lazy" decoding="async" referrerPolicy="no-referrer" /><span>{String(index + 1).padStart(2, '0')}</span></button>)}</div>
      <button type="button" className="tour-gallery-all" onClick={() => setOpen(true)} aria-haspopup="dialog"><Images size={17} aria-hidden="true" />All {photos.length} photos<ChevronRight size={15} aria-hidden="true" /></button>
    </div>
    <dialog ref={dialogRef} className="tour-photo-dialog" aria-labelledby={`${tour.id}-gallery-title`} onClose={() => setOpen(false)} onCancel={event => { event.preventDefault(); setOpen(false) }} onKeyDown={event => { if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); step(event.key === 'ArrowRight' ? 1 : -1) } }}>
      <header className="tour-viewer-header"><div><span>YOUR DAY, IN PICTURES</span><h2 id={`${tour.id}-gallery-title`}>{tour.shortName}</h2></div><button type="button" className="tour-viewer-close" onClick={() => setOpen(false)} aria-label="Close photo gallery" autoFocus><X size={23} aria-hidden="true" /></button></header>
      <div className="tour-viewer-stage" onClick={event => { if (event.target === event.currentTarget) setOpen(false) }}>
        <button type="button" className="tour-viewer-arrow previous" aria-label="Previous tour photo" onClick={() => step(-1)}><ChevronLeft size={25} aria-hidden="true" /></button>
        <img src={photo.src} alt={photo.alt} width="1600" height="1000" referrerPolicy="no-referrer" />
        <button type="button" className="tour-viewer-arrow next" aria-label="Next tour photo" onClick={() => step(1)}><ChevronRight size={25} aria-hidden="true" /></button>
      </div>
      <div className="tour-viewer-footer" aria-live="polite" aria-atomic="true"><p>{photo.caption}</p><span>{selected + 1} / {photos.length}</span></div>
    </dialog>
  </section>
}
