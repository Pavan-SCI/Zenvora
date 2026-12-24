import { useEffect, useLayoutEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { pageMetadata } from '../lib/pageMetadata'

export function PageEffects() {
  const { pathname, hash } = useLocation()

  useLayoutEffect(() => {
    if (!hash) {
      window.scrollTo({ top: 0, behavior: 'instant' })
      return
    }
    const frame = requestAnimationFrame(() => {
      let id: string
      try { id = decodeURIComponent(hash.slice(1)) } catch { return }
      document.getElementById(id)?.scrollIntoView({ behavior: 'instant' })
    })
    return () => cancelAnimationFrame(frame)
  }, [pathname, hash])

  useEffect(() => {
    const metadata = pageMetadata(pathname)
    document.title = metadata.title
    const setMeta = (attribute: 'name' | 'property', key: string, value: string) => {
      let element = document.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`)
      if (!element) {
        element = document.createElement('meta')
        element.setAttribute(attribute, key)
        document.head.appendChild(element)
      }
      element.content = value
    }
    setMeta('name', 'description', metadata.description)
    setMeta('name', 'robots', metadata.found ? 'index, follow' : 'noindex, follow')
    setMeta('property', 'og:title', metadata.title)
    setMeta('property', 'og:description', metadata.description)
    setMeta('property', 'og:image', new URL(metadata.image, window.location.origin).href)
    setMeta('property', 'og:image:alt', metadata.imageAlt)
    setMeta('property', 'og:url', new URL(metadata.path, window.location.origin).href)
    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
    if (!canonical) {
      canonical = document.createElement('link')
      canonical.rel = 'canonical'
      document.head.appendChild(canonical)
    }
    canonical.href = new URL(metadata.path, window.location.origin).href
  }, [pathname])

  return null
}
