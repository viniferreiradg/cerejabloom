'use client'

// Clipe da música no fundo do jogo, mudo e bem apagado, andando junto com a música.

import { useEffect, useRef, type RefObject } from 'react'
import type { MotorJogo } from './motor'

type Player = {
  playVideo(): void
  pauseVideo(): void
  seekTo(s: number, permitirBuscar: boolean): void
  getCurrentTime(): number
  getPlayerState(): number
  mute(): void
  destroy(): void
}

type ApiYouTube = { Player: new (el: HTMLElement, opcoes: object) => Player }

declare global {
  interface Window {
    YT?: ApiYouTube
    onYouTubeIframeAPIReady?: () => void
  }
}

const TOCANDO = 1
const TOLERANCIA = 0.3 // segundos de diferença antes de reposicionar o clipe

let api: Promise<ApiYouTube> | null = null

function carregarApi() {
  api ??= new Promise((resolve) => {
    if (window.YT?.Player) return resolve(window.YT)
    window.onYouTubeIframeAPIReady = () => resolve(window.YT!)
    const s = document.createElement('script')
    s.src = 'https://www.youtube.com/iframe_api'
    document.head.appendChild(s)
  })
  return api
}

export default function ClipeFundo({ id, motor }: { id: string; motor: RefObject<MotorJogo | null> }) {
  const caixa = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let player: Player | null = null
    let pronto = false
    let vivo = true

    carregarApi().then((YT) => {
      if (!vivo || !caixa.current) return
      const alvo = document.createElement('div')
      caixa.current.appendChild(alvo)
      player = new YT.Player(alvo, {
        videoId: id,
        playerVars: {
          autoplay: 0,
          controls: 0,
          disablekb: 1,
          fs: 0,
          iv_load_policy: 3,
          modestbranding: 1,
          playsinline: 1,
          rel: 0,
          mute: 1,
        },
        events: {
          onReady: () => {
            player!.mute()
            pronto = true
          },
        },
      })
    })

    const acompanhar = setInterval(() => {
      const m = motor.current
      const el = caixa.current
      if (!player || !pronto || !m || !el) return
      const { t, rodando, pausado } = m.situacao()
      const tocando = player.getPlayerState() === TOCANDO
      if (rodando && !pausado && t >= 0) {
        if (Math.abs(player.getCurrentTime() - t) > TOLERANCIA) player.seekTo(t, true)
        if (!tocando) player.playVideo()
      } else if (tocando) {
        player.pauseVideo()
      }
      // só aparece com o jogo rodando (antes disso o YouTube mostra capa e botões)
      el.dataset.ativo = String(rodando)
    }, 250)

    return () => {
      vivo = false
      clearInterval(acompanhar)
      player?.destroy()
    }
  }, [id, motor])

  return <div ref={caixa} className="jogo__clipe" aria-hidden="true" />
}
