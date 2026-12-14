'use server'

import { promises as fs } from 'fs'
import path from 'path'
import { headers } from 'next/headers'
import { getClient } from '@/lib/data'
import { FAIXAS } from '@/lib/jogo/faixas'
import { chavePlacar, type Recorde } from '@/lib/jogo/placar'
import { lerPlacar } from '@/lib/jogo/recordes'

const NIVEIS = ['facil', 'medio', 'dificil'] as const
const CONCEITOS = ['S', 'A', 'B', 'C', 'D']
const PONTOS_MAX = 5_000_000 // bem acima do possível numa música; barra número inventado

// teto real de cada música e dificuldade, pelo mapa: toda nota perfeita (100) no multiplicador
// máximo (4x), mais as notas longas seguradas até o fim (60 por segundo, também a 4x, com folga
// para quem acerta a nota um pouco antes)
const tetos = new Map<string, Promise<number>>()
function teto(musica: string, nivel: string) {
  const chave = `${musica}:${nivel}`
  let p = tetos.get(chave)
  if (!p) {
    const mapa = FAIXAS.find((f) => f.musica?.slug === musica)?.musica?.mapa
    p = mapa
      ? fs
          .readFile(path.join(process.cwd(), 'public', mapa), 'utf-8')
          .then((txt) => {
            const notas: [number, number, number][] = JSON.parse(txt).niveis[nivel].notas
            return notas.reduce((soma, [, , dur]) => soma + 400 + (dur > 0 ? (dur + 0.2) * 240 : 0), 0) * 1.02
          })
          .catch(() => PONTOS_MAX)
      : Promise.resolve(PONTOS_MAX)
    tetos.set(chave, p)
  }
  return p
}

// no máximo 6 recordes a cada 10 minutos por endereço (uma música leva uns 4 minutos);
// guardado na memória do servidor, que basta para barrar envio em massa
const JANELA = 10 * 60_000
const POR_JANELA = 6
const envios = new Map<string, number[]>()
function excedeu(ip: string) {
  const agora = Date.now()
  const lista = (envios.get(ip) ?? []).filter((t) => agora - t < JANELA)
  if (lista.length >= POR_JANELA) return true
  lista.push(agora)
  envios.set(ip, lista)
  if (envios.size > 5000) for (const [k, v] of envios) if (v.every((t) => agora - t >= JANELA)) envios.delete(k)
  return false
}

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
  if (pontos > (await teto(musica, nivel))) return { ok: false, erro: 'Dados inválidos' }
  const h = await headers()
  const ip = h.get('x-forwarded-for')?.split(',')[0].trim() || h.get('x-real-ip') || 'sem-ip'
  if (excedeu(ip)) return { ok: false, erro: 'Muitos recordes seguidos. Espere uns minutos.' }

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
