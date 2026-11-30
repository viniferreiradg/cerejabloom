import { promises as fs } from 'fs'
import path from 'path'
import { NextResponse } from 'next/server'

// Ferramenta interna: só funciona rodando local (npm run dev).
// Grava/lê seed-assets/jogo/<slug>/gravacao.json, que vira o mapa via montar-mapa.py.

const SLUG = /^[a-z0-9-]+$/

function arquivo(slug: string) {
  return path.join(process.cwd(), 'seed-assets', 'jogo', slug, 'gravacao.json')
}

function bloqueado() {
  return process.env.NODE_ENV === 'production'
}

export async function GET(req: Request) {
  if (bloqueado()) return new NextResponse(null, { status: 404 })
  const slug = new URL(req.url).searchParams.get('slug') ?? ''
  if (!SLUG.test(slug)) return NextResponse.json({ erro: 'slug inválido' }, { status: 400 })
  try {
    return NextResponse.json(JSON.parse(await fs.readFile(arquivo(slug), 'utf-8')))
  } catch {
    return NextResponse.json(null)
  }
}

export async function POST(req: Request) {
  if (bloqueado()) return new NextResponse(null, { status: 404 })
  const corpo = await req.json()
  const slug = String(corpo?.slug ?? '')
  if (!SLUG.test(slug) || !Array.isArray(corpo?.toques)) {
    return NextResponse.json({ erro: 'dados inválidos' }, { status: 400 })
  }
  const destino = arquivo(slug)
  await fs.mkdir(path.dirname(destino), { recursive: true })
  await fs.writeFile(destino, JSON.stringify(corpo, null, 1), 'utf-8')
  return NextResponse.json({ ok: true, toques: corpo.toques.length })
}
