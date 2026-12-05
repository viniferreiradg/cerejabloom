'use client'

// Marcas antes da abertura do Contra: Cereja Bloom e Joycombo (a produtora do jogo), uns 1,3
// segundos cada, em tela preta. Qualquer tecla ou toque pula para a próxima; depois da última
// segue para a abertura.

import { useEffect, useRef, useState } from 'react'

const MARCAS = [
  { src: '/jogo/marcas/cereja-bloom.svg', alt: 'Cereja Bloom', classe: 'jogo__marca-inicial--cereja' },
  { src: '/jogo/marcas/joycombo.svg', alt: 'Joycombo', classe: 'jogo__marca-inicial--joycombo' },
]
const DURACAO = 1300 // ms de cada marca na tela, com o fade de entrada e saída (igual à animação no CSS)

export default function MarcasIniciais({ onFim }: { onFim: () => void }) {
  const [i, setI] = useState(0)
  const fim = useRef(onFim)
  useEffect(() => {
    fim.current = onFim
  })

  useEffect(() => {
    let acabou = false
    const proxima = () => {
      if (acabou) return
      if (i + 1 < MARCAS.length) setI(i + 1)
      else {
        acabou = true
        fim.current()
      }
    }
    const tempo = setTimeout(proxima, DURACAO)
    const tecla = (e: KeyboardEvent) => {
      if (e.repeat) return // segurar a tecla não pula tudo de uma vez
      e.preventDefault()
      proxima()
    }
    window.addEventListener('keydown', tecla)
    window.addEventListener('pointerdown', proxima)
    return () => {
      acabou = true
      clearTimeout(tempo)
      window.removeEventListener('keydown', tecla)
      window.removeEventListener('pointerdown', proxima)
    }
  }, [i])

  const marca = MARCAS[i]
  return (
    <div className="jogo__tela jogo__marcas-iniciais" aria-live="polite">
      {/* key: cada marca entra de novo, com o fade dela */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img key={marca.src} src={marca.src} alt={marca.alt} className={`jogo__marca-inicial ${marca.classe}`} />
      {/* já carrega a próxima, para ela não entrar pela metade */}
      {MARCAS[i + 1] && <link rel="preload" as="image" href={MARCAS[i + 1].src} />}
    </div>
  )
}
