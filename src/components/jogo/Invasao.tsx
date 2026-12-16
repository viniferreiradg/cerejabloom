'use client'

// O final do recrutamento: a tela de pontuação começa a falhar como se alguém tivesse
// invadido o jogo, cai numa tela preta com letras caindo (estilo Matrix) e um terminal
// escrevendo, e abre um vídeo de celular da banda. No fim, os botões do convite.

import { useEffect, useRef, useState } from 'react'
import { semAcento as px } from './motor'
import { carregarAudio, somFalha, somLetra, tocarEmendado } from './sons'

// vídeo vertical da banda (null = mostra o espaço reservado no lugar)
const VIDEO_FINAL: string | null = '/jogo/final/convite.mp4'
const AUDIO_FINAL = '/jogo/final/convite.m4a' // o som do vídeo, que toca separado (ver carregarAudio)
const ESPERA_SEM_VIDEO = 4 // segundos no espaço reservado antes dos botões
// Souvenir continua de onde o vídeo parou (já no volume baixo da mistura do vídeo) e toca
// até a pessoa voltar para o jogo
const MUSICA_DEPOIS = '/jogo/final/souvenir-depois.m4a'

// baixa o vídeo inteiro antes da hora (o jogo chama quando a última música começa), para ele
// abrir sem espera; se não der, toca direto do endereço
let videoBaixado: Promise<string> | null = null
export function prepararFinal() {
  if (!VIDEO_FINAL) return Promise.resolve('')
  const src = VIDEO_FINAL
  videoBaixado ??= fetch(src)
    .then((r) => (r.ok ? r.blob() : Promise.reject(r.status)))
    .then((b) => URL.createObjectURL(b))
    .catch(() => {
      videoBaixado = null // tenta de novo na próxima
      return src
    })
  return videoBaixado
}

// os sons do final (o do vídeo e Souvenir depois), baixados uma vez só
let sonsBaixados: Promise<{ antes: AudioBuffer; depois: AudioBuffer | null }> | null = null
function prepararSons() {
  sonsBaixados ??= Promise.all([carregarAudio(AUDIO_FINAL), carregarAudio(MUSICA_DEPOIS).catch(() => null)])
    .then(([antes, depois]) => ({ antes, depois }))
    .catch((e) => {
      sonsBaixados = null // tenta de novo na próxima
      throw e
    })
  return sonsBaixados
}

// o final só começa com tudo baixado (vídeo e sons), para a falha, o terminal e o vídeo
// saírem seguidos, sem travar no meio. Com a internet muito ruim, desiste em `limite` ms e
// segue assim mesmo (o vídeo toca direto do endereço).
export function finalPronto(limite = 25000) {
  return Promise.race([
    Promise.allSettled([prepararFinal(), prepararSons()]),
    new Promise((ok) => setTimeout(ok, limite)),
  ]).then(() => {})
}

const FALHA = 1.6 // segundos de tela falhando
const SINAL = 0.9 // segundos do celular "pegando o sinal", com falhas, antes do vídeo tocar
const LINHAS = ['> Acesso não autorizado', '> Sinal da Cereja Bloom detectado', '> Abrindo transmissão...']
const LETRA = 40 // ms por letra no terminal
const ENTRE_LINHAS = 450 // ms de pausa entre as linhas
const CARACTERES = 'CEREJABLOOM01アイウエオカキクケコサシスセソタチツテト0123456789'

type Fase = 'falha' | 'terminal' | 'video' | 'botoes'

