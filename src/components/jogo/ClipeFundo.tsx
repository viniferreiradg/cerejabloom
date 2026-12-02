'use client'

// Clipe da música no fundo do jogo: vídeo curto em loop, mudo e bem apagado.
// Toca só durante a partida (no tutorial e nos menus fica parado e escondido).

import { useEffect, useRef, type RefObject } from 'react'
import type { MotorJogo } from './motor'

export default function ClipeFundo({ src, motor }: { src: string; motor: RefObject<MotorJogo | null> }) {
  const video = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const acompanhar = setInterval(() => {
      const m = motor.current
      const el = video.current
      if (!m || !el) return
      const { rodando, pausado } = m.situacao()
      const tocar = rodando && !pausado
      if (tocar && el.paused) el.play().catch(() => {})
      else if (!tocar && !el.paused) el.pause()
      el.dataset.ativo = String(rodando)
    }, 250)
    return () => clearInterval(acompanhar)
  }, [motor])

  return (
    <video
      ref={video}
      className="jogo__clipe"
      src={src}
      muted
      loop
      playsInline
      preload="auto"
      aria-hidden="true"
      tabIndex={-1}
    />
  )
}
