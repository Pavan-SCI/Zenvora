import { ArrowUpRight, HeartHandshake, MapPinned, SlidersHorizontal, Sprout } from 'lucide-react'
import { Reveal } from './Reveal'
import { ScrollSection } from './ScrollSection'
import { TextReveal } from './TextReveal'

const benefits = [
  { icon: MapPinned, title: 'Local roots. Real connections.', text: 'Our home, your adventure. Discover the places and little details that make our island special.' },
  { icon: UsersIcon, title: 'A day that’s truly yours.', text: 'Your own company, your own rhythm. More time for the moments you came for.' },
  { icon: SlidersHorizontal, title: 'Thoughtfully flexible.', text: 'Tea over temples? A slower start? We’ll help shape a day that feels like you.' },
  { icon: HeartHandshake, title: 'A real person, from hello.', text: 'Talk directly with us. Clear inclusions, honest answers and a warm welcome along the way.' },
]
function UsersIcon({ size = 24 }: { size?: number }) { return <Sprout size={size} strokeWidth={1.4} /> }

export function WhyBookDirect() {
  return <ScrollSection id="why-zenvora" className="why-section" effect="unfold"><div className="container">
    <div className="why-heading"><div><Reveal><span className="eyebrow light-eyebrow"><span className="eyebrow-line" /> THE ZENVORA WAY</span></Reveal><TextReveal lines={['Less ordinary.', 'More you.']} accentLine={1} /></div><Reveal delay={0.15} direction="right"><p>The best journeys don’t feel like a checklist.<br />They feel like a friend showing you around.</p><a className="text-link light-link" href="#our-story">Get to know us <ArrowUpRight size={17} /></a></Reveal></div>
    <div className="benefits-grid">{benefits.map((item, index) => <Reveal key={item.title} className="benefit" effect="unfold" delay={index * 0.12}><span className="benefit-icon"><item.icon size={27} /></span><span className="benefit-number">0{index + 1}</span><h3>{item.title}</h3><p>{item.text}</p></Reveal>)}</div>
  </div><span className="why-decoration" aria-hidden="true">✳</span></ScrollSection>
}
