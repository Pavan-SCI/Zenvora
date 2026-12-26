import { ArrowUpRight, Heart, Leaf, Pencil } from 'lucide-react'
import { site } from '../config/site'
import { Reveal } from './Reveal'
import { useRef } from 'react'
import { m, useScroll, useSpring, useTransform } from 'motion/react'
import { useAdminMode } from '../contexts/AdminModeContext'
import { useSiteData } from '../contexts/SiteDataContext'
import { useCinematicMotion } from './CinematicMotion'
import { ScrollSection } from './ScrollSection'
import { TextReveal } from './TextReveal'
import { ImageReveal } from './ImageReveal'

export function StorySection() {
  const sectionRef = useRef<HTMLDivElement>(null)
  const { enabled } = useCinematicMotion()
  const { storyMedia } = useSiteData()
  const { editMode, openStoryPhoto } = useAdminMode()
  const { scrollYProgress } = useScroll({ target: sectionRef, offset: ['start end', 'end start'] })
  const cameraProgress = useSpring(scrollYProgress, { stiffness: 150, damping: 28, mass: 0.3, restDelta: 0.002 })
  const imageY = useTransform(cameraProgress, [0, 1], ['-7%', '7%'])
  const stampRotation = useTransform(cameraProgress, [0, 1], [-7, 12])
  return <ScrollSection id="our-story" effect="slide"><div ref={sectionRef} className="story-section container section-space cinematic-story">
    <Reveal className="story-visual" direction="left" effect="zoom">
      <ImageReveal className="story-photo">
        <m.img
          src={storyMedia.url}
          alt={storyMedia.alt}
          width="900"
          height="1100"
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          style={{ y: enabled ? imageY : 0 }}
        />
      </ImageReveal>
      {editMode && (
        <button
          type="button"
          className="inline-admin-story-btn"
          onClick={openStoryPhoto}
        >
          <Pencil size={13} /> Edit photo
        </button>
      )}
      <m.div className="story-stamp" style={{ rotate: enabled ? stampRotation : 0 }}><span>ROOTED IN SRI LANKA</span><img src={site.logo} alt="Zenvora Sri Lanka Tourism badge" width="105" height="105" loading="lazy" decoding="async" /><span>SHARED WITH HEART</span></m.div><span className="story-photo-caption">A small island. A very big welcome.</span></Reveal>
    <div className="story-copy"><Reveal direction="right"><span className="eyebrow"><span className="eyebrow-line" /> A NOTE FROM HOME</span></Reveal><TextReveal lines={['We don’t just', 'know the way.', 'We call it home.']} accentLine={2} /><Reveal as="p" className="story-intro" direction="right">Ayubowan. Welcome to our little corner of the world.</Reveal><Reveal as="p" direction="right" delay={0.08}>Zenvora began with a simple idea: the most memorable way to see Sri Lanka is with someone who cares about your day as much as you do.</Reveal><Reveal as="p" direction="right" delay={0.12}>We’re a local tour business with a love for this island — its misty hills, quiet rivers, living traditions and everyday kindness. We bring that love to every journey we help you plan.</Reveal><Reveal><div className="story-values"><span><Heart size={17} /> Personally planned</span><span><Leaf size={17} /> Locally rooted</span></div><a className="text-link" href="#plan-your-trip">Let’s create your island story <ArrowUpRight size={18} /></a></Reveal></div>
  </div></ScrollSection>
}
