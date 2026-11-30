import type { Metadata } from 'next'
import { Press_Start_2P } from 'next/font/google'
import JogoRitmo from '@/components/jogo/JogoRitmo'
import { FAIXAS } from '@/lib/jogo/faixas'
import { lerPlacar } from '@/lib/jogo/recordes'

// Protótipo: fora do Google até a gente decidir lançar.
export const metadata: Metadata = {
  title: 'Jogo — Cereja Bloom',
  description: 'Toque Mar de Mármara com a Cereja Bloom.',
  robots: { index: false, follow: false },
  alternates: { canonical: '/jogo' },
}

// fonte de videogame 8/16 bits, só na tela de entrada do jogo
const pixel = Press_Start_2P({ subsets: ['latin'], weight: '400', variable: '--font-pixel', display: 'swap' })

// o placar muda a cada partida salva: a página é montada a cada visita
export const dynamic = 'force-dynamic'

export default async function JogoPage() {
  const placar = await lerPlacar()
  return (
    <div className={pixel.variable}>
      <JogoRitmo faixas={FAIXAS} placarInicial={placar} />
    </div>
  )
}
