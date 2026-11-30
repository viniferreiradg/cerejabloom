import type { Metadata } from 'next'
import { Press_Start_2P } from 'next/font/google'
import JogoRitmo from '@/components/jogo/JogoRitmo'
import { lerCompartilhado } from '@/lib/jogo/compartilhado'
import { FAIXAS } from '@/lib/jogo/faixas'
import { lerPlacar } from '@/lib/jogo/recordes'

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

// Protótipo: fora do Google até a gente decidir lançar. Quando o link vem de um
// "Compartilhar" (com a pontuação na URL), a prévia mostra o card de quem mandou.
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const params = await searchParams
  const d = lerCompartilhado(params)
  const title = d
    ? `${d.nome ?? 'Alguém'} fez ${d.pontos.toLocaleString('pt-BR')} em ${d.musica} — Cereja Tour`
    : 'Cereja Tour — o jogo da Cereja Bloom'
  const description = 'Eu desafio você a tocar: um jogo de ritmo com as músicas da Cereja Bloom.'
  const card = `/game/card?${new URLSearchParams(
    Object.entries(params).flatMap(([k, v]) => (typeof v === 'string' ? [[k, v]] : [])),
  )}`
  return {
    title,
    description,
    robots: { index: false, follow: false },
    alternates: { canonical: '/game' },
    openGraph: { title, description, type: 'website', images: [{ url: card, width: 1200, height: 630 }] },
    twitter: { card: 'summary_large_image', title, description, images: [card] },
  }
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
