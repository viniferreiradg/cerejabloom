import { ImageResponse } from 'next/og'
import { lerCompartilhado } from '@/lib/jogo/compartilhado'

// Imagem da prévia do link compartilhado (WhatsApp, Instagram, etc.): a pontuação
// de quem mandou, com o logo do jogo. 1200×630, o tamanho padrão de prévia.

const PRETO = '#1c1b1a'
const CREME = '#f9f8ed'
const MOSTARDA = '#e0a23c'
const ROSA = '#de6c85'
const VERMELHO = '#e8112f'
const VINHO = '#8f0b21'

export async function GET(req: Request) {
  const url = new URL(req.url)
  const d = lerCompartilhado(url.searchParams)
  const logo = new URL('/jogo/titulo/logo.png', url.origin).toString()

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 64,
          background: PRETO,
          border: `12px solid ${VINHO}`,
          color: CREME,
          fontFamily: 'sans-serif',
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logo} width={480} height={267} alt="" style={{ imageRendering: 'pixelated' }} />
        {d ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
            <div style={{ fontSize: 32, color: ROSA, textTransform: 'uppercase' }}>
              {`${d.musica} · ${d.nivel}`}
            </div>
            {d.conceito && <div style={{ fontSize: 200, fontWeight: 800, color: VERMELHO, lineHeight: 1 }}>{d.conceito}</div>}
            <div style={{ fontSize: 72, fontWeight: 800 }}>{d.pontos.toLocaleString('pt-BR')}</div>
            {d.nome && <div style={{ fontSize: 40, color: MOSTARDA }}>{d.nome}</div>}
            <div style={{ fontSize: 28, marginTop: 16 }}>Eu desafio você a tocar!</div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', fontSize: 40 }}>
            <div>Eu desafio você a tocar!</div>
            <div style={{ color: MOSTARDA }}>cerejabloom.com.br/game</div>
          </div>
        )}
      </div>
    ),
    { width: 1200, height: 630 },
  )
}
