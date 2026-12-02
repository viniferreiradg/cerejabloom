import type { FaixaJogo } from '@/components/jogo/JogoRitmo'

// Músicas do jogo, na ordem do menu. Sem `musica` a faixa aparece bloqueada.
export const FAIXAS: FaixaJogo[] = [
  {
    titulo: 'Mar de Mármara',
    capa: '/jogo/mar-de-marmara/capa.png',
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
    capa: '/jogo/souvenir/capa.png',
    musica: {
      slug: 'souvenir',
      titulo: 'Souvenir',
      base: '/jogo/souvenir/base.m4a',
      guitarra: '/jogo/souvenir/guitarra.m4a',
      mapa: '/jogo/souvenir/mapa.json',
      clipe: '/jogo/souvenir/clipe.mp4',
      fim: 203.868, // 3:23.868
    },
  },
  {
    titulo: 'Desaforo',
    capa: '/jogo/desaforo/capa.png',
    // nos solos de teclado (0:13.262–0:37.529 e 3:28.205 até o fim) o áudio do jogador é o
    // teclado e a guitarra vai para a base: quem joga toca o teclado, e só ele para quando erra
    musica: {
      slug: 'desaforo',
      titulo: 'Desaforo',
      base: '/jogo/desaforo/base.m4a',
      guitarra: '/jogo/desaforo/guitarra.m4a',
      mapa: '/jogo/desaforo/mapa.json',
      clipe: '/jogo/desaforo/clipe.mp4',
      fim: 243.541, // 4:03.541
    },
  },
]
