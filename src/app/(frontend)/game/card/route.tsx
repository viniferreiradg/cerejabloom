import { promises as fs } from 'fs'
import path from 'path'
import { ImageResponse } from 'next/og'
import { lerCompartilhado } from '@/lib/jogo/compartilhado'

// Imagem da prévia do link compartilhado (WhatsApp, Instagram, etc.): a pontuação
// de quem mandou sobre a base com fundo, marca e banda. 1200×630, o tamanho padrão de prévia.

const CREME = '#f9f8ed'
const MOSTARDA = '#e0a23c'
const ROSA = '#de6c85'
const AZUL = '#3a49a7'
const ESCURO = '#1b1430' // o escuro do fundo de flores

// as imagens vêm do disco (buscar pela URL do próprio site falha atrás do proxy da
// hospedagem); são feitas por seed-assets/jogo/montar-cards.py
const imagens = new Map<string, Promise<Buffer>>()
function lerImagem(nome: string) {
  let p = imagens.get(nome)
  if (!p) {
    p = fs.readFile(path.join(process.cwd(), 'public/jogo', nome))
    imagens.set(nome, p)
  }
  return p
}

// nota branca com contorno azul, como a marca: cópias azuis em volta (o gerador da imagem só
// aceita uma sombra por texto)
const CONTORNO = [-6, 0, 6, 13].flatMap((x) => [-6, 0, 6, 13].map((y) => [x, y]))
const sombra = (tam: number) => `${tam / 8}px ${tam / 8}px 0 ${ESCURO}`

// fonte pixel (Press Start 2P, do Google Fonts), baixada uma vez e guardada
let fonte: Promise<ArrayBuffer | null> | null = null
function lerFonte() {
  fonte ??= fetch('https://fonts.googleapis.com/css2?family=Press+Start+2P')
    .then((r) => r.text())
    .then((css) => css.match(/src: url\((.+?)\)/)?.[1])
    .then((url) => (url ? fetch(url).then((r) => r.arrayBuffer()) : null))
    .catch(() => {
      fonte = null // tenta de novo na próxima
      return null
    })
  return fonte
}

// a fonte pixel não tem letras acentuadas (como nos jogos da época)
const px = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()

export async function GET(req: Request) {
  const d = lerCompartilhado(new URL(req.url).searchParams)
  // sem pontuação válida, a prévia do jogo
  if (!d) {
    return new Response(new Uint8Array(await lerImagem('og-2.png')), { headers: { 'Content-Type': 'image/png' } })
  }
  const [base, dadosFonte] = await Promise.all([lerImagem('card-previa.png'), lerFonte()])

  return new ImageResponse(
    (
      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          paddingTop: 386,
          color: CREME,
          fontFamily: dadosFonte ? 'Pixel' : 'sans-serif',
          lineHeight: 1,
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`data:image/png;base64,${base.toString('base64')}`}
          width={1200}
          height={630}
          alt=""
          style={{ position: 'absolute', top: 0, left: 0 }}
        />
        <div style={{ fontSize: 24, color: ROSA, textShadow: sombra(24) }}>{px(`${d.musica} - ${d.nivel}`)}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 48, height: 112, marginTop: 32 }}>
          {d.conceito && (
            <div style={{ position: 'relative', display: 'flex', fontSize: 104 }}>
              {CONTORNO.map(([x, y]) => (
                <div key={`${x}:${y}`} style={{ position: 'absolute', left: x, top: y, color: AZUL }}>
                  {d.conceito}
                </div>
              ))}
              <div style={{ position: 'relative' }}>{d.conceito}</div>
            </div>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ fontSize: 64, textShadow: sombra(64) }}>{d.pontos.toLocaleString('pt-BR')}</div>
            {d.nome && <div style={{ fontSize: 32, color: MOSTARDA, textShadow: sombra(32) }}>{d.nome}</div>}
          </div>
        </div>
        <div style={{ fontSize: 24, marginTop: 34, textShadow: sombra(24) }}>{px('Eu desafio você a tocar!')}</div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      fonts: dadosFonte ? [{ name: 'Pixel', data: dadosFonte, weight: 400, style: 'normal' }] : undefined,
    },
  )
}
