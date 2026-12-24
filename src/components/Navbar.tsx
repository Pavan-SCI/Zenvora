import { useEffect, useState } from 'react'
import { AnimatePresence, m } from 'motion/react'
import { Link } from 'react-router-dom'
import { ArrowUpRight, Menu, X } from 'lucide-react'
import { site } from '../config/site'
import { whatsappLink } from '../lib/booking'
import { WhatsAppIcon } from './WhatsAppIcon'

const links = [{ name: 'Our experiences', href: '/#experiences' }, { name: 'Why Zenvora', href: '/#why-zenvora' }, { name: 'Our story', href: '/#our-story' }, { name: 'FAQs', href: '/#faqs' }]

export function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])
  useEffect(() => {
    if (!menuOpen) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenuOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menuOpen])

  return <header className={`site-header ${scrolled ? 'is-scrolled' : ''}`}>
    <nav className="navbar container" aria-label="Main navigation">
      <Link className="brand" to="/#home" aria-label="Zenvora home" onClick={() => setMenuOpen(false)}>
        <img src={site.logo} alt="" width="56" height="56" />
        <span className="brand-type">zenvora<span>SRI LANKA, PERSONALLY.</span></span>
      </Link>
      <div className="desktop-nav">{links.map(link => <Link key={link.href} to={link.href}>{link.name}</Link>)}</div>
      <a className="button button-green nav-whatsapp" href={whatsappLink('Hello Zenvora! I’d love to plan a private Sri Lanka experience.')} target="_blank" rel="noopener noreferrer"><WhatsAppIcon size={18} /><span className="nav-label">Let’s talk travel</span><span className="nav-label-mobile">Let’s talk</span><ArrowUpRight size={16} /></a>
      <button className="menu-toggle icon-button" aria-label={menuOpen ? 'Close menu' : 'Open menu'} aria-expanded={menuOpen} aria-controls="mobile-navigation" onClick={() => setMenuOpen(!menuOpen)}>{menuOpen ? <X /> : <Menu />}</button>
    </nav>
    <AnimatePresence>{menuOpen && <m.div id="mobile-navigation" className="mobile-nav" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25 }}>
      {links.map(link => <Link key={link.href} to={link.href} onClick={() => setMenuOpen(false)}>{link.name}<ArrowUpRight size={18} /></Link>)}
      <Link to="/#plan-your-trip" onClick={() => setMenuOpen(false)}>Plan your trip<ArrowUpRight size={18} /></Link>
    </m.div>}</AnimatePresence>
  </header>
}
