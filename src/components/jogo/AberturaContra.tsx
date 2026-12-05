'use client'

// Abertura em homenagem à de Contra: Hard Corps (Mega Drive, 1994): os quatro integrantes
// cruzam a tela um de cada vez com rastro azul, a tela estoura em branco e a marca entra
// distorcida em faixas (o "line scroll" do Mega Drive) sobre um fundo que corre.
// Tudo desenhado numa tela de 224 linhas, ampliada sem suavizar e sempre por um número inteiro
// de pixels físicos, para todo pixel do desenho sair do mesmo tamanho. Com a tela em pé
// (celular) usa os desenhos em dobro (-hd), com mais detalhe, numa tela de 448 linhas.

import { useEffect, useRef } from 'react'
import { carregarPng } from './motor'
import { prepararRasante, somClarao, somOndulacao, somRasante } from './sons'

const ALTURA = 224 // linhas da tela, como no Mega Drive
const LARGURA_MIN = 170 // largura mínima da tela, em pixels, para caber o integrante mais largo (122)
const HD = 2 // os desenhos -hd têm o dobro de pixels

// [x, y] em fração da tela; de onde vem e onde para, como na abertura original
type Entrada = {
  img: string
  de: [number, number]
  ate: [number, number]
  inicio: number // segundos
  virar?: boolean // espelha o desenho para olhar para onde vai
}

const ENTRADAS: Entrada[] = [
  { img: '/jogo/abertura/baixista.png', de: [1.15, -0.3], ate: [0.42, 0.46], inicio: 0.5 },
  { img: '/jogo/abertura/vocalista.png', de: [-0.25, -0.3], ate: [0.58, 0.48], inicio: 1.55 },
  { img: '/jogo/abertura/baterista.png', de: [1.3, 0.3], ate: [0.46, 0.52], inicio: 2.6, virar: true },
  { img: '/jogo/abertura/tecladista.png', de: [0.5, 1.4], ate: [0.5, 0.5], inicio: 3.65 },
]
const ENTRA = 0.45 // segundos voando até parar
const PARADO = 0.3
const SOME = 0.3
const CLARAO = 4.45 // a tela vai a branco depois do último
const LOGO = 5.05 // a marca entra
const ASSENTA = 1.1 // segundos de distorção até a marca assentar
const BRILHO = 1.25 // segundos depois da entrada da marca: uma faixa de brilho atravessa ela
const BRILHO_DUR = 0.55
const FIM = LOGO + BRILHO + BRILHO_DUR + 0.25

const RASTRO = 5 // cópias azuis atrás de quem entra
const AZUL = [32, 48, 220] // a cor do rastro

// silhueta azul do desenho, para o rastro
function silhueta(img: HTMLImageElement) {
  const c = document.createElement('canvas')
  c.width = img.width
  c.height = img.height
  const g = c.getContext('2d')!
  g.drawImage(img, 0, 0)
  const d = g.getImageData(0, 0, c.width, c.height)
  for (let i = 0; i < d.data.length; i += 4) {
    // guarda um pouco do claro/escuro do desenho, pintado de azul
    const l = (d.data[i] + d.data[i + 1] + d.data[i + 2]) / 765
    d.data[i] = AZUL[0] * (0.4 + l)
    d.data[i + 1] = AZUL[1] * (0.4 + l)
    d.data[i + 2] = Math.min(255, AZUL[2] * (0.6 + l * 0.6))
  }
  g.putImageData(d, 0, 0)
  return c
}

const suave = (x: number) => 1 - (1 - x) ** 3
const suaveEntrada = (x: number) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2)

// onde a marca assenta no fim da abertura, em px da página (tela de w × h). O menu usa a mesma
// conta para a marca dele começar exatamente aqui e encolher a partir daí, como se fosse uma só.
export function marcaDaAbertura(w: number, h: number, proporcao: number) {
  const escala = Math.max(1, h / ALTURA)
  const largura = Math.min(w * 0.8, 224 * escala)
  const altura = largura / proporcao
  return { x: w / 2 - largura / 2, y: h * 0.46 - altura / 2, largura, altura }
}

