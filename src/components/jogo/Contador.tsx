'use client'

import { useEffect, useRef, useState } from 'react'
import { MarcaChegando, useFundoFlores } from './Marca'

const LANCAMENTO = Date.parse('2026-12-15T00:00:00-03:00') // meia-noite de Brasília

// tela de espera do /game: a marca com a banda e a contagem até o lançamento
export default function Contador() {
  const raizRef = useRef<HTMLDivElement>(null)
  const [falta, setFalta] = useState<number | null>(null) // segundos; só no navegador
  useFundoFlores(raizRef)

  useEffect(() => {
    let id: ReturnType<typeof setTimeout>
    // acerta o passo na virada de cada segundo
    const passo = () => {
      const ms = Math.max(0, LANCAMENTO - Date.now())
      setFalta(Math.ceil(ms / 1000))
      if (ms > 0) id = setTimeout(passo, ms % 1000 || 1000)
    }
    id = setTimeout(passo, 0)
    return () => clearTimeout(id)
  }, [])

  const partes = (s: number): [string, number][] => [
    ['Dias', Math.floor(s / 86400)],
    ['Horas', Math.floor(s / 3600) % 24],
    ['Minutos', Math.floor(s / 60) % 60],
    ['Segundos', s % 60],
  ]

  return (
    <div className="jogo jogo--contra" ref={raizRef}>
      <main className="jogo__tela jogo__tela--pouso">
        <div className="jogo__logo jogo__logo--lg">
          <MarcaChegando animar={false} />
        </div>
        <div className="jogo__base">
          <dl className="jogo__contador" role="timer" aria-label="Contagem para 15 de dezembro de 2026">
            {partes(falta ?? 0).map(([rotulo, n]) => (
              <div key={rotulo} className="jogo__contador-parte">
                <dt>{rotulo}</dt>
                <dd>{falta === null ? '--' : String(n).padStart(2, '0')}</dd>
              </div>
            ))}
          </dl>
        </div>
      </main>
    </div>
  )
}
