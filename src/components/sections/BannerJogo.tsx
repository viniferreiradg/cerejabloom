'use client'

import { Press_Start_2P } from 'next/font/google'
import { useEffect, useRef, useState } from 'react'

// Banner flutuante do Cereja Hero na home: 1 s depois de abrir o site, um dialog com o fundo
// de flores do jogo, a marca com a banda e "Clique para jogar agora". Aparece toda vez que
// a home é aberta.

const ESPERA = 1000

const pixel = Press_Start_2P({ subsets: ['latin'], weight: '400', variable: '--font-pixel', display: 'swap' })

// a banda em cima da marca, nas mesmas posições do menu do jogo (% da marca, ver Marca.tsx)
const BANDA = [
  { img: 'baixista', x: -16.05, y: -40.96, largura: 45.1 },
  { img: 'baterista', x: 17.1, y: -40.3, largura: 31.8 },
  { img: 'tecladista', x: 49.7, y: -45.5, largura: 22.8 },
  { img: 'vocalista', x: 70.8, y: -46.7, largura: 34.2 },
]

// A CDN da hospedagem troca PNG por WebP com perda (borra a pixel art); pedindo só PNG, ela
// entrega o original (mesma ideia do urlPng do jogo, sem trazer o jogo para a home)
function usePng(src: string) {
  const [url, setUrl] = useState(src)
  useEffect(() => {
    let vivo = true
    fetch(src, { headers: { Accept: 'image/png' }, cache: 'no-cache' })
      .then((r) => (r.ok ? r.blob() : Promise.reject(r.status)))
      .then((b) => vivo && setUrl(URL.createObjectURL(b)))
      .catch(() => {})
    return () => {
      vivo = false
    }
  }, [src])
  return url
}

function Png({ src, ...resto }: React.ImgHTMLAttributes<HTMLImageElement> & { src: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={usePng(src)} alt="" {...resto} />
}

// marca com a banda, texto e "Clique para jogar agora", tudo um link para o /game
// (usado no banner flutuante e na faixa entre Clipes e Galeria)
function ChamadaJogo() {
  return (
    <a href="/game" className="banner-jogo__link">
      <span className="banner-jogo__marca">
        {BANDA.map((b, i) => (
          <Png
            key={b.img}
            src={`/jogo/abertura/${b.img}-hd.png`}
            className="banner-jogo__integrante"
            style={
              {
                left: `${b.x}%`,
                top: `${b.y}%`,
                width: `${b.largura}%`,
                '--i': i,
              } as React.CSSProperties
            }
          />
        ))}
        <Png src="/jogo/titulo/logo-hero.png" alt="Cereja Hero" className="banner-jogo__logo" />
      </span>
      <span className="banner-jogo__texto">
        Jogue no celular
        <br />e no computador
      </span>
      <span className="banner-jogo__chamada">Clique para jogar agora</span>
    </a>
  )
}

export default function BannerJogo() {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const abre = setTimeout(() => {
      if (!ref.current?.open) ref.current?.showModal()
    }, ESPERA)
    return () => clearTimeout(abre)
  }, [])

  const fechar = () => ref.current?.close()

  return (
    <dialog
      ref={ref}
      className={`banner-jogo ${pixel.variable}`}
      aria-label="Cereja Hero, o jogo da Cereja Bloom"
      // clique fora da caixa (no fundo escurecido) fecha
      onClick={(e) => e.target === e.currentTarget && fechar()}
    >
      <div className="banner-jogo__caixa">
        <button type="button" className="banner-jogo__fechar" onClick={fechar} aria-label="Fechar">
          ×
        </button>
        <ChamadaJogo />
      </div>
    </dialog>
  )
}

// Faixa do Cereja Hero no meio da home (entre Clipes e Galeria), no mesmo estilo do banner.
// A chegada dos elementos só começa quando a faixa aparece na tela.
export function FaixaJogo() {
  const ref = useRef<HTMLElement>(null)
  const [visivel, setVisivel] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const observador = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return
        setVisivel(true)
        observador.disconnect()
      },
      { threshold: 0.35 },
    )
    observador.observe(el)
    return () => observador.disconnect()
  }, [])

  return (
    <section
      ref={ref}
      className={`faixa-jogo ${pixel.variable}${visivel ? ' faixa-jogo--visivel' : ''}`}
      aria-label="Cereja Hero, o jogo da Cereja Bloom"
    >
      <ChamadaJogo />
    </section>
  )
}
