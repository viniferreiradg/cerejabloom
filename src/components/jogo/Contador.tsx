'use client'

import { useEffect, useRef, useState } from 'react'
import { LANCAMENTO } from '@/lib/jogo/lancamento'
import { MarcaChegando, useFundoFlores } from './Marca'

// tela de espera do /game: a marca com a banda e a contagem até o lançamento.
// `agoraServidor`: a hora do servidor quando montou a página; a contagem segue o relógio dele
// (o do aparelho pode estar adiantado ou atrasado), e ao zerar a página recarrega e vira o jogo
export default function Contador({ agoraServidor }: { agoraServidor: number }) {
  const raizRef = useRef<HTMLDivElement>(null)
  const [falta, setFalta] = useState<number | null>(null) // segundos; só no navegador
  useFundoFlores(raizRef)

  useEffect(() => {
    let id: ReturnType<typeof setTimeout>
    const diferenca = agoraServidor - Date.now()
    // acerta o passo na virada de cada segundo
    const passo = () => {
      const ms = Math.max(0, LANCAMENTO - (Date.now() + diferenca))
      setFalta(Math.ceil(ms / 1000))
      if (ms > 0) id = setTimeout(passo, ms % 1000 || 1000)
      // zerou: recarrega para abrir o jogo (cada um num instante um pouco diferente, para
      // quem está esperando não chegar todo mundo no mesmo milissegundo)
      else id = setTimeout(() => location.reload(), 1000 + Math.random() * 2000)
    }
    id = setTimeout(passo, 0)
    return () => clearTimeout(id)
  }, [agoraServidor])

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
