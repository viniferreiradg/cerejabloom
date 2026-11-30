import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import GravadorMapa from '@/components/jogo/GravadorMapa'

// Ferramenta interna para marcar as notas tocando junto com a música.
// Não existe no site publicado.
export const metadata: Metadata = {
  title: 'Gravar mapa — Cereja Bloom',
  robots: { index: false, follow: false },
}

export default function GravarPage() {
  if (process.env.NODE_ENV === 'production') notFound()
  return (
    <GravadorMapa
      musica={{
        slug: 'mar-de-marmara',
        titulo: 'Mar de Mármara',
        base: '/jogo/mar-de-marmara/base.m4a',
        guitarra: '/jogo/mar-de-marmara/guitarra.m4a',
        mapa: '/jogo/mar-de-marmara/mapa.json',
      }}
    />
  )
}
