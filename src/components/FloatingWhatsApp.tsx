import { site } from '../config/site'
import { whatsappLink } from '../lib/booking'
import { WhatsAppIcon } from './WhatsAppIcon'

export function FloatingWhatsApp() {
  return (
    <a
      className="floating-whatsapp"
      href={whatsappLink('Hello Zenvora! Could you help me plan my private Sri Lanka tour?')}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Chat with Zenvora on WhatsApp at ${site.whatsappNumber}`}
    >
      <span className="floating-label">Chat on WhatsApp</span>
      <WhatsAppIcon size={28} />
    </a>
  )
}
