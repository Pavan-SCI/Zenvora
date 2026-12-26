import { ArrowRight, ArrowUpRight, Mail, MapPin } from 'lucide-react'
import { Link } from 'react-router-dom'
import { site } from '../config/site'
import { whatsappLink } from '../lib/booking'
import { WhatsAppIcon } from './WhatsAppIcon'

export function Footer() {
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-main">
          <div className="footer-brand">
            <Link to="/#home" className="brand">
              <img src={site.logo} alt="Zenvora Sri Lanka Tourism" width="67" height="67" />
              <span className="brand-type">zenvora<span>SRI LANKA, PERSONALLY.</span></span>
            </Link>
            <p>Little journeys. Lasting memories.<br />A warm welcome to the island we call home.</p>
            <span className="footer-location"><MapPin size={14} /> Rooted in Sri Lanka</span>
          </div>
          <div className="footer-links">
            <h3>A little exploring</h3>
            <Link to="/#experiences">Our experiences</Link>
            <Link to="/#why-zenvora">The Zenvora way</Link>
            <Link to="/#our-story">Our story</Link>
            <Link to="/#faqs">Your questions, answered</Link>
          </div>
          <div className="footer-contact">
            <h3>Say ayubowan.</h3>
            <a href={whatsappLink('Ayubowan Zenvora! I’d love to plan a Sri Lanka experience.')} target="_blank" rel="noopener noreferrer">
              <WhatsAppIcon size={16} />{site.whatsappNumber}<ArrowUpRight size={14} />
            </a>
            <a href={`mailto:${site.email}`}><Mail size={16} />{site.email}</a>
            <Link className="footer-plan" to="/#plan-your-trip">Let’s plan your day <ArrowRight size={16} /></Link>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} Zenvora. Made with a little island soul.</span>
          <span>Private tours <span className="footer-dot">·</span> Personal connections <span className="footer-dot">·</span> Sri Lankan warmth</span>
          <Link to="/#home">Back to the sunshine ↑</Link>
        </div>
      </div>
    </footer>
  )
}
