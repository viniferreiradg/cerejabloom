import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import GravadorMapa, { type NivelGravador } from '@/components/jogo/GravadorMapa'
import type { MusicaJogo } from '@/components/jogo/JogoRitmo'

// Ferramenta interna para marcar as notas tocando junto com a música.
// Não existe no site publicado. A música vem de ?m=<slug> (padrão: a primeira) e o nível
// de ?n=medio ou ?n=facil (padrão: Difícil).
export const metadata: Metadata = {
  title: 'Gravar mapa — Cereja Bloom',
  robots: { index: false, follow: false },
}

// músicas que dá para gravar (inclusive as que ainda estão bloqueadas no jogo)
const TITULOS: Record<string, string> = {
  'mar-de-marmara': 'Mar de Mármara',
  souvenir: 'Souvenir',
  desaforo: 'Desaforo',
}
const MUSICAS: MusicaJogo[] = Object.entries(TITULOS).map(([slug, titulo]) => ({
  slug,
  titulo,
  base: `/jogo/${slug}/base.m4a`,
  guitarra: `/jogo/${slug}/guitarra.m4a`,
  mapa: `/jogo/${slug}/mapa.json`,
}))

const NIVEIS: { id: NivelGravador; nome: string }[] = [
  { id: 'dificil', nome: 'Difícil' },
  { id: 'medio', nome: 'Médio' },
  { id: 'facil', nome: 'Fácil' },
]

type Props = { searchParams: Promise<{ m?: string; n?: string }> }

export default async function GravarPage({ searchParams }: Props) {
  if (process.env.NODE_ENV === 'production') notFound()
  const { m, n } = await searchParams
  const musica = MUSICAS.find((x) => x.slug === m) ?? MUSICAS[0]
  const nivel = NIVEIS.find((x) => x.id === n)?.id ?? 'dificil'
  return (
    <>
      <nav className="gravador__musicas" aria-label="Música">
        {MUSICAS.map((x) => (
          <Link
            key={x.slug}
            href={`/game/gravar?m=${x.slug}&n=${nivel}`}
            aria-current={x.slug === musica.slug || undefined}
          >
            {x.titulo}
          </Link>
        ))}
      </nav>
      <nav className="gravador__musicas" aria-label="Nível">
        {NIVEIS.map((x) => (
          <Link key={x.id} href={`/game/gravar?m=${musica.slug}&n=${x.id}`} aria-current={x.id === nivel || undefined}>
            {x.nome}
          </Link>
        ))}
      </nav>
      <GravadorMapa key={`${musica.slug}:${nivel}`} musica={musica} nivel={nivel} />
    </>
  )
}