// letras azuis (o --accent da Cereja, #3a49a7) caindo em colunas, num canvas do tamanho da tela
function Chuva() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current!
    const g = cv.getContext('2d')!
    let raf = 0
    let colunas: number[] = []
    let tam = 16
    let antes = performance.now()
    const medir = () => {
      const dpr = devicePixelRatio || 1
      const r = cv.getBoundingClientRect()
      cv.width = Math.round(r.width * dpr)
      cv.height = Math.round(r.height * dpr)
      tam = Math.round(16 * dpr)
      colunas = Array.from({ length: Math.ceil(cv.width / tam) }, () => Math.random() * -cv.height)
      g.fillStyle = '#000'
      g.fillRect(0, 0, cv.width, cv.height)
    }
    const quadro = (agora: number) => {
      raf = requestAnimationFrame(quadro)
      const dt = Math.min(0.05, (agora - antes) / 1000)
      antes = agora
      // rastro: escurece o quadro anterior aos poucos
      g.fillStyle = 'rgba(0, 0, 0, 0.12)'
      g.fillRect(0, 0, cv.width, cv.height)
      g.font = `${tam}px monospace`
      colunas.forEach((y, i) => {
        const letra = CARACTERES[Math.floor(Math.random() * CARACTERES.length)]
        g.fillStyle = Math.random() < 0.05 ? '#5f6fd5' : '#3a49a7' // --accent-text e --accent
        g.fillText(letra, i * tam, y)
        const novo = y + tam * 18 * dt * (0.6 + (i % 5) * 0.15)
        colunas[i] = novo > cv.height + tam * 10 && Math.random() < 0.05 ? 0 : novo
      })
    }
    medir()
    raf = requestAnimationFrame(quadro)
    addEventListener('resize', medir)
    return () => {
      cancelAnimationFrame(raf)
      removeEventListener('resize', medir)
    }
  }, [])
  return <canvas ref={ref} className="jogo__invasao-chuva" aria-hidden="true" />
}

// o terminal escrevendo as linhas uma de cada vez; avisa quando termina
function Terminal({ onFim }: { onFim: () => void }) {
  const [escrito, setEscrito] = useState<string[]>([''])
  const fim = useRef(onFim)
  useEffect(() => {
    fim.current = onFim
  })
  useEffect(() => {
    let id: ReturnType<typeof setTimeout>
    let linha = 0
    let letra = 0
    const passo = () => {
      const texto = px(LINHAS[linha])
      letra++
      // guarda os valores de agora: o React aplica a atualização depois, quando `linha` e
      // `letra` já podem ter mudado (e a última letra da linha sumia)
      const l = linha
      const parte = texto.slice(0, letra)
      setEscrito((e) => [...e.slice(0, l), parte])
      if (texto[letra - 1]?.trim()) somLetra(2)
      if (letra < texto.length) {
        id = setTimeout(passo, LETRA)
      } else if (linha < LINHAS.length - 1) {
        linha++
        letra = 0
        id = setTimeout(passo, ENTRE_LINHAS)
      } else {
        id = setTimeout(() => fim.current(), 900)
      }
    }
    id = setTimeout(passo, 500)
    return () => clearTimeout(id)
  }, [])
  return (
    <div className="jogo__invasao-terminal" role="status">
      {escrito.map((l, i) => (
        <p key={i}>
          {l}
          {i === escrito.length - 1 && <span className="jogo__invasao-cursor">_</span>}
        </p>
      ))}
    </div>
  )
}

