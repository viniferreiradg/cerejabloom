import type { Metadata } from 'next'
import { Press_Start_2P } from 'next/font/google'
import JogoRitmo from '@/components/jogo/JogoRitmo'
import { lerCompartilhado } from '@/lib/jogo/compartilhado'
import { FAIXAS } from '@/lib/jogo/faixas'
import { lerPlacar } from '@/lib/jogo/recordes'

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> }

const SITE = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000'
const NOME = 'Cereja Hero'
const TITULO = 'Cereja Hero — o jogo de ritmo da Cereja Bloom'
const DESCRICAO =
  'Toque as músicas da Cereja Bloom no Cereja Hero, um jogo de ritmo 16 bits direto no navegador: acerte as flores no tempo, entre no placar de recordes e desafie os amigos.'
const IMAGEM = { url: '/jogo/og.png', width: 1200, height: 630, alt: 'Cereja Hero — o jogo de ritmo da Cereja Bloom' }

// Quando o link vem de um "Compartilhar" (com a pontuação na URL), a prévia mostra o
// card de quem mandou; o endereço canônico é sempre /game, para o Google ver uma página só.
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const params = await searchParams
  const d = lerCompartilhado(params)
  const title = d ? `${d.nome ?? 'Alguém'} fez ${d.pontos.toLocaleString('pt-BR')} em ${d.musica} — ${NOME}` : TITULO
  const description = d
    ? `Eu desafio você a tocar ${d.musica} no ${d.nivel}. Cereja Hero, o jogo de ritmo da Cereja Bloom.`
    : DESCRICAO
  const imagem = d
    ? {
        url: `/game/card?${new URLSearchParams(
          Object.entries(params).flatMap(([k, v]) => (typeof v === 'string' ? [[k, v]] : [])),
        )}`,
        width: 1200,
        height: 630,
        alt: title,
      }
    : IMAGEM
  return {
    title: { absolute: title },
    description,
    keywords: ['Cereja Bloom', 'Cereja Hero', 'Cereja Tour', 'jogo de ritmo', 'jogo de música', 'Mar de Mármara', 'jogo 16 bits'],
    // link com pontuação não entra no Google (é a mesma página com outra prévia)
    robots: d ? { index: false, follow: true } : { index: true, follow: true },
    alternates: { canonical: '/game' },
    openGraph: {
      title,
      description,
      url: '/game',
      siteName: 'Cereja Bloom',
      locale: 'pt_BR',
      type: 'website',
      images: [imagem],
    },
    twitter: { card: 'summary_large_image', title, description, images: [imagem.url] },
  }
}

// dados estruturados: o Google entende a página como um jogo da banda
const dadosEstruturados = {
  '@context': 'https://schema.org',
  '@type': 'VideoGame',
  name: NOME,
  alternateName: 'Cereja Hero — o jogo da Cereja Bloom',
  description: DESCRICAO,
  url: `${SITE}/game`,
  image: `${SITE}/jogo/og.png`,
  inLanguage: 'pt-BR',
  genre: ['Jogo de ritmo', 'Música'],
  gamePlatform: 'Navegador',
  applicationCategory: 'Game',
  operatingSystem: 'Qualquer (navegador)',
  datePublished: '2026',
  playMode: 'SinglePlayer',
  isAccessibleForFree: true,
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'BRL' },
  author: { '@type': 'MusicGroup', name: 'Cereja Bloom', url: SITE },
  publisher: { '@type': 'MusicGroup', name: 'Cereja Bloom', url: SITE },
  audio: FAIXAS.flatMap((f) =>
    f.musica ? [{ '@type': 'MusicRecording', name: f.titulo, byArtist: { '@type': 'MusicGroup', name: 'Cereja Bloom' } }] : [],
  ),
}

// fonte de videogame 8/16 bits, só na tela de entrada do jogo
const pixel = Press_Start_2P({ subsets: ['latin'], weight: '400', variable: '--font-pixel', display: 'swap' })

// o placar muda a cada partida salva: a página é montada a cada visita
export const dynamic = 'force-dynamic'

export default async function JogoPage() {
  const placar = await lerPlacar()
  return (
    <div className={pixel.variable}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(dadosEstruturados).replace(/</g, '\\u003c') }}
      />
      <JogoRitmo faixas={FAIXAS} placarInicial={placar} abertura="contra" recrutamento />
    </div>
  )
}
