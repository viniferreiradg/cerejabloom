import { promises as fs } from 'fs'
import path from 'path'
import { NextResponse } from 'next/server'

// Ferramenta interna: só funciona rodando local (npm run dev).
// Grava/lê seed-assets/jogo/<slug>/gravacao.json (Difícil) ou gravacao-<nível>.json (Médio, Fácil),
// que viram o mapa via montar-mapa.py.

const SLUG = /^[a-z0-9-]+$/

const NIVEIS = ['dificil', 'medio', 'facil']

function arquivo(slug: string, nivel: string) {
  const nome = nivel === 'dificil' ? 'gravacao.json' : `gravacao-${nivel}.json`
  return path.join(process.cwd(), 'seed-assets', 'jogo', slug, nome)
}

function bloqueado() {
  return process.env.NODE_ENV === 'production'
}

export async function GET(req: Request) {
  if (bloqueado()) return new NextResponse(null, { status: 404 })
  const busca = new URL(req.url).searchParams
  const slug = busca.get('slug') ?? ''
  const nivel = busca.get('nivel') ?? 'dificil'
  if (!SLUG.test(slug) || !NIVEIS.includes(nivel)) {
    return NextResponse.json({ erro: 'dados inválidos' }, { status: 400 })
  }
  try {
    return NextResponse.json(JSON.parse(await fs.readFile(arquivo(slug, nivel), 'utf-8')))
  } catch {
    return NextResponse.json(null)
  }
}

export async function POST(req: Request) {
  if (bloqueado()) return new NextResponse(null, { status: 404 })
  const corpo = await req.json()
  const slug = String(corpo?.slug ?? '')
  const nivel = String(corpo?.nivel ?? 'dificil')
  if (!SLUG.test(slug) || !NIVEIS.includes(nivel) || !Array.isArray(corpo?.toques)) {
    return NextResponse.json({ erro: 'dados inválidos' }, { status: 400 })
  }
  const destino = arquivo(slug, nivel)
  await fs.mkdir(path.dirname(destino), { recursive: true })
  await fs.writeFile(destino, JSON.stringify(corpo, null, 1), 'utf-8')
  return NextResponse.json({ ok: true, toques: corpo.toques.length })
}
