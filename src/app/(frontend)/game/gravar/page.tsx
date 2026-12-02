import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import GravadorMapa from '@/components/jogo/GravadorMapa'
import type { MusicaJogo } from '@/components/jogo/JogoRitmo'

// Ferramenta interna para marcar as notas tocando junto com a música.
// Não existe no site publicado. A música vem de ?m=<slug> (padrão: a primeira).
export const metadata: Metadata = {
  title: 'Gravar mapa — Cereja Bloom',
  robots: { index: false, follow: false },
}

// músicas que dá para gravar (inclusive as que ainda estão bloqueadas no jogo)
const MUSICAS: MusicaJogo[] = ['mar-de-marmara', 'souvenir'].map((slug) => ({
  slug,
  titulo: slug === 'souvenir' ? 'Souvenir' : 'Mar de Mármara',
  base: `/jogo/${slug}/base.m4a`,
  guitarra: `/jogo/${slug}/guitarra.m4a`,
  mapa: `/jogo/${slug}/mapa.json`,
}))

type Props = { searchParams: Promise<{ m?: string }> }

export default async function GravarPage({ searchParams }: Props) {
  if (process.env.NODE_ENV === 'production') notFound()
  const { m } = await searchParams
  const musica = MUSICAS.find((x) => x.slug === m) ?? MUSICAS[0]
  return (
    <>
      <nav className="gravador__musicas" aria-label="Música">
        {MUSICAS.map((x) => (
          <Link key={x.slug} href={`/game/gravar?m=${x.slug}`} aria-current={x.slug === musica.slug || undefined}>
            {x.titulo}
          </Link>
        ))}
      </nav>
      <GravadorMapa key={musica.slug} musica={musica} />
    </>
  )
}
