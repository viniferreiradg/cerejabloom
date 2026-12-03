'use client'

// Marca do Cereja Hero com a banda em cima e o fundo de flores: usados no menu do jogo e no contador.

import Image from 'next/image'
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { marcaDaAbertura } from './AberturaContra'
import { carregarPng, pngPronto, urlPng } from './motor'

export type Marca = { src: string; alt: string; width: number; height: number }
export const MARCA_HERO: Marca = { src: '/jogo/titulo/logo-hero.png', alt: 'Cereja Hero', width: 1296, height: 743 }

// a marca do fim da abertura do Contra encolhe e sobe até o lugar dela no menu. Ela começa
// exatamente onde a abertura deixou a marca dela (mesma conta), então parece uma marca só.
// a banda em cima da marca do menu, como no esboço: posição e largura em % da marca.
// A marca fica na frente de todos.
const BANDA_NA_MARCA = [
  // medidas tiradas do esboço (marca de 760 × 437 px nele)
  { img: 'baixista', w: 122, h: 140, x: -16.05, y: -40.96, largura: 45.1 },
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

export function MarcaChegando({ animar }: { animar: boolean }) {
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
    const anim = img.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${s})` }, { transform: 'none' }], {
      duration: 900,
      easing: 'cubic-bezier(0.45, 0, 0.2, 1)',
      fill: 'backwards',
    })
    // sem cancelar, a segunda execução do efeito (modo estrito do React) media a marca já
    // ampliada e criava por cima uma animação parada
    return () => anim.cancel()
  }, [animar])
  // a marca e a banda andam juntas: a caixa tem o tamanho da marca, a banda sai por cima
  return (
    <div ref={ref} className="jogo__marca">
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
          style={{ left: `${b.x}%`, top: `${b.y}%`, width: `${b.largura}%`, '--i': i } as React.CSSProperties}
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