export default function AberturaContra({ onFim }: { onFim: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const fim = useRef(onFim)
  useEffect(() => {
    fim.current = onFim
  })

  useEffect(() => {
    const cv = canvas.current!
    const g = cv.getContext('2d')!
    let raf = 0
    let vivo = true
    let acabou = false
    const tocados = new Set<string>()
    const terminar = () => {
      if (acabou) return
      acabou = true
      fim.current()
    }
    // qualquer tecla ou toque pula a abertura
    const pular = () => terminar()
    window.addEventListener('keydown', pular)
    prepararRasante()
    cv.addEventListener('pointerdown', pular)

    Promise.all([
      ...ENTRADAS.map((e) => carregarPng(e.img)),
      ...ENTRADAS.map((e) => carregarPng(e.img.replace('.png', '-hd.png'))),
      carregarPng('/jogo/titulo/logo-hero.png'),
    ]).then((imgs) => {
      if (!vivo) return
      const logo = imgs.pop()!
      const todos = imgs.map((img) => ({ img, azul: silhueta(img) }))
      const normal = todos.slice(0, ENTRADAS.length)
      const hd = todos.slice(ENTRADAS.length)
      // a tela pequena onde os integrantes são desenhados, depois ampliada para o canvas
      const baixa = document.createElement('canvas')
      const gb = baixa.getContext('2d')!
      // a faixa de brilho é pintada aqui, recortada no formato da marca
      const brilho = document.createElement('canvas')
      const gbr = brilho.getContext('2d')!
      const ini = performance.now()

      const quadro = () => {
        raf = requestAnimationFrame(quadro)
        const r = cv.getBoundingClientRect()
        const dpr = devicePixelRatio || 1
        const CW = Math.round(r.width * dpr)
        const CH = Math.round(r.height * dpr)
        // 224 linhas, como no Mega Drive; com a tela em pé (celular) a largura mandaria pouco
        // pixel na horizontal e os integrantes ficariam cortados, então ali a escala vem da
        // largura (pelo menos LARGURA_MIN pixels) e sobram mais linhas na vertical
        const escala = Math.max(1, Math.min(r.height / ALTURA, r.width / LARGURA_MIN))
        // em pé, desenhos em dobro; a ampliação é inteira, em pixels físicos
        const f = r.height > r.width ? HD : 1
        const sprites = f === HD ? hd : normal
        const k = Math.max(1, Math.floor(Math.min(CH / (ALTURA * f), CW / (LARGURA_MIN * f))))
        const W = Math.ceil(CW / k)
        const H = Math.ceil(CH / k)
        const t = (performance.now() - ini) / 1000
        if (t > FIM) return terminar()
        if (cv.width !== CW || cv.height !== CH) {
          cv.width = CW
          cv.height = CH
        }
        if (t < LOGO && (baixa.width !== W || baixa.height !== H)) {
          baixa.width = W
          baixa.height = H
        }
        const tocar = (chave: string, som: () => void) => {
          if (!tocados.has(chave)) {
            tocados.add(chave)
            som()
          }
        }

        // ---- integrantes cruzando a tela ----
        if (t < LOGO) {
          // fundo preto que estoura em branco depois do último integrante
          const branco = Math.min(1, Math.max(0, (t - CLARAO) / 0.5))
          const nivel = Math.round(branco * 6) / 6 // em degraus
          const v = Math.round(nivel * 230)
          gb.fillStyle = `rgb(${v},${v},${v})`
          gb.fillRect(0, 0, W, H)
          if (t > CLARAO) tocar('clarao', somClarao)

          ENTRADAS.forEach((e, i) => {
            const passou = t - e.inicio
            const dur = ENTRA + PARADO + SOME
            if (passou < 0 || passou > dur + (i === 3 ? 0.4 : 0)) return
            tocar(`entra${i}`, somRasante)
            const { img, azul } = sprites[i]
            const pos = (tt: number) => {
              const p = suave(Math.min(1, Math.max(0, tt / ENTRA)))
              const deriva = Math.max(0, tt - ENTRA) * 0.04 // continua andando devagarinho
              const dx = e.ate[0] - e.de[0]
              const dy = e.ate[1] - e.de[1]
              const n = Math.hypot(dx, dy) || 1
              return [
                (e.de[0] + dx * p + (dx / n) * deriva) * W - img.width / 2,
                (e.de[1] + dy * p + (dy / n) * deriva) * H - img.height / 2,
              ]
            }
            const sumindo = Math.min(1, Math.max(0, (passou - ENTRA - PARADO) / SOME))
            const alfa = i === 3 ? 1 - branco : 1 - sumindo
            const desenhar = (fonte: CanvasImageSource, x: number, y: number) => {
              gb.save()
              if (e.virar) {
                gb.translate(Math.round(x) + img.width, Math.round(y))
                gb.scale(-1, 1)
                gb.drawImage(fonte, 0, 0)
              } else {
                gb.drawImage(fonte, Math.round(x), Math.round(y))
              }
              gb.restore()
            }
            // rastro: cópias azuis nas posições de um instante atrás
            for (let c = RASTRO; c >= 1; c--) {
              const tt = passou - c * 0.045
              if (tt < 0) continue
              const [x, y] = pos(tt)
              gb.globalAlpha = Math.round(alfa * (1 - c / (RASTRO + 1)) * 4) / 4
              desenhar(azul, x, y)
            }
            const [x, y] = pos(passou)
            gb.globalAlpha = Math.round(alfa * 4) / 4
            desenhar(img, x, y)
            gb.globalAlpha = 1
          })
          g.imageSmoothingEnabled = false
          g.drawImage(baixa, 0, 0, W * k, H * k)
          return
        }

        // ---- a marca entrando distorcida ----
        // Desenhada em resolução cheia, sobre o mesmo fundo de flores do menu (o fundo da página,
        // que aparece pelo canvas transparente), para a troca para o menu não ser vista.
        const tl = t - LOGO
        tocar('ondulacao', () => somOndulacao(ASSENTA))
        cv.style.background = 'transparent'
        g.imageSmoothingEnabled = false
        g.clearRect(0, 0, CW, CH)
        const m = marcaDaAbertura(r.width, r.height, logo.width / logo.height)
        // a distorção começa forte e vai acalmando até a marca assentar
        const forca = Math.max(0, 1 - tl / ASSENTA)
        const passo = Math.round(forca * 8) / 8 // em degraus
        if (passo === 0) {
          g.drawImage(logo, m.x * dpr, m.y * dpr, m.largura * dpr, m.altura * dpr)
          // faixa de brilho na diagonal, só por cima dos pixels da marca
          const pb = (tl - BRILHO) / BRILHO_DUR
          if (pb > 0 && pb < 1) {
            const lw = Math.round(m.largura * dpr)
            const lh = Math.round(m.altura * dpr)
            if (brilho.width !== lw || brilho.height !== lh) {
              brilho.width = lw
              brilho.height = lh
            }
            gbr.globalCompositeOperation = 'source-over'
            gbr.clearRect(0, 0, lw, lh)
            gbr.drawImage(logo, 0, 0, lw, lh)
            gbr.globalCompositeOperation = 'source-in'
            // a faixa anda da esquerda (fora da marca) até sair pela direita
            const meia = lw * 0.12
            const cx = -lh * 0.5 - meia + (lw + lh + meia * 2) * suaveEntrada(pb)
            const grad = gbr.createLinearGradient(cx - meia, 0, cx + meia, 0)
            grad.addColorStop(0, 'rgba(255,255,255,0)')
            grad.addColorStop(0.5, 'rgba(255,255,255,0.85)')
            grad.addColorStop(1, 'rgba(255,255,255,0)')
            gbr.setTransform(1, 0, -0.5, 1, lh * 0.5, 0) // inclinada
            gbr.fillStyle = grad
            gbr.fillRect(cx - meia, 0, meia * 2, lh)
            gbr.setTransform(1, 0, 0, 1, 0, 0)
            g.drawImage(brilho, m.x * dpr, m.y * dpr)
          }
        } else {
          // "line scroll": cada linha da tela de 224 linhas anda para um lado
          const S = escala * dpr // px do canvas por linha
          const esticar = 1 + passo * 1.6 // a marca começa esticada na vertical
          const linhas = Math.round((m.altura / escala) * esticar)
          const topo = r.height * 0.46 * dpr - (linhas * S) / 2
          const fatia = logo.height / linhas
          for (let yd = 0; yd < linhas; yd++) {
            const onda = Math.round(
              Math.sin(yd * 0.35 + tl * 18) * 26 * passo + Math.sin(yd * 0.11 - tl * 9) * 10 * passo,
            )
            g.drawImage(
              logo,
              0,
              yd * fatia,
              logo.width,
              fatia,
              m.x * dpr + onda * S,
              topo + yd * S,
              m.largura * dpr,
              S + 0.5,
            )
          }
        }
        // clarão de entrada
        if (tl < 0.25) {
          g.fillStyle = `rgba(255,255,255,${Math.round((1 - tl / 0.25) * 4) / 4})`
          g.fillRect(0, 0, CW, CH)
        }
      }
      raf = requestAnimationFrame(quadro)
    })

    return () => {
      vivo = false
      cancelAnimationFrame(raf)
      window.removeEventListener('keydown', pular)
      cv.removeEventListener('pointerdown', pular)
    }
  }, [])

  return <canvas ref={canvas} className="jogo__palco jogo__intro" aria-label="Abertura" />
}
