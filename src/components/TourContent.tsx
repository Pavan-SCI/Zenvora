import { Check, Info, Route, X } from 'lucide-react'
import type { Tour, TourOption } from '../types'

export function TourContent({ tour, option }: { tour: Tour; option: TourOption }) {
  const inclusions = [...tour.inclusions, ...(option.extraInclusions ?? [])]
  const exclusions = option.exclusions ?? tour.exclusions
  return <div className="detail-information">
<section id="tour-overview" className="detail-section"><h2>A little about your day</h2><p>{tour.introduction}</p><h3>The moments to look forward to</h3><ul className="highlight-list">{tour.highlights.map(item => <li key={item}><span>✧</span>{item}</li>)}</ul></section>
          <section id="tour-itinerary" className="detail-section"><span className="eyebrow"><Route size={14} /> YOUR DAY, AT A GLANCE</span><h2>The journey unfolds</h2><ol className="itinerary">{tour.itinerary.map((stop, index) => <li key={stop.title}><span className="stop-number">{String(index + 1).padStart(2, '0')}</span><div><h3>{stop.title}{stop.optional && <span className="optional-badge">Optional</span>}</h3><p>{stop.description}</p></div></li>)}</ol><p className="itinerary-note"><Info size={14} /> A suggested flow. Final timing and stop order are agreed with you.</p></section>
          <section id="tour-inclusions" className="detail-section"><h2>The details, made clear</h2><div className="inclusions-grid"><div><h3>Included in your day</h3><ul>{inclusions.map(item => <li key={item}><Check size={16} />{item}</li>)}</ul></div><div><h3>Plan a little extra for</h3><ul className="exclusions">{exclusions.map(item => <li key={item}><X size={15} />{item}</li>)}</ul></div></div></section>
          <section id="tour-before" className="detail-section before-you-go"><span className="eyebrow"><Info size={15} /> KNOW BEFORE YOU GO</span><h2>A little preparation goes a long way.</h2><ul>{tour.beforeYouGo.map(item => <li key={item}>{item}</li>)}</ul><p><strong>Duration:</strong> {tour.durationNote}</p></section>
  </div>
}
