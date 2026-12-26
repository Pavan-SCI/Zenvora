import { createContext, useContext } from 'react'
import type { ReactNode } from 'react'
import { m, MotionConfig, useReducedMotion, useScroll, useSpring } from 'motion/react'

const MotionPreference = createContext({ enabled: true })

export function CinematicMotionProvider({ children }: { children: ReactNode }) {
  const systemReducedMotion = useReducedMotion()
  const enabled = !systemReducedMotion

  return (
    <MotionPreference.Provider value={{ enabled }}>
      <MotionConfig reducedMotion="user">
        <div className="app-shell" data-motion={enabled ? 'full' : 'reduced'}>{children}</div>
      </MotionConfig>
    </MotionPreference.Provider>
  )
}

export function useCinematicMotion() {
  return useContext(MotionPreference)
}

export function ScrollProgress() {
  const { scrollYProgress } = useScroll()
  const progress = useSpring(scrollYProgress, { stiffness: 190, damping: 30, mass: 0.25, restDelta: 0.002 })
  const { enabled } = useCinematicMotion()
  return <m.div className="cinema-scroll-progress" aria-hidden="true" style={{ scaleX: enabled ? progress : scrollYProgress }} />
}
