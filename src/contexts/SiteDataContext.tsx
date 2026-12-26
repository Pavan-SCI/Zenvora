import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { site } from '../config/site'
import { defaultHeroSlides, defaultTours } from '../lib/defaults'
import { fetchActiveHeroSlides, fetchActiveTours, fetchSiteMediaSettings } from '../lib/firestoreService'
import { readLocalStoryImage } from '../lib/mediaService'
import { PUBLIC_CACHE_KEYS, publicCache } from '../lib/publicCache'
import type { HeroSlide, Tour } from '../types'

interface StoryMedia {
  url: string
  alt: string
}

const DEFAULT_STORY_MEDIA: StoryMedia = {
  url: site.images.story,
  alt: 'Coconut palms along the warm Sri Lankan coastline',
}

interface SiteDataState {
  heroSlides: HeroSlide[]
  tours: Tour[]
  storyMedia: StoryMedia
  loading: boolean
  usingDefaults: boolean
  refreshPublicContent: (force?: boolean) => Promise<void>
}

const SiteDataContext = createContext<SiteDataState>({
  heroSlides: defaultHeroSlides,
  tours: defaultTours,
  storyMedia: DEFAULT_STORY_MEDIA,
  loading: false,
  usingDefaults: true,
  refreshPublicContent: async () => {},
})

export function SiteDataProvider({ children }: { children: ReactNode }) {
  const [heroSlides, setHeroSlides] = useState<HeroSlide[]>(() => {
    const cached = publicCache.getStale<HeroSlide[]>(PUBLIC_CACHE_KEYS.heroSlides)
    return cached && cached.length > 0 ? cached : defaultHeroSlides
  })
  const [tours, setTours] = useState<Tour[]>(() => {
    const cached = publicCache.getStale<Tour[]>(PUBLIC_CACHE_KEYS.tours)
    return cached && cached.length > 0 ? cached : defaultTours
  })
  const [storyMedia, setStoryMedia] = useState<StoryMedia>(() => {
    const cached = publicCache.getStale<StoryMedia>(PUBLIC_CACHE_KEYS.siteMedia)
    if (cached?.url) return cached
    const local = readLocalStoryImage()
    return local ? { url: local.url, alt: local.alt || DEFAULT_STORY_MEDIA.alt } : DEFAULT_STORY_MEDIA
  })
  const [loading, setLoading] = useState(true)
  const [usingDefaults, setUsingDefaults] = useState(true)

  const refreshPublicContent = useCallback(async (force = false) => {
    setLoading(true)
    try {
      if (force) {
        publicCache.invalidate(PUBLIC_CACHE_KEYS.heroSlides)
        publicCache.invalidate(PUBLIC_CACHE_KEYS.tours)
        publicCache.invalidate(PUBLIC_CACHE_KEYS.siteMedia)
      }
      const [slidesResult, toursResult, mediaSettings] = await Promise.all([
        publicCache
          .getOrLoad(PUBLIC_CACHE_KEYS.heroSlides, fetchActiveHeroSlides, {
            force,
            shouldCache: items => Array.isArray(items) && items.length > 0,
          })
          .catch(() => publicCache.getStale<HeroSlide[]>(PUBLIC_CACHE_KEYS.heroSlides)),
        publicCache
          .getOrLoad(PUBLIC_CACHE_KEYS.tours, fetchActiveTours, {
            force,
            shouldCache: items => Array.isArray(items) && items.length > 0,
          })
          .catch(() => publicCache.getStale<Tour[]>(PUBLIC_CACHE_KEYS.tours)),
        publicCache
          .getOrLoad(PUBLIC_CACHE_KEYS.siteMedia, fetchSiteMediaSettings, {
            force,
            shouldCache: item => Boolean(item?.storyImageUrl),
          })
          .catch(() => publicCache.getStale<{ storyImageUrl: string; storyImageAlt?: string }>(PUBLIC_CACHE_KEYS.siteMedia)),
      ])
      if (slidesResult && slidesResult.length > 0) {
        setHeroSlides(slidesResult)
      } else {
        setHeroSlides(defaultHeroSlides)
      }
      if (toursResult && toursResult.length > 0) {
        setTours(toursResult)
      } else {
        setTours(defaultTours)
      }
      if (mediaSettings?.storyImageUrl) {
        setStoryMedia({
          url: mediaSettings.storyImageUrl,
          alt: mediaSettings.storyImageAlt || DEFAULT_STORY_MEDIA.alt,
        })
      } else {
        const local = readLocalStoryImage()
        setStoryMedia(local ? { url: local.url, alt: local.alt || DEFAULT_STORY_MEDIA.alt } : DEFAULT_STORY_MEDIA)
      }
      setUsingDefaults(!(slidesResult?.length || toursResult?.length))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refreshPublicContent(false)
  }, [refreshPublicContent])

  const value = useMemo(
    () => ({ heroSlides, tours, storyMedia, loading, usingDefaults, refreshPublicContent }),
    [heroSlides, tours, storyMedia, loading, usingDefaults, refreshPublicContent]
  )

  return (
    <SiteDataContext.Provider value={value}>
      {children}
    </SiteDataContext.Provider>
  )
}

export function useSiteData() {
  return useContext(SiteDataContext)
}
