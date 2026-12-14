import type { Metadata } from 'next'
import { Press_Start_2P } from 'next/font/google'
import AnaliseJogo from '@/components/analise/AnaliseJogo'
import Contador from '@/components/jogo/Contador'
import { agora, lancado } from '@/lib/jogo/lancamento'
import JogoPage, { generateMetadata as metadadosDoJogo } from '../game-teste/page'

// Até o lançamento (15/12, 10h de Brasília, ver lib/jogo/lancamento.ts) o /game mostra a contagem;
// a partir dela, o jogo, o mesmo do /game-teste. A hora é conferida a cada visita.

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

const TITULO = 'Cereja Hero — o jogo de ritmo da Cereja Bloom'
const DESCRICAO = 'Cereja Hero, o jogo de ritmo 16 bits da Cereja Bloom, chega em 15 de dezembro de 2026.'
const IMAGEM = { url: '/jogo/og-2.png', width: 1200, height: 630, alt: TITULO }

const metadadosDoContador: Metadata = {
  title: { absolute: TITULO },
  description: DESCRICAO,
  alternates: { canonical: '/game' },
  openGraph: {
    title: TITULO,
    description: DESCRICAO,
    url: '/game',
    siteName: 'Cereja Bloom',
    locale: 'pt_BR',
    type: 'website',
    images: [IMAGEM],
  },
  twitter: { card: 'summary_large_image', title: TITULO, description: DESCRICAO, images: [IMAGEM.url] },
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  if (!lancado()) return metadadosDoContador
  // o /game-teste fica fora do Google; o /game, depois do lançamento, entra
  return { ...(await metadadosDoJogo(props)), robots: { index: true, follow: true }, alternates: { canonical: '/game' } }
}

const pixel = Press_Start_2P({ subsets: ['latin'], weight: '400', variable: '--font-pixel', display: 'swap' })

// a página decide na hora da visita entre contador e jogo
export const dynamic = 'force-dynamic'

export default async function GamePage() {
  if (lancado()) return JogoPage()
  return (
    <div className={pixel.variable}>
      <h1 className="visually-hidden">{TITULO}</h1>
      <Contador agoraServidor={agora()} />
      <AnaliseJogo />
    </div>
  )
}
