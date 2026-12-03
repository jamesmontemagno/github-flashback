import { createRoot } from 'react-dom/client'
import CardsGallery from '../src/cards/CardsGallery.tsx'
import { sampleStats } from '../src/stats/sample.ts'

createRoot(document.getElementById('root') as HTMLElement).render(<CardsGallery stats={sampleStats('heavy')} />)