export default function Invasao({
  botoes,
  onSair,
}: {
  botoes: React.ReactNode // inclui a opção de voltar ao jogo
  onSair: () => void // Esc
}) {
  const [fase, setFase] = useState<Fase>('falha')
  const [carregando, setCarregando] = useState(true) // o vídeo ainda não começou, ou travou para carregar
  const [url, setUrl] = useState<string | undefined>(undefined) // o vídeo, depois de baixado
  const entrou = useRef(0) // quando o celular apareceu
  const video = useRef<HTMLVideoElement>(null)
  const audios = useRef<{ antes: AudioBuffer; depois: AudioBuffer | null } | null>(null)
  const semAudio = useRef(false) // não deu para carregar o som: o vídeo toca com o dele
  const pararSom = useRef<() => void>(() => {})

  // o som acompanha o vídeo, e a música continua quando ele acaba (mesmo se a pessoa pulou)
  const acompanhar = () => {
    const el = video.current
    if (!el || !audios.current || el.paused || el.ended) return
    pararSom.current()
    pararSom.current = tocarEmendado(audios.current.antes, audios.current.depois, el.currentTime, el.duration)
  }
  const silenciar = () => {
    if (video.current?.ended) return // acabou: a música segue
    pararSom.current()
    pararSom.current = () => {}
  }
  useEffect(() => {
    let vivo = true
    prepararFinal().then((u) => {
      if (vivo) setUrl(u || undefined)
    })
    prepararSons().then(
      (sons) => {
        if (!vivo) return
        audios.current = sons
        acompanhar() // se o vídeo já começou
      },
      () => {
        semAudio.current = true
      },
    )
    return () => {
      vivo = false
      pararSom.current()
    }
  }, [])

  // o celular entra falhando, como sinal chegando, e aí o vídeo começa, mudo (o som vem de
  // `acompanhar`). Sem o som separado, tenta com o do próprio vídeo.
  useEffect(() => {
    if (fase !== 'video') return
    somFalha(SINAL)
    entrou.current = performance.now()
  }, [fase])
  useEffect(() => {
    if (fase !== 'video' || !url) return
    const id = setTimeout(() => {
      const el = video.current
      if (!el) return
      el.muted = !semAudio.current
      el.play().catch(() => {
        el.muted = true
        el.play().catch(() => setFase('botoes'))
      })
    }, Math.max(0, SINAL * 1000 - (performance.now() - entrou.current)))
    return () => clearTimeout(id)
  }, [fase, url])

  // a tela falha por um tempo e cai no preto do terminal
  useEffect(() => {
    if (fase !== 'falha') return
    somFalha(FALHA)
    const id = setTimeout(() => setFase('terminal'), FALHA * 1000)
    return () => clearTimeout(id)
  }, [fase])

  // sem o vídeo ainda: o espaço dele fica um tempo na tela e os botões aparecem
  useEffect(() => {
    if (fase !== 'video' || VIDEO_FINAL) return
    const id = setTimeout(() => setFase('botoes'), ESPERA_SEM_VIDEO * 1000)
    return () => clearTimeout(id)
  }, [fase])

  // Esc sai depois que os botões aparecem
  const sair = useRef(onSair)
  useEffect(() => {
    sair.current = onSair
  })
  useEffect(() => {
    if (fase !== 'botoes') return
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') sair.current()
    }
    addEventListener('keydown', tecla)
    return () => removeEventListener('keydown', tecla)
  }, [fase])

  return (
    <div className={`jogo__invasao jogo__invasao--${fase}`}>
      {fase === 'falha' && <div className="jogo__invasao-ruido" aria-hidden="true" />}

      {fase === 'terminal' && (
        <>
          <Chuva />
          <Terminal onFim={() => setFase('video')} />
        </>
      )}

      {(fase === 'video' || fase === 'botoes') && (
        <div className="jogo__invasao-final">
          <div className="jogo__celular">
            {VIDEO_FINAL ? (
              <video
                ref={video}
                className="jogo__celular-video"
                src={url}
                playsInline
                muted
                preload="auto"
                onPlaying={() => {
                  setCarregando(false)
                  acompanhar()
                }}
                onPause={silenciar}
                onWaiting={() => {
                  setCarregando(true)
                  silenciar()
                }}
                onEnded={() => {
                  setCarregando(false)
                  setFase('botoes')
                }}
                onError={() => setFase('botoes')}
              />
            ) : (
              <div className="jogo__celular-vazio">
                <span className="jogo__celular-rec">● REC</span>
                <span>{px('Vídeo da banda')}</span>
              </div>
            )}
            {VIDEO_FINAL && fase === 'video' && carregando && (
              <div className="jogo__celular-carregando" role="status">
                <span className="jogo__celular-roda" aria-hidden="true" />
                {px('Carregando vídeo')}
              </div>
            )}
            {fase === 'video' && (
              <button type="button" className="jogo__invasao-pular" onClick={() => setFase('botoes')}>
                Pular
              </button>
            )}
          </div>
          {fase === 'botoes' && (
            <div className="jogo__invasao-botoes">{botoes}</div>
          )}
        </div>
      )}
    </div>
  )
}
