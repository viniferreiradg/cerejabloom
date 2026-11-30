// Tipos do placar do jogo, usados no navegador e no servidor.

export type Recorde = { nome: string; pontos: number; conceito?: string | null }

// placar por "<musica>:<nivel>", já em ordem, só os melhores
export type Placar = Record<string, Recorde[]>

export const TOPO = 10

export function chavePlacar(musica: string, nivel: string) {
  return `${musica}:${nivel}`
}
