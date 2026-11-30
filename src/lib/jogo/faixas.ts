import type { FaixaJogo } from '@/components/jogo/JogoRitmo'

// Músicas do jogo, na ordem do menu. Sem `musica` a faixa aparece bloqueada.
export const FAIXAS: FaixaJogo[] = [
  {
    titulo: 'Mar de Mármara',
    musica: {
      slug: 'mar-de-marmara',
      titulo: 'Mar de Mármara',
      base: '/jogo/mar-de-marmara/base.m4a',
      guitarra: '/jogo/mar-de-marmara/guitarra.m4a',
      mapa: '/jogo/mar-de-marmara/mapa.json',
      clipe: 'wOmgMiDgzBk',
      fim: 235, // 3:55
    },
  },
  { titulo: 'Souvenir' },
  { titulo: 'Desaforo' },
]
