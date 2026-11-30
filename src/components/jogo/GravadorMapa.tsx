'use client'

// Ferramenta interna: a gente toca junto com a música marcando onde tem nota
// (A = nota, A+S = acorde, segurar = nota longa). O resultado vai para
// seed-assets/jogo/<slug>/gravacao.json e o montar-mapa.py transforma em mapa.

import { useCallback, useEffect, useRef, useState } from 'react'
import { TECLAS } from './motor'
import type { MusicaJogo } from './JogoRitmo'

type Toque = { t: number; dur: number; tecla: number; novo?: boolean }

const PREROLL = 2 // segundos tocando antes do ponto onde começa a gravação
const JANELA_ANTES = 2.5
const JANELA_DEPOIS = 4.5
const VELOCIDADES = [1, 0.85, 0.7, 0.5]

function formatar(s: number) {
  const m = Math.floor(Math.max(0, s) / 60)
  const r = Math.max(0, s) - m * 60
  return `${m}:${r.toFixed(1).padStart(4, '0')}`
}

function cssVar(nome: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(nome).trim()
}

export default function GravadorMapa({ musica }: { musica: MusicaJogo }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const geralRef = useRef<HTMLCanvasElement>(null)

  // tudo que muda a cada quadro fica em ref; o estado só para o que aparece em texto
  const ctxRef = useRef<AudioContext | null>(null)
  const buffers = useRef<{ base: AudioBuffer; guitarra: AudioBuffer } | null>(null)
  const picos = useRef<Float32Array | null>(null) // volume da guitarra a cada 10 ms
  const grade = useRef({ bpm: 90, offset: 0 })
  const fontes = useRef<AudioBufferSourceNode[]>([])
  const toques = useRef<Toque[]>([])
  const historico = useRef<Toque[][]>([])
  const abertos = useRef(new Map<number, number>())
  const agendados = useRef(new Set<Toque>())
  const relogio = useRef({ inicioCtx: 0, inicioPos: 0, pos: 0, taxa: 1, tomadaIni: 0 })
  const arrastoNota = useRef<{ toque: Toque; original: number; copia: Toque[] } | null>(null) // nota sendo trocada de tecla

  const [pronto, setPronto] = useState(false)
  const [modo, setModo] = useState<'parado' | 'ouvindo' | 'gravando'>('parado')
  const modoRef = useRef(modo)
  const [velocidade, setVelocidade] = useState(1)
  const [ouvirToques, setOuvirToques] = useState(true)
  const ouvirRef = useRef(ouvirToques)
  const [qtd, setQtd] = useState(0)
  const [aviso, setAviso] = useState('Carregando…')
  const [tempoTexto, setTempoTexto] = useState('0:00.0')
  const duracao = useRef(1)

  useEffect(() => {
    modoRef.current = modo
  }, [modo])
  useEffect(() => {
    ouvirRef.current = ouvirToques
  }, [ouvirToques])

  // ---------- carregar ----------
  useEffect(() => {
    const ctx = new AudioContext({ latencyHint: 'interactive' })
    ctxRef.current = ctx
    let vivo = true
    ;(async () => {
      const [ab, ag, mapa, salvo] = await Promise.all([
        fetch(musica.base).then((r) => r.arrayBuffer()),
        fetch(musica.guitarra).then((r) => r.arrayBuffer()),
        fetch(musica.mapa).then((r) => r.json()),
        fetch(`/game/gravar/salvar?slug=${musica.slug}`).then((r) => r.json()),
      ])
      const [base, guitarra] = await Promise.all([ctx.decodeAudioData(ab), ctx.decodeAudioData(ag)])
      if (!vivo) return
      buffers.current = { base, guitarra }
      duracao.current = base.duration
      grade.current = { bpm: mapa.bpm, offset: mapa.offset }

      const dados = guitarra.getChannelData(0)
      const passo = Math.round(guitarra.sampleRate * 0.01)
      const p = new Float32Array(Math.ceil(dados.length / passo))
      for (let i = 0; i < p.length; i++) {
        let m = 0
        for (let j = i * passo; j < Math.min(dados.length, (i + 1) * passo); j++) m = Math.max(m, Math.abs(dados[j]))
        p[i] = m
      }
      picos.current = p

      if (salvo?.toques) {
        toques.current = salvo.toques
        setQtd(salvo.toques.length)
        setAviso(`Gravação anterior carregada (${salvo.toques.length} toques).`)
      } else {
        setAviso('Nada gravado ainda.')
      }
      setPronto(true)
    })().catch(() => setAviso('Não deu para carregar a música.'))
    return () => {
      vivo = false
      ctx.close()
    }
  }, [musica])

  // ---------- relógio ----------
  const latencia = () => {
    const c = ctxRef.current!
    return c.outputLatency || c.baseLatency || 0
  }

  // posição da música que está sendo ouvida agora
  const posicao = useCallback(() => {
    const r = relogio.current
    if (modoRef.current === 'parado') return r.pos
    return r.inicioPos + (ctxRef.current!.currentTime - r.inicioCtx - latencia()) * r.taxa
  }, [])

  const pararFontes = () => {
    for (const f of fontes.current) {
      try {
        f.stop()
      } catch {
        /* já parada */
      }
    }
    fontes.current = []
    agendados.current.clear()
  }

  const salvar = useCallback(async () => {
    const corpo = {
      slug: musica.slug,
      bpm: grade.current.bpm,
      gravadoEm: new Date().toISOString(),
      toques: toques.current.map(({ t, dur, tecla }) => ({
        t: Math.round(t * 1000) / 1000,
        dur: Math.round(dur * 1000) / 1000,
        tecla,
      })),
    }
    try {
      const r = await fetch('/game/gravar/salvar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(corpo),
      })
      if (!r.ok) throw new Error()
      setAviso(`Salvo: ${corpo.toques.length} toques em seed-assets/jogo/${musica.slug}/gravacao.json`)
    } catch {
      setAviso('Não consegui salvar. O servidor de desenvolvimento está rodando?')
    }
  }, [musica.slug])

  const tocar = useCallback(
    async (gravar: boolean) => {
      const ctx = ctxRef.current
      if (!ctx || !buffers.current) return
      await ctx.resume()
      pararFontes()
      const r = relogio.current
      const alvo = r.pos
      const ini = gravar ? Math.max(0, alvo - PREROLL) : alvo
      r.taxa = velocidade
      r.inicioPos = ini
      r.inicioCtx = ctx.currentTime + 0.05
      r.tomadaIni = alvo
      for (const buf of [buffers.current.base, buffers.current.guitarra]) {
        const f = ctx.createBufferSource()
        f.buffer = buf
        f.playbackRate.value = velocidade
        f.connect(ctx.destination)
        f.start(r.inicioCtx, ini)
        fontes.current.push(f)
      }
      if (gravar) {
        historico.current.push(toques.current.map((x) => ({ ...x })))
        abertos.current.clear()
      }
      modoRef.current = gravar ? 'gravando' : 'ouvindo'
      setModo(modoRef.current)
    },
    [velocidade],
  )

  const parar = useCallback(() => {
    if (modoRef.current === 'parado') return
    const pos = posicao()
    const r = relogio.current
    const estavaGravando = modoRef.current === 'gravando'
    pararFontes()
    r.pos = Math.max(0, Math.min(duracao.current, pos))
    if (estavaGravando) {
      for (const [tecla, t] of abertos.current) toques.current.push({ t, dur: pos - t, tecla, novo: true })
      abertos.current.clear()
      // a tomada nova substitui o que existia no mesmo trecho
      toques.current = toques.current
        .filter((x) => x.novo || x.t < r.tomadaIni || x.t > pos)
        .map(({ t, dur, tecla }) => ({ t, dur, tecla }))
        .sort((a, b) => a.t - b.t)
      setQtd(toques.current.length)
      salvar()
    }
    modoRef.current = 'parado'
    setModo('parado')
  }, [posicao, salvar])

  const irPara = useCallback(
    (s: number) => {
      const voltar = modoRef.current === 'ouvindo'
      if (modoRef.current === 'gravando') return
      if (voltar) parar()
      relogio.current.pos = Math.max(0, Math.min(duracao.current - 0.1, s))
      if (voltar) tocar(false)
    },
    [parar, tocar],
  )

  const desfazer = useCallback(() => {
    if (modoRef.current !== 'parado') return
    const anterior = historico.current.pop()
    if (!anterior) return
    toques.current = anterior
    setQtd(anterior.length)
    salvar()
  }, [salvar])

  // ---------- teclado ----------
  useEffect(() => {
    const desce = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'SELECT') return
      const k = e.key.toLowerCase()
      const tecla = TECLAS.indexOf(k)
      if (tecla >= 0) {
        e.preventDefault()
        if (e.repeat || modoRef.current !== 'gravando') return
        const pos = posicao()
        if (pos < relogio.current.tomadaIni) return // ainda no pré-roll
        abertos.current.set(tecla, pos)
        return
      }
      if (e.repeat) return
      if (e.code === 'Space') {
        e.preventDefault()
        if (modoRef.current === 'parado') tocar(false)
        else parar()
      } else if (k === 'r') {
        if (modoRef.current === 'parado') tocar(true)
        else if (modoRef.current === 'gravando') parar()
      } else if (e.key === 'ArrowLeft') {
        irPara(posicao() - (e.shiftKey ? 1 : 5))
      } else if (e.key === 'ArrowRight') {
        irPara(posicao() + (e.shiftKey ? 1 : 5))
      } else if ((e.ctrlKey || e.metaKey) && k === 'z') {
        desfazer()
      } else if (e.key === 'Home') {
        irPara(0)
      }
    }
    const sobe = (e: KeyboardEvent) => {
      const tecla = TECLAS.indexOf(e.key.toLowerCase())
      if (tecla < 0 || modoRef.current !== 'gravando') return
      const t = abertos.current.get(tecla)
      if (t === undefined) return
      abertos.current.delete(tecla)
      toques.current.push({ t, dur: posicao() - t, tecla, novo: true })
      setQtd(toques.current.length)
    }
    window.addEventListener('keydown', desce)
    window.addEventListener('keyup', sobe)
    return () => {
      window.removeEventListener('keydown', desce)
      window.removeEventListener('keyup', sobe)
    }
  }, [posicao, tocar, parar, irPara, desfazer])

  // ---------- cliques de conferência ----------
  const clique = (quando: number, dur: number, tecla: number) => {
    const ctx = ctxRef.current!
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = 'triangle'
    o.frequency.value = 1320 + tecla * 180
    const fim = quando + Math.max(0.05, Math.min(dur, 3) / relogio.current.taxa)
    g.gain.setValueAtTime(0.0001, quando)
    g.gain.exponentialRampToValueAtTime(0.35, quando + 0.004)
    g.gain.exponentialRampToValueAtTime(dur > 0.3 ? 0.08 : 0.0001, quando + 0.05)
    g.gain.setValueAtTime(dur > 0.3 ? 0.08 : 0.0001, fim - 0.01)
    g.gain.exponentialRampToValueAtTime(0.0001, fim)
    o.connect(g).connect(ctx.destination)
    o.start(quando)
    o.stop(fim + 0.02)
  }

  // ---------- desenho ----------
  useEffect(() => {
    let raf = 0
    let ultimoTexto = 0
    const cores = [
      // cores das colunas, da 1ª à 5ª: rosa, vermelho, amarelo, azul, laranja
      cssVar('--color-rose'),
      cssVar('--color-red-bright'),
      cssVar('--color-mustard'),
      cssVar('--accent-text'),
      cssVar('--color-orange'),
    ]
    const creme = cssVar('--color-cream')

    const desenhar = (ms: number) => {
      raf = requestAnimationFrame(desenhar)
      const cv = canvasRef.current
      const cg = geralRef.current
      if (!cv || !cg) return
      const pos = posicao()
      const r = relogio.current

      if (modoRef.current !== 'parado' && pos >= duracao.current) parar()

      // agenda os cliques dos toques gravados que vêm aí
      if (modoRef.current === 'ouvindo' && ouvirRef.current) {
        for (const x of toques.current) {
          if (x.t < pos || x.t > pos + 0.3 || agendados.current.has(x)) continue
          agendados.current.add(x)
          clique(r.inicioCtx + (x.t - r.inicioPos) / r.taxa, x.dur, x.tecla)
        }
      }

      if (ms - ultimoTexto > 100) {
        ultimoTexto = ms
        setTempoTexto(formatar(pos))
      }

      const dpr = Math.min(devicePixelRatio || 1, 2)
      for (const c of [cv, cg]) {
        const w = Math.round(c.clientWidth * dpr)
        const h = Math.round(c.clientHeight * dpr)
        if (c.width !== w || c.height !== h) {
          c.width = w
          c.height = h
        }
      }

      // linha do tempo de perto
      const g = cv.getContext('2d')!
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      const W = cv.clientWidth
      const H = cv.clientHeight
      g.clearRect(0, 0, W, H)
      const t0 = pos - JANELA_ANTES
      const escala = W / (JANELA_ANTES + JANELA_DEPOIS)
      const xDe = (t: number) => (t - t0) * escala
      const meio = H * 0.3

      const p = picos.current
      if (p) {
        g.fillStyle = 'rgba(249,248,237,0.18)'
        for (let x = 0; x < W; x++) {
          const i = Math.floor((t0 + x / escala) * 100)
          const v = i >= 0 && i < p.length ? p[i] : 0
          const a = Math.min(1, v * 1.6) * meio * 0.9
          g.fillRect(x, meio - a, 1, a * 2)
        }
      }

      const { bpm, offset } = grade.current
      const batida = 60 / bpm
      for (let b = Math.ceil((t0 - offset) / batida); offset + b * batida < t0 + W / escala; b++) {
        const x = xDe(offset + b * batida)
        g.fillStyle = b % 4 === 0 ? 'rgba(249,248,237,0.28)' : 'rgba(249,248,237,0.08)'
        g.fillRect(x, 0, 1, H)
      }

      const faixa = (H * 0.38) / 5
      const topo = H * 0.6
      const desenharToque = (t: number, dur: number, tecla: number, novo: boolean, marcado = false) => {
        const x = xDe(t)
        if (x + dur * escala < 0 || x > W) return
        g.fillStyle = cores[tecla]
        g.globalAlpha = novo ? 1 : 0.75
        const y = topo + tecla * faixa
        g.fillRect(x, y + 2, Math.max(4, dur * escala), faixa - 4)
        g.globalAlpha = 1
        if (marcado) {
          g.strokeStyle = creme
          g.lineWidth = 2
          g.strokeRect(x - 1, y + 1, Math.max(4, dur * escala) + 2, faixa - 2)
        }
      }
      const arrastada = arrastoNota.current?.toque
      for (const x of toques.current) desenharToque(x.t, x.dur, x.tecla, !!x.novo, x === arrastada)
      for (const [tecla, t] of abertos.current) desenharToque(t, pos - t, tecla, true)

      g.fillStyle = 'rgba(249,248,237,0.5)'
      g.font = '600 11px sans-serif'
      for (let k = 0; k < 5; k++) g.fillText(TECLAS[k].toUpperCase(), 6, topo + k * faixa + faixa / 2 + 4)

      if (modoRef.current === 'gravando' && r.tomadaIni > t0) {
        g.fillStyle = 'rgba(232,17,47,0.12)'
        g.fillRect(xDe(r.tomadaIni), 0, W, H)
      }
      g.fillStyle = modoRef.current === 'gravando' ? cores[0] : creme
      g.fillRect(xDe(pos) - 1, 0, 2, H)

      // visão geral da música inteira
      const gg = cg.getContext('2d')!
      gg.setTransform(dpr, 0, 0, dpr, 0, 0)
      const GW = cg.clientWidth
      const GH = cg.clientHeight
      gg.clearRect(0, 0, GW, GH)
      gg.fillStyle = 'rgba(249,248,237,0.06)'
      gg.fillRect(0, 0, GW, GH)
      const dur = duracao.current
      gg.fillStyle = cores[0]
      for (const x of toques.current) gg.fillRect((x.t / dur) * GW, GH * 0.25, 1, GH * 0.5)
      // trecho que aparece na linha de perto
      const ja = ((pos - JANELA_ANTES) / dur) * GW
      const jl = ((JANELA_ANTES + JANELA_DEPOIS) / dur) * GW
      gg.fillStyle = 'rgba(249,248,237,0.12)'
      gg.fillRect(ja, 0, jl, GH)
      // agulha com pegador
      const ax = (pos / dur) * GW
      gg.fillStyle = creme
      gg.fillRect(ax - 1, 0, 2, GH)
      gg.beginPath()
      gg.roundRect(ax - 6, GH / 2 - 9, 12, 18, 4)
      gg.fill()
    }
    raf = requestAnimationFrame(desenhar)
    return () => cancelAnimationFrame(raf)
  }, [posicao, parar])

  // ---------- arrastar uma nota para outra tecla ----------
  // a nota só muda de linha (tecla); o tempo dela fica onde foi tocado
  const notaEm = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - r.left
    const y = e.clientY - r.top
    const faixa = (r.height * 0.38) / 5
    const topo = r.height * 0.6
    const linha = Math.floor((y - topo) / faixa)
    if (linha < 0 || linha > 4) return null
    const escala = r.width / (JANELA_ANTES + JANELA_DEPOIS)
    const t0 = relogio.current.pos - JANELA_ANTES
    return (
      toques.current.find((q) => {
        const qx = (q.t - t0) * escala
        return q.tecla === linha && x >= qx - 3 && x <= qx + Math.max(4, q.dur * escala) + 3
      }) ?? null
    )
  }

  const linhaEm = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const faixa = (r.height * 0.38) / 5
    return Math.max(0, Math.min(4, Math.floor((e.clientY - r.top - r.height * 0.6) / faixa)))
  }

  // ---------- arrastar a agulha ----------
  // barra geral: a agulha vai para onde o mouse está; linha de perto: arrasta a
  // música como se puxasse a fita. Se estava ouvindo, pausa e volta ao soltar.
  const arrasto = useRef<{ geral: boolean; x0: number; pos0: number; retomar: boolean } | null>(null)

  const moverAgulha = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const n = arrastoNota.current
    if (n) {
      n.toque.tecla = linhaEm(e)
      return
    }
    const a = arrasto.current
    if (!a) {
      // mostra que dá para pegar a nota
      if (e.currentTarget === canvasRef.current && modoRef.current === 'parado')
        e.currentTarget.style.cursor = notaEm(e) ? 'ns-resize' : ''
      return
    }
    const r = e.currentTarget.getBoundingClientRect()
    const s = a.geral
      ? ((e.clientX - r.left) / r.width) * duracao.current
      : a.pos0 - ((e.clientX - a.x0) / r.width) * (JANELA_ANTES + JANELA_DEPOIS)
    relogio.current.pos = Math.max(0, Math.min(duracao.current - 0.1, s))
  }

  const pegarAgulha = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (modoRef.current === 'gravando' || e.button !== 0) return
    const geral = e.currentTarget === geralRef.current
    if (!geral && modoRef.current === 'parado') {
      const toque = notaEm(e)
      if (toque) {
        e.currentTarget.setPointerCapture(e.pointerId)
        arrastoNota.current = { toque, original: toque.tecla, copia: toques.current.map((x) => ({ ...x })) }
        return
      }
    }
    const retomar = modoRef.current === 'ouvindo'
    if (retomar) parar()
    e.currentTarget.setPointerCapture(e.pointerId)
    arrasto.current = { geral, x0: e.clientX, pos0: relogio.current.pos, retomar }
    moverAgulha(e)
  }

  const soltarAgulha = () => {
    const n = arrastoNota.current
    if (n) {
      arrastoNota.current = null
      if (n.toque.tecla !== n.original) {
        historico.current.push(n.copia)
        salvar()
      }
      return
    }
    const a = arrasto.current
    arrasto.current = null
    if (a?.retomar) tocar(false)
  }

  const limparTudo = () => {
    if (modoRef.current !== 'parado' || !confirm('Apagar todos os toques gravados?')) return
    historico.current.push(toques.current)
    toques.current = []
    setQtd(0)
    salvar()
  }

  return (
    <div className="gravador">
      <header className="gravador__topo">
        <div>
          <span className="eyebrow">Ferramenta interna · gravar mapa</span>
          <h1 className="gravador__titulo">{musica.titulo}</h1>
        </div>
        <div className="gravador__tempo">
          {tempoTexto}
          <small>{qtd} toques</small>
        </div>
      </header>

      <canvas
        ref={canvasRef}
        className="gravador__linha"
        onPointerDown={pegarAgulha}
        onPointerMove={moverAgulha}
        onPointerUp={soltarAgulha}
        onPointerCancel={soltarAgulha}
      />
      <canvas
        ref={geralRef}
        className="gravador__geral"
        onPointerDown={pegarAgulha}
        onPointerMove={moverAgulha}
        onPointerUp={soltarAgulha}
        onPointerCancel={soltarAgulha}
      />

      <div className="gravador__controles">
        <button
          type="button"
          className="btn btn-solid btn-sm"
          disabled={!pronto || modo === 'gravando'}
          onClick={() => (modo === 'ouvindo' ? parar() : tocar(false))}
        >
          {modo === 'ouvindo' ? 'Parar' : 'Ouvir'} <kbd>Espaço</kbd>
        </button>
        <button
          type="button"
          className="btn btn-sm gravador__gravar"
          disabled={!pronto || modo === 'ouvindo'}
          onClick={() => (modo === 'gravando' ? parar() : tocar(true))}
        >
          {modo === 'gravando' ? 'Parar gravação' : 'Gravar daqui'} <kbd>R</kbd>
        </button>
        <button type="button" className="btn btn-sm" disabled={modo !== 'parado'} onClick={desfazer}>
          Desfazer <kbd>Ctrl+Z</kbd>
        </button>
        <label className="gravador__opcao">
          Velocidade
          <select
            value={velocidade}
            disabled={modo !== 'parado'}
            onChange={(e) => setVelocidade(Number(e.target.value))}
          >
            {VELOCIDADES.map((v) => (
              <option key={v} value={v}>
                {Math.round(v * 100)}%
              </option>
            ))}
          </select>
        </label>
        <label className="gravador__opcao">
          <input type="checkbox" checked={ouvirToques} onChange={(e) => setOuvirToques(e.target.checked)} />
          Bipar meus toques ao ouvir
        </label>
        <button type="button" className="btn btn-sm" disabled={modo !== 'parado'} onClick={limparTudo}>
          Apagar tudo
        </button>
      </div>

      <p className="gravador__aviso">{aviso}</p>

      <div className="gravador__ajuda">
        <p>
          <strong>Como gravar:</strong> aperte <kbd>R</kbd>. A música volta {PREROLL}s e começa a gravar a partir do ponto
          marcado (fundo vermelho). Toque <kbd>A</kbd> onde tem nota, <kbd>A</kbd>+<kbd>S</kbd> juntos para acorde de duas
          (A+S+D para três), e segure onde a nota é longa. <kbd>R</kbd> de novo para parar.
        </p>
        <p>
          Gravar de novo um trecho substitui só aquele trecho. Dá para gravar por partes: pare, volte com <kbd>←</kbd>{' '}
          (5s) ou <kbd>Shift</kbd>+<kbd>←</kbd> (1s), ou arraste a agulha (na barra de baixo ou na linha de cima), e grave de novo. Cada parada já salva no
          arquivo. Em velocidade reduzida a música fica mais grave, mas os tempos são gravados certos.
        </p>
        <p>
          Não precisa acertar no milésimo: o atraso do teclado e do som é corrigido depois, e cada toque é encaixado no
          ataque da guitarra mais próximo.
        </p>
        <p>
          Com a música parada, arraste uma nota para cima ou para baixo para trocar a tecla dela. <kbd>Ctrl</kbd>+
          <kbd>Z</kbd> desfaz.
        </p>
      </div>
    </div>
  )
}
