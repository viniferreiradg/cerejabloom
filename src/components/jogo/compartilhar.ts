// Card de pontuação para compartilhar (formato de story, 1080×1920) e o envio:
// no celular abre a janela de compartilhar do sistema (WhatsApp, Instagram...);
// no computador só copia o link. No celular o link também vai copiado, para colar no
// adesivo de Link do story do Instagram.

import { FAIXAS } from '@/lib/jogo/faixas'
import { carregarPng, semAcento } from './motor'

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
    sombra: '#1b1430', // o escuro do fundo de flores
    creme: cssVar(document.documentElement, '--color-cream') || '#f9f8ed',
    mostarda: cssVar(document.documentElement, '--color-mustard') || '#e0a23c',
    rosa: cssVar(document.documentElement, '--color-rose') || '#de6c85',
    azul: cssVar(document.documentElement, '--accent') || '#3a49a7',
  }
  await Promise.all([40, 64, 80, 240].map((t) => document.fonts.load(`${t}px ${fonte}`)))
  const capa = FAIXAS.find((f) => f.musica?.slug === d.slug)?.capa
  // fundo, marca e banda já vêm prontos na base (seed-assets/jogo/montar-cards.py)
  const [fundo, imgCapa] = await Promise.all([carregarPng('/jogo/card-story.png'), capa ? carregarPng(capa) : null])

  const c = document.createElement('canvas')
  c.width = L
  c.height = A
  const g = c.getContext('2d')!
  g.imageSmoothingEnabled = false
  g.drawImage(fundo, 0, 0, L, A)
  g.textBaseline = 'top'

  const texto = (t: string, x: number, y: number, tam: number, cor: string, meio = true) => {
    g.font = `${tam}px ${fonte}`
    g.textAlign = meio ? 'center' : 'left'
    g.fillStyle = cores.sombra
    g.fillText(t, x + tam / 8, y + tam / 8)
    g.fillStyle = cor
    g.fillText(t, x, y)
  }
  // cada letra da fonte pixel ocupa a largura do tamanho: usa o maior tamanho que couber
  const cabe = (t: string, largura: number, tamanhos: number[]) =>
    tamanhos.find((tam) => t.length * tam <= largura) ?? tamanhos[tamanhos.length - 1]

  // capa do single com o nome da música (quebrado em linhas) e o nível
  if (imgCapa) g.drawImage(imgCapa, 150, 989, 240, 240)
  const linhas: string[] = []
  for (const palavra of semAcento(d.musica).toUpperCase().split(' ')) {
    const junto = linhas.length ? `${linhas[linhas.length - 1]} ${palavra}` : palavra
    if (linhas.length && junto.length <= 8) linhas[linhas.length - 1] = junto
    else linhas.push(palavra)
  }
  // o bloco (linhas de 80 + o nível) fica no meio da altura da capa
  const topo = 989 + (240 - (linhas.length * 80 + 44)) / 2
  linhas.forEach((l, i) => texto(l, 430, topo + i * 80, cabe(l, 560, [64, 56, 48, 40]), cores.creme, false))
  texto(semAcento(d.nomeNivel).toUpperCase(), 430, topo + linhas.length * 80 + 4, 40, cores.rosa, false)

  // nota grande branca com contorno azul, como a marca
  g.font = `240px ${fonte}`
  g.textAlign = 'center'
  g.fillStyle = cores.azul
  for (const dx of [-15, 0, 15, 30]) for (const dy of [-15, 0, 15, 30]) g.fillText(d.conceito, 300 + dx, 1309 + dy)
  g.fillStyle = cores.creme
  g.fillText(d.conceito, 300, 1309)

  const pontos = d.pontos.toLocaleString('pt-BR')
  texto(pontos, 720, d.nome ? 1329 : 1389, cabe(pontos, 560, [80, 72, 64, 56]), cores.creme)
  if (d.nome) texto(d.nome, 720, 1449, cabe(d.nome, 560, [64, 56]), cores.mostarda)
  texto('EU DESAFIO VOCE A TOCAR', L / 2, 1609, 40, cores.creme)
  texto('CEREJABLOOM.COM.BR/GAME', L / 2, 1669, 40, cores.mostarda)

  return new Promise((ok, erro) => c.toBlob((b) => (b ? ok(b) : erro(new Error('sem imagem'))), 'image/png'))
}

// celular ou tablet (o dedo é o jeito principal de apontar)
export const noCelular = () => matchMedia('(pointer: coarse)').matches

// computador: copia uma frase com a nota e, embaixo, o link da pontuação
// (falha se o navegador não deixar copiar)
export function copiarLink(d: DadosCard) {
  const quem = d.nome ? `${d.nome} tirou` : 'Tirei'
  const pontos = d.pontos.toLocaleString('pt-BR')
  const frase = `${quem} nota ${d.conceito} (${pontos} pontos) na música ${d.musica} (${d.nomeNivel}) no Cereja Hero. Jogue você também!`
  return navigator.clipboard.writeText(`${frase}\n${linkDoCard(d)}`)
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
  // navegador sem compartilhar arquivo: baixa a imagem
  const a = document.createElement('a')
  a.href = URL.createObjectURL(card)
  a.download = 'cereja-hero.png'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  return 'baixado'
}
