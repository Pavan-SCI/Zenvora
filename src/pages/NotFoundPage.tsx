import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router-dom'

export function NotFoundPage() {
  return <main id="main-content" className="not-found-page container">
    <span className="eyebrow">LET’S FIND YOUR NEXT ADVENTURE</span>
    <h1>Page not found</h1>
    <p>We couldn’t find that page. Explore our private tours to find your kind of Sri Lanka.</p>
    <Link to="/#experiences" className="button button-green"><ArrowLeft size={17} /> Explore our experiences</Link>
  </main>
}
