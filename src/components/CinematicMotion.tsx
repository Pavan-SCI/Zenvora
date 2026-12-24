import { createContext, useCallback, useContext, useState } from 'react'
import type { ReactNode } from 'react'
import { m, MotionConfig, useReducedMotion, useScroll, useSpring } from 'motion/react'
import { Pause, Play } from 'lucide-react'

const MotionPreference = createContext({ enabled: true, canToggle: true, toggle: () => {} })

export function CinematicMotionProvider({ children }: { children: ReactNode }) {
  const systemReducedMotion = useReducedMotion()
  const [paused, setPaused] = useState(false)
  const toggle = useCallback(() => setPaused(previous => !previous), [])
  const enabled = !systemReducedMotion && !paused

  return <MotionPreference.Provider value={{ enabled, canToggle: !systemReducedMotion, toggle }}>
    <MotionConfig reducedMotion={enabled ? 'user' : 'always'}>
      <div className="app-shell" data-motion={enabled ? 'full' : 'reduced'}>{children}</div>
    </MotionConfig>
  </MotionPreference.Provider>
}

export function useCinematicMotion() {
  return useContext(MotionPreference)
}

export function MotionToggle() {
  const { enabled, canToggle, toggle } = useCinematicMotion()
  return <button type="button" className="cinema-motion-toggle" onClick={toggle} disabled={!canToggle} aria-pressed={!enabled} aria-label={!canToggle ? 'Motion reduced by your device settings' : enabled ? 'Pause motion' : 'Enable motion'}>
    {enabled ? <Pause size={13} /> : <Play size={13} />}<span>{!canToggle ? 'Reduced motion' : enabled ? 'Pause motion' : 'Enable motion'}</span>
  </button>
}

export function ScrollProgress() {
  const { scrollYProgress } = useScroll()
  const progress = useSpring(scrollYProgress, { stiffness: 180, damping: 30, restDelta: 0.001 })
  const { enabled } = useCinematicMotion()
  return <m.div className="cinema-scroll-progress" aria-hidden="true" style={{ scaleX: enabled ? progress : scrollYProgress }} />
}
