import { getClient } from '@/lib/data'
import { chavePlacar, TOPO, type Placar } from './placar'

// Lê o placar do banco (só no servidor).
export async function lerPlacar(): Promise<Placar> {
  try {
    const payload = await getClient()
    const { docs } = await payload.find({
      collection: 'recordes',
      sort: '-pontos',
      limit: 1000,
      depth: 0,
      pagination: false,
    })
    const placar: Placar = {}
    for (const d of docs) {
      const lista = (placar[chavePlacar(d.musica, d.nivel)] ??= [])
      if (lista.length < TOPO) lista.push({ nome: d.nome, pontos: d.pontos, conceito: d.conceito })
    }
    return placar
  } catch {
    return {} // banco fora do ar ou tabela ainda não criada: o jogo segue sem placar
  }
}
