import type { Metadata } from 'next'
import { Press_Start_2P } from 'next/font/google'
import JogoRitmo from '@/components/jogo/JogoRitmo'
import { FAIXAS } from '@/lib/jogo/faixas'
import { lerPlacar } from '@/lib/jogo/recordes'

// Versão de teste do jogo com o "recrutamento": os integrantes vão chamando quem zera as
// músicas para ser o guitarrista da banda, até o final com o convite. Fora do Google.
export const metadata: Metadata = {
  title: 'Cereja Hero (teste do recrutamento)',
  robots: { index: false, follow: false },
  alternates: { canonical: '/game' },
}

const pixel = Press_Start_2P({ subsets: ['latin'], weight: '400', variable: '--font-pixel', display: 'swap' })

export const dynamic = 'force-dynamic'

export default async function JogoRecrutamento() {
  const placar = await lerPlacar()
  return (
    <div className={pixel.variable}>
      <JogoRitmo faixas={FAIXAS} placarInicial={placar} abertura="contra" recrutamento />
    </div>
  )
}
