'use server'

import { getClient } from '@/lib/data'
import { FAIXAS } from '@/lib/jogo/faixas'
import { chavePlacar, type Recorde } from '@/lib/jogo/placar'
import { lerPlacar } from '@/lib/jogo/recordes'

const NIVEIS = ['facil', 'medio', 'dificil'] as const
const CONCEITOS = ['S', 'A', 'B', 'C', 'D']
const PONTOS_MAX = 5_000_000 // bem acima do possível numa música; barra número inventado

type Envio = { nome: string; pontos: number; musica: string; nivel: string; conceito: string; precisao: number }

export type RespostaRecorde =
  | { ok: true; lista: Recorde[]; posicao: number }
  | { ok: false; erro: string }

// nome no estilo fliperama: só letras, números e espaço, em maiúsculas
function limparNome(nome: string) {
  return nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 10)
}

export async function salvarRecorde(envio: Envio): Promise<RespostaRecorde> {
  const nome = limparNome(String(envio.nome ?? ''))
  const pontos = Math.round(Number(envio.pontos))
  const musica = String(envio.musica ?? '')
  const nivel = NIVEIS.find((n) => n === envio.nivel)
  if (!nome) return { ok: false, erro: 'Escreva um nome' }
  if (!nivel || !FAIXAS.some((f) => f.musica?.slug === musica)) return { ok: false, erro: 'Dados inválidos' }
  if (!Number.isFinite(pontos) || pontos <= 0 || pontos > PONTOS_MAX) return { ok: false, erro: 'Dados inválidos' }

  try {
    const payload = await getClient()
    await payload.create({
      collection: 'recordes',
      overrideAccess: true,
      data: {
        nome,
        pontos,
        musica,
        nivel,
        conceito: CONCEITOS.includes(envio.conceito) ? envio.conceito : null,
        precisao: Math.max(0, Math.min(100, Math.round(Number(envio.precisao) || 0))),
      },
    })
    const { totalDocs } = await payload.count({
      collection: 'recordes',
      where: { musica: { equals: musica }, nivel: { equals: nivel }, pontos: { greater_than: pontos } },
    })
    const placar = await lerPlacar()
    return { ok: true, lista: placar[chavePlacar(musica, nivel)] ?? [], posicao: totalDocs + 1 }
  } catch {
    return { ok: false, erro: 'Não deu para salvar agora' }
  }
}
