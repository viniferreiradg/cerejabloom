// Card de pontuação para compartilhar (formato de story, 1080×1920) e o envio:
// no celular abre a janela de compartilhar do sistema (WhatsApp, Instagram...);
// no computador baixa a imagem. O link sempre vai copiado, para colar no adesivo de
// Link do story do Instagram.

import { semAcento } from './motor'

export type DadosCard = {
  musica: string // título
  slug: string
  nivel: string // id: facil | medio | dificil
  nomeNivel: string
  conceito: string
  pontos: number
  nome?: string
}

const L = 1080
const A = 1920

function cssVar(el: Element, nome: string) {
  return getComputedStyle(el).getPropertyValue(nome).trim()
}

function carregarImagem(src: string) {
  return new Promise<HTMLImageElement>((ok, erro) => {
    const img = new Image()
    img.onload = () => ok(img)
    img.onerror = erro
    img.src = src
  })
}

// endereço que abre o jogo; com a pontuação, a prévia do link mostra o card
export function linkDoCard(d: DadosCard) {
  const u = new URL('/game', location.origin)
  u.searchParams.set('p', String(d.pontos))
  u.searchParams.set('d', d.nivel)
  u.searchParams.set('m', d.slug)
  u.searchParams.set('c', d.conceito)
  if (d.nome) u.searchParams.set('n', d.nome)
  return u.toString()
}

export async function gerarCard(d: DadosCard, base: Element): Promise<Blob> {
  const fonte = cssVar(base, '--font-pixel') || 'monospace'
  const cores = {
    fundo: cssVar(document.documentElement, '--color-black') || '#1c1b1a',
    creme: cssVar(document.documentElement, '--color-cream') || '#f9f8ed',
    mostarda: cssVar(document.documentElement, '--color-mustard') || '#e0a23c',
    rosa: cssVar(document.documentElement, '--color-rose') || '#de6c85',
    vermelho: cssVar(document.documentElement, '--color-red-bright') || '#e8112f',
    vinho: cssVar(document.documentElement, '--color-red-dark') || '#8f0b21',
  }
  await Promise.all([48, 64, 96, 320].map((t) => document.fonts.load(`${t}px ${fonte}`)))
  const logo = await carregarImagem('/jogo/titulo/logo-hero.png')

  const c = document.createElement('canvas')
  c.width = L
  c.height = A
  const g = c.getContext('2d')!
  g.imageSmoothingEnabled = false
  g.fillStyle = cores.fundo
  g.fillRect(0, 0, L, A)

  // moldura de pixel
  g.fillStyle = cores.vinho
  for (const [x, y, w, h] of [
    [48, 48, L - 96, 12],
    [48, A - 60, L - 96, 12],
    [48, 48, 12, A - 96],
    [L - 60, 48, 12, A - 96],
  ]) {
    g.fillRect(x, y, w, h)
  }

  // marca Cereja Hero com 960 px de largura (proporção 1296 × 743)
  g.drawImage(logo, (L - 960) / 2, 162, 960, 550)

  const texto = (t: string, y: number, tam: number, cor: string) => {
    g.font = `${tam}px ${fonte}`
    g.textAlign = 'center'
    g.textBaseline = 'top'
    g.fillStyle = cores.fundo
    g.fillText(t, L / 2 + tam / 8, y + tam / 8)
    g.fillStyle = cor
    g.fillText(t, L / 2, y)
  }

  // cada letra da fonte pixel ocupa a largura do tamanho: diminui até caber na moldura
  const titulo = semAcento(`${d.musica} · ${d.nomeNivel}`).toUpperCase()
  texto(titulo, 800, [48, 40, 32, 24].find((t) => titulo.length * t <= 900) ?? 24, cores.rosa)
  // nota grande com sombra vinho
  g.font = `320px ${fonte}`
  g.textAlign = 'center'
  g.textBaseline = 'top'
  g.fillStyle = cores.vinho
  g.fillText(d.conceito, L / 2 + 24, 940 + 24)
  g.fillStyle = cores.vermelho
  g.fillText(d.conceito, L / 2, 940)

  texto(d.pontos.toLocaleString('pt-BR'), 1330, 96, cores.creme)
  if (d.nome) texto(d.nome, 1470, 64, cores.mostarda)
  texto('EU DESAFIO VOCE A TOCAR', 1640, 40, cores.creme)
  texto('CEREJABLOOM.COM.BR/GAME', 1710, 40, cores.mostarda)

  return new Promise((ok, erro) => c.toBlob((b) => (b ? ok(b) : erro(new Error('sem imagem'))), 'image/png'))
}

export type ResultadoEnvio = 'compartilhado' | 'baixado' | 'cancelado'

// `card`: imagem já gerada (o iPhone só abre a janela de compartilhar se ela for
// chamada logo depois do toque, então a imagem fica pronta antes)
export async function compartilhar(d: DadosCard, card: Blob): Promise<ResultadoEnvio> {
  const link = linkDoCard(d)
  navigator.clipboard?.writeText(link).catch(() => {})
  const arquivo = new File([card], 'cereja-hero.png', { type: 'image/png' })
  const texto = `Fiz ${d.pontos.toLocaleString('pt-BR')} pontos em ${d.musica} (${d.nomeNivel}) no Cereja Hero! Eu desafio você a tocar: ${link}`

  if (navigator.canShare?.({ files: [arquivo] })) {
    try {
      await navigator.share({ files: [arquivo], text: texto })
      return 'compartilhado'
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelado'
    }
  }
  // computador (ou navegador sem compartilhar arquivo): baixa a imagem
  const a = document.createElement('a')
  a.href = URL.createObjectURL(card)
  a.download = 'cereja-hero.png'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  return 'baixado'
}
