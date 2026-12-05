'use client'

// Marca do Cereja Hero com a banda em cima e o fundo de flores: usados no menu do jogo e no contador.

import Image from 'next/image'
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { marcaDaAbertura } from './AberturaContra'
import { carregarPng, pngPronto, urlPng } from './motor'
import { somImpacto } from './sons'

export type Marca = { src: string; alt: string; width: number; height: number }
export const MARCA_HERO: Marca = { src: '/jogo/titulo/logo-hero.png', alt: 'Cereja Hero', width: 1296, height: 743 }

// a marca do fim da abertura do Contra encolhe e sobe até o lugar dela no menu. Ela começa
// exatamente onde a abertura deixou a marca dela (mesma conta), então parece uma marca só.
// a banda em cima da marca do menu, como no esboço: posição e largura em % da marca.
// A marca fica na frente de todos.
type NaMarca = { img: string; w: number; h: number; x: number; xEstreito?: number; y: number; largura: number }
const BANDA_NA_MARCA: NaMarca[] = [
  // medidas tiradas do esboço (marca de 760 × 437 px nele)
  // `xEstreito`: em tela estreita (celular em pé) a marca ocupa quase toda a largura e a
  // baixista sairia da tela, então ela chega mais para dentro
  { img: 'baixista', w: 122, h: 140, x: -16.05, xEstreito: -5.05, y: -40.96, largura: 45.1 },
  { img: 'baterista', w: 85, h: 140, x: 17.1, y: -40.3, largura: 31.8 },
  { img: 'tecladista', w: 61, h: 140, x: 49.7, y: -45.5, largura: 22.8 },
  { img: 'vocalista', w: 88, h: 140, x: 70.8, y: -46.7, largura: 34.2 },
]

// imagem do menu pelo PNG original (ver carregarPng); a abertura já deixou essas carregadas,
// então quase sempre o primeiro quadro já sai com ela
function usePng(src: string) {
  const [url, setUrl] = useState(() => pngPronto(src) ?? src)
  useEffect(() => {
    let vivo = true
    urlPng(src).then((u) => vivo && setUrl(u))
    return () => {
      vivo = false
    }
  }, [src])
  return url
}

export function ImagemPng({ src, alt, ...resto }: React.ComponentProps<typeof Image> & { src: string }) {
  return <Image src={usePng(src)} alt={alt} {...resto} />
}

// `aoClicar`: a marca e a banda viram um botão (no menu, abre o "Conheça a banda")
export function MarcaChegando({ animar, aoClicar }: { animar: boolean; aoClicar?: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const img = ref.current
    const tela = img?.closest('.jogo')
    if (!animar || !img || !tela || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const fim = img.getBoundingClientRect()
    const area = tela.getBoundingClientRect()
    const ini = marcaDaAbertura(area.width, area.height, MARCA_HERO.width / MARCA_HERO.height)
    const s = ini.largura / fim.width
    const dx = area.left + ini.x + ini.largura / 2 - (fim.left + fim.width / 2)
    const dy = area.top + ini.y + ini.altura / 2 - (fim.top + fim.height / 2)
    // zoom out como algo que cai na tela: chega acelerando até o tamanho final, quica uma vez
    // (um pouco maior) e assenta
    const QUEDA = 700 // ms até o primeiro toque no "chão"
    const QUIQUE = 320 // ms da quicada
    const cai = 'cubic-bezier(0.55, 0, 1, 0.45)' // acelerando, como na queda
    const sobe = 'cubic-bezier(0, 0.55, 0.45, 1)' // freando, como no quique
    const total = QUEDA + QUIQUE
    const anim = img.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(${s})`, easing: cai },
        { transform: 'none', offset: QUEDA / total, easing: sobe },
        { transform: 'scale(1.06)', offset: (QUEDA + QUIQUE / 2) / total, easing: cai },
        { transform: 'none' },
      ],
      { duration: total, fill: 'backwards' },
    )
    // o som do impacto só no primeiro toque, não na quicada. Num timeout, para o modo estrito
    // do React (que roda o efeito duas vezes) não tocar dobrado
    const som = setTimeout(() => somImpacto(QUEDA / 1000))
    // sem cancelar, a segunda execução do efeito (modo estrito do React) media a marca já
    // ampliada e criava por cima uma animação parada
    return () => {
      clearTimeout(som)
      anim.cancel()
    }
  }, [animar])
  // a marca e a banda andam juntas: a caixa tem o tamanho da marca, a banda sai por cima
  return (
    <div
      ref={ref}
      className={aoClicar ? 'jogo__marca jogo__marca--botao' : 'jogo__marca'}
      {...(aoClicar && { role: 'button', 'aria-label': 'Conheça a banda', onClick: aoClicar })}
    >
      <ImagemPng className="jogo__marca-img" {...MARCA_HERO} alt={MARCA_HERO.alt} unoptimized priority />
      {BANDA_NA_MARCA.map((b, i) => (
        <ImagemPng
          key={b.img}
          className="jogo__banda"
          src={`/jogo/abertura/${b.img}.png`}
          alt=""
          width={b.w}
          height={b.h}
          unoptimized
          style={
            {
              '--x': `${b.x}%`,
              '--x-estreito': `${b.xEstreito ?? b.x}%`,
              top: `${b.y}%`,
              width: `${b.largura}%`,
              '--i': i,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  )
}

// imagem de pixel ampliada pelo próprio jogo, por um número inteiro de pixels físicos, já no
// tamanho exato da tela: o navegador mostra 1 para 1 e não tem como borrar (o do iPhone
// suaviza imagem ampliada mesmo com image-rendering: pixelated)
// (carregada pedindo o PNG original, ver carregarPng)

export function ampliar(img: HTMLImageElement, k: number, cv = document.createElement('canvas')) {
  cv.width = img.width * k
  cv.height = img.height * k
  const g = cv.getContext('2d')!
  g.imageSmoothingEnabled = false
  g.drawImage(img, 0, 0, cv.width, cv.height)
  return cv
}

// ladrilho do fundo de flores (64 px) ampliado pelo jogo por um número inteiro de pixels
// físicos, perto de 1/7 da altura da tela, e entregue pronto (o navegador mostra 1 para 1)
export function useFundoFlores(raizRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const raiz = raizRef.current
    if (!raiz) return
    let ladrilho: HTMLImageElement | null = null
    let feito = 0
    const ajustar = () => {
      if (!ladrilho) return
      const dpr = devicePixelRatio || 1
      const k = Math.max(1, Math.round((innerHeight * dpr) / 7 / ladrilho.width))
      if (k === feito) return
      feito = k
      raiz.style.setProperty('--padrao', `url(${ampliar(ladrilho, k).toDataURL()})`)
      raiz.style.setProperty('--ladrilho', `${(k * ladrilho.width) / dpr}px`)
    }
    carregarPng('/jogo/abertura/padrao.png').then((img) => {
      ladrilho = img
      ajustar()
    })
    addEventListener('resize', ajustar)
    return () => removeEventListener('resize', ajustar)
  }, [raizRef])
}
