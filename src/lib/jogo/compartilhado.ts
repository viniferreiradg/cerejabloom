import { FAIXAS } from './faixas'

// Pontuação que veio no link compartilhado (/game?p=...&d=...&m=...&c=...&n=...),
// conferida antes de virar texto da prévia do link.

const NIVEIS: Record<string, string> = { facil: 'Fácil', medio: 'Médio', dificil: 'Difícil' }

export type Compartilhado = {
  pontos: number
  nivel: string
  musica: string
  conceito: string
  nome?: string
}

type Params = Record<string, string | string[] | undefined> | URLSearchParams

export function lerCompartilhado(params: Params): Compartilhado | null {
  const pegar = (k: string) => {
    const v = params instanceof URLSearchParams ? params.get(k) : params[k]
    return (Array.isArray(v) ? v[0] : v) ?? ''
  }
  const pontos = Number(pegar('p'))
  const nivel = NIVEIS[pegar('d')]
  const musica = FAIXAS.find((f) => f.musica?.slug === pegar('m'))?.musica?.titulo
  if (!Number.isInteger(pontos) || pontos <= 0 || pontos > 5_000_000 || !nivel || !musica) return null
  const conceito = ['S', 'A', 'B', 'C', 'D'].includes(pegar('c')) ? pegar('c') : ''
  const nome = pegar('n')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, '')
    .trim()
    .slice(0, 10)
  return { pontos, nivel, musica, conceito, nome: nome || undefined }
}
