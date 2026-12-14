import { execFile } from 'child_process'
import { promises as fs } from 'fs'
import path from 'path'
import { NextResponse } from 'next/server'

// Ferramenta interna: só funciona rodando local (npm run dev).
// Grava/lê seed-assets/jogo/<slug>/gravacao.json (Difícil) ou gravacao-<nível>.json (Médio, Fácil),
// e em seguida monta o mapa do jogo com o montar-mapa.py.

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
  const mapa = await montarMapa(slug)
  return NextResponse.json({ ok: true, toques: corpo.toques.length, mapa })
}

// Depois de salvar, remonta public/jogo/<slug>/mapa.json com os três níveis (o jogo lê só o mapa).
// A gravação já ficou salva mesmo se isto falhar; o editor mostra o erro.
function montarMapa(slug: string): Promise<{ ok: boolean; erro?: string }> {
  const publico = `../../public/jogo/${slug}`
  return new Promise((resolve) => {
    execFile(
      'python',
      ['montar-mapa.py', slug, `${publico}/guitarra.m4a`, `${publico}/mapa.json`],
      {
        cwd: path.join(process.cwd(), 'seed-assets', 'jogo'),
        env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1', PYTHONIOENCODING: 'utf-8' },
        timeout: 5 * 60 * 1000,
        windowsHide: true,
      },
      (erro, _saida, saidaErro) => {
        if (!erro) return resolve({ ok: true })
        const ultima = String(saidaErro || erro.message).trim().split('\n').pop()
        resolve({ ok: false, erro: ultima })
      },
    )
  })
}
