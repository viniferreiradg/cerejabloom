import type { Metadata } from 'next'
import { Press_Start_2P } from 'next/font/google'
import AnaliseJogo from '@/components/analise/AnaliseJogo'
import Contador from '@/components/jogo/Contador'

// Até o lançamento, o /game mostra só a contagem; o jogo está em /game-teste.

const TITULO = 'Cereja Hero — o jogo de ritmo da Cereja Bloom'
const DESCRICAO = 'Cereja Hero, o jogo de ritmo 16 bits da Cereja Bloom, chega em 15 de dezembro de 2026.'
const IMAGEM = { url: '/jogo/og-2.png', width: 1200, height: 630, alt: TITULO }

export const metadata: Metadata = {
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

const pixel = Press_Start_2P({ subsets: ['latin'], weight: '400', variable: '--font-pixel', display: 'swap' })

export default function ContadorPage() {
  return (
    <div className={pixel.variable}>
      <h1 className="visually-hidden">{TITULO}</h1>
      <Contador />
      <AnaliseJogo />
    </div>
  )
}
