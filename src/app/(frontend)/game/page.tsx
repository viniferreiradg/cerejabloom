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
  'Jogue Cereja Hero, o jogo de ritmo 16 bits da Cereja Bloom: toque Mar de Mármara, Souvenir e Desaforo com a banda em pixel art, direto no navegador, e desafie os amigos.'
const IMAGEM = { url: '/jogo/og-2.png', width: 1200, height: 630, alt: 'Cereja Hero — o jogo de ritmo da Cereja Bloom' }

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
        // `v` muda o endereço quando o desenho muda (as prévias ficam guardadas por endereço)
        url: `/game/card?${new URLSearchParams([
          ...Object.entries(params).flatMap(([k, v]) => (typeof v === 'string' && k !== 'v' ? [[k, v]] : [])),
          ['v', '2'],
        ])}`,
        width: 1200,
        height: 630,
        alt: title,
      }
    : IMAGEM
  return {
    title: { absolute: title },
    description,
    keywords: ['Cereja Bloom', 'Cereja Hero', 'jogo de ritmo', 'jogo de música', 'Mar de Mármara', 'Souvenir', 'Desaforo', 'jogo 16 bits'],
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
  image: `${SITE}/jogo/og-2.png`,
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
      {/* o jogo é quase todo desenho: o texto da página para o Google e leitores de tela */}
      <div className="visually-hidden">
        <h1>{TITULO}</h1>
        <p>{DESCRICAO}</p>
      </div>
      <JogoRitmo faixas={FAIXAS} placarInicial={placar} abertura="contra" recrutamento />
    </div>
  )
}
