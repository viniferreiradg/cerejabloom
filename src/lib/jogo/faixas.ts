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
      clipe: '/jogo/mar-de-marmara/clipe.mp4',
      fim: 235, // 3:55
    },
  },
  {
    titulo: 'Souvenir',
    musica: {
      slug: 'souvenir',
      titulo: 'Souvenir',
      base: '/jogo/souvenir/base.m4a',
      guitarra: '/jogo/souvenir/guitarra.m4a',
      mapa: '/jogo/souvenir/mapa.json',
      clipe: '/jogo/souvenir/clipe.mp4',
      fim: 200.44, // 3:20.440
    },
  },
  // Desaforo: o clipe já está em /jogo/desaforo/clipe.mp4, falta a música
  { titulo: 'Desaforo' },
]
