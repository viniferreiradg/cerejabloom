import { promises as fs } from 'fs'
import path from 'path'
import { ImageResponse } from 'next/og'
import { lerCompartilhado } from '@/lib/jogo/compartilhado'

// Imagem da prévia do link compartilhado (WhatsApp, Instagram, etc.): a pontuação
// de quem mandou, com o logo do jogo e a fonte pixel. 1200×630, o tamanho padrão de prévia.

const PRETO = '#1c1b1a'
const CREME = '#f9f8ed'
const MOSTARDA = '#e0a23c'
const ROSA = '#de6c85'
const VERMELHO = '#e8112f'
const VINHO = '#8f0b21'

// o logo vem do disco (buscar pela URL do próprio site falha atrás do proxy da hospedagem);
// marca Cereja Hero em resolução cheia (ampliada sem suavizar pela própria imagem)
let logo: Promise<string> | null = null
function lerLogo() {
  logo ??= fs
    .readFile(path.join(process.cwd(), 'public/jogo/titulo/logo-hero.png'))
    .then((b) => `data:image/png;base64,${b.toString('base64')}`)
  return logo
}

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
  const [imgLogo, dadosFonte] = await Promise.all([lerLogo(), lerFonte()])

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 56,
          background: PRETO,
          border: `12px solid ${VINHO}`,
          color: CREME,
          fontFamily: dadosFonte ? 'Pixel' : 'sans-serif',
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={imgLogo} width={512} height={293} alt="" />
        {d ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18 }}>
            <div style={{ fontSize: 20, color: ROSA }}>{px(`${d.musica} · ${d.nivel}`)}</div>
            {d.conceito && (
              <div style={{ fontSize: 150, color: VERMELHO, textShadow: `10px 10px 0 ${VINHO}`, lineHeight: 1 }}>
                {d.conceito}
              </div>
            )}
            <div style={{ fontSize: 48 }}>{d.pontos.toLocaleString('pt-BR')}</div>
            {d.nome && <div style={{ fontSize: 28, color: MOSTARDA }}>{d.nome}</div>}
            <div style={{ fontSize: 18, marginTop: 12 }}>{px('Eu desafio você a tocar!')}</div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, fontSize: 22 }}>
            <div style={{ color: MOSTARDA }}>O JOGO DE RITMO</div>
            <div>DA CEREJA BLOOM</div>
          </div>
        )}
      </div>
    ),
    {
      width: 1200,
      height: 630,
      fonts: dadosFonte ? [{ name: 'Pixel', data: dadosFonte, weight: 400, style: 'normal' }] : undefined,
    },
  )
}
