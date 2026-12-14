'use client'

// Ferramenta interna: a gente toca junto com a música marcando onde tem nota
// (A = nota, A+S = acorde, segurar = nota longa). O resultado vai para
// seed-assets/jogo/<slug>/gravacao.json e o montar-mapa.py transforma em mapa.
// Médio e Fácil também podem ser editados (gravacao-medio.json, 4 colunas; gravacao-facil.json,
// 3 colunas); o Difícil é o padrão. A linha do tempo mostra sempre as 5 teclas.

import { useCallback, useEffect, useRef, useState } from 'react'
import { encaixarNaGrade, linhasDeBatida, riscosDaGrade, TECLAS, type Compasso } from './motor'
import type { MusicaJogo } from './JogoRitmo'

type Toque = { t: number; dur: number; tecla: number; novo?: boolean }

const PREROLL = 2 // segundos tocando antes do ponto onde começa a gravação
const JANELA_ANTES = 2.5
const JANELA_DEPOIS = 4.5
const VELOCIDADES = [1, 0.85, 0.7, 0.5]
const LARGURA_MIN = 10 // px de uma nota curta na linha do tempo
// a linha do tempo sempre mostra as 5 teclas do Difícil; Médio e Fácil só editam as primeiras
const FAIXAS = TECLAS.length
// a ferramenta sempre pega o áudio e o mapa do disco, nunca a cópia guardada no navegador
// (o áudio e a grade mudam enquanto a gente acerta os mapas)
const SEM_CACHE: RequestInit = { cache: 'no-store' }
const PONTA = 5 // px da ponta direita que estica a nota
const LONGA = 0.3 // segundos: menos que isso vira nota curta (como no montar-mapa)

// aplica o mesmo deslocamento (tempo e tecla) a um grupo de notas, a partir de onde estavam
function moverGrupo(grupo: { toque: Toque; t: number; tecla: number }[], dTempo: number, dTecla: number) {
  for (const x of grupo) {
    x.toque.t = Math.round((x.t + dTempo) * 1000) / 1000
    x.toque.tecla = x.tecla + dTecla
  }
}

function formatar(s: number) {
  const m = Math.floor(Math.max(0, s) / 60)
  const r = Math.max(0, s) - m * 60
  return `${m}:${r.toFixed(3).padStart(6, '0')}` // minutos:segundos.milésimos
}

function cssVar(nome: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(nome).trim()
}

export type NivelGravador = 'dificil' | 'medio' | 'facil'

export default function GravadorMapa({ musica, nivel = 'dificil' }: { musica: MusicaJogo; nivel?: NivelGravador }) {
  const colunas = { dificil: 5, medio: 4, facil: 3 }[nivel]
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const geralRef = useRef<HTMLCanvasElement>(null)

  // tudo que muda a cada quadro fica em ref; o estado só para o que aparece em texto
  const ctxRef = useRef<AudioContext | null>(null)
  const buffers = useRef<{ base: AudioBuffer; guitarra: AudioBuffer } | null>(null)
  const picos = useRef<Float32Array | null>(null) // volume da guitarra a cada 10 ms
  const grade = useRef<{ bpm: number; offset: number; compassos?: Compasso[] }>({ bpm: 90, offset: 0 })
  const fontes = useRef<AudioBufferSourceNode[]>([])
  const toques = useRef<Toque[]>([])
  const historico = useRef<Toque[][]>([])
  const abertos = useRef(new Map<number, number>())
  const agendados = useRef(new Set<Toque>())
  const relogio = useRef({ inicioCtx: 0, inicioPos: 0, pos: 0, taxa: 1, tomadaIni: 0 })
  // nota(s) sendo editada(s): "mover" (tempo e tecla, todas as selecionadas juntas)
  // ou "esticar" (duração da nota pega pela pontinha)
  const arrastoNota = useRef<{
    toque: Toque
    modo: 'mover' | 'esticar'
    x0: number
    t0: number
    grupo: { toque: Toque; t: number; tecla: number }[]
    original: string
    copia: Toque[]
  } | null>(null)
  const selecionados = useRef(new Set<Toque>())
  const corrigida = useRef(false) // a gravação carregada já está nos tempos corrigidos do mapa
  // retângulo de seleção, em px da linha do tempo
  const caixa = useRef<{ x0: number; y0: number; x1: number; y1: number; somar: boolean; antes: Set<Toque> } | null>(null)

  const [pronto, setPronto] = useState(false)
  const [modo, setModo] = useState<'parado' | 'ouvindo' | 'gravando'>('parado')
  const modoRef = useRef(modo)
  const [velocidade, setVelocidade] = useState(1)
  const [ouvirToques, setOuvirToques] = useState(true)
  // "só a guitarra": a base (bateria, baixo, voz, teclados) vai a zero, na hora, mesmo tocando
  const [soGuitarra, setSoGuitarra] = useState(false)
  // mover nota sem encaixar na grade (trechos em que o guitarrista sai do tempo); Shift faz o mesmo
  const [livre, setLivre] = useState(false)
  // grade de 32 avos na música toda (senão, 16 avos e os 32 avos só onde o mapa pede)
  const [fina, setFina] = useState(true)
  const finaRef = useRef(fina)
  // mudanças ainda não salvas (salvar é no botão ou no Ctrl+S)
  const [pendente, setPendente] = useState(false)
  // no Médio e no Fácil, as notas do Difícil aparecem apagadinhas, só para comparar
  const referencia = useRef<Toque[]>([])
  const ganhoBase = useRef<GainNode | null>(null)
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
  useEffect(() => {
    finaRef.current = fina
  }, [fina])
  // fechar ou recarregar a aba com mudanças não salvas: o navegador pergunta antes
  useEffect(() => {
    if (!pendente) return
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault()
    addEventListener('beforeunload', avisar)
    return () => removeEventListener('beforeunload', avisar)
  }, [pendente])

  // ---------- carregar ----------
  useEffect(() => {
    const ctx = new AudioContext({ latencyHint: 'interactive' })
    ctxRef.current = ctx
    let vivo = true
    ;(async () => {
      const [ab, ag, mapa, salvo] = await Promise.all([
        fetch(musica.base, SEM_CACHE).then((r) => r.arrayBuffer()),
        fetch(musica.guitarra, SEM_CACHE).then((r) => r.arrayBuffer()),
        fetch(musica.mapa, SEM_CACHE).then((r) => r.json()),
        fetch(`/game/gravar/salvar?slug=${musica.slug}&nivel=${nivel}`).then((r) => r.json()),
      ])
      if (nivel !== 'dificil') {
        const dificil = await fetch(`/game/gravar/salvar?slug=${musica.slug}&nivel=dificil`).then((r) => r.json())
        referencia.current = dificil?.toques ?? []
      }
      const [base, guitarra] = await Promise.all([ctx.decodeAudioData(ab), ctx.decodeAudioData(ag)])
      if (!vivo) return
      buffers.current = { base, guitarra }
      duracao.current = base.duration
      grade.current = { bpm: mapa.bpm, offset: mapa.offset, compassos: mapa.compassos }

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
        corrigida.current = !!salvo.corrigida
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
      // o ganho é do contexto que fechou: o próximo contexto cria o dele
      ganhoBase.current = null
    }
  }, [musica, nivel])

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
      nivel,
      bpm: grade.current.bpm,
      // gravação que já está nos tempos do mapa continua marcada assim (o montar-mapa não corrige de novo)
      ...(corrigida.current && { corrigida: true }),
      gravadoEm: new Date().toISOString(),
      toques: toques.current.map(({ t, dur, tecla }) => ({
        t: Math.round(t * 1000) / 1000,
        dur: Math.round(dur * 1000) / 1000,
        tecla,
      })),
    }
    setAviso('Salvando e montando o mapa do jogo…')
    try {
      const r = await fetch('/game/gravar/salvar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(corpo),
      })
      if (!r.ok) throw new Error()
      const { mapa } = await r.json()
      setAviso(
        mapa?.ok
          ? `Salvo: ${corpo.toques.length} toques, e o mapa do jogo já foi montado.`
          : `Salvo: ${corpo.toques.length} toques, mas o mapa do jogo não foi montado (${mapa?.erro ?? 'erro desconhecido'}).`,
      )
      setPendente(false)
    } catch {
      setAviso('Não consegui salvar. O servidor de desenvolvimento está rodando?')
    }
  }, [musica.slug, nivel])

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
      if (!ganhoBase.current) {
        ganhoBase.current = ctx.createGain()
        ganhoBase.current.connect(ctx.destination)
      }
      ganhoBase.current.gain.value = soGuitarra ? 0 : 1
      for (const buf of [buffers.current.base, buffers.current.guitarra]) {
        const f = ctx.createBufferSource()
        f.buffer = buf
        f.playbackRate.value = velocidade
        f.connect(buf === buffers.current.base ? ganhoBase.current : ctx.destination)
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
    [velocidade, soGuitarra],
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
      setPendente(true)
    }
    modoRef.current = 'parado'
    setModo('parado')
  }, [posicao])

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
    selecionados.current = new Set()
    setQtd(anterior.length)
    setPendente(true)
  }, [])

  // ---------- teclado ----------
  useEffect(() => {
    const desce = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'SELECT') return
      const k = e.key.toLowerCase()
      const tecla = TECLAS.indexOf(k)
      if (tecla >= 0 && tecla < colunas) {
        e.preventDefault()
        if (e.repeat || modoRef.current !== 'gravando') return
        const pos = posicao()
        if (pos < relogio.current.tomadaIni) return // ainda no pré-roll
        abertos.current.set(tecla, pos)
        return
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && modoRef.current === 'parado') {
        const sel = selecionados.current
        if (!sel.size) return
        e.preventDefault()
        historico.current.push(toques.current.map((x) => ({ ...x })))
        toques.current = toques.current.filter((x) => !sel.has(x))
        selecionados.current = new Set()
        setQtd(toques.current.length)
        setPendente(true)
        return
      }
      if (e.key === 'Escape') {
        selecionados.current = new Set()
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
        e.preventDefault() // Alt+← também é o "voltar" do navegador
        irPara(posicao() - (e.altKey ? 0.1 : e.shiftKey ? 1 : 5))
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        irPara(posicao() + (e.altKey ? 0.1 : e.shiftKey ? 1 : 5))
      } else if ((e.ctrlKey || e.metaKey) && k === 'z') {
        desfazer()
      } else if ((e.ctrlKey || e.metaKey) && k === 's') {
        e.preventDefault()
        if (modoRef.current === 'parado') salvar()
      } else if (e.key === 'Home') {
        irPara(0)
      }
    }
    const sobe = (e: KeyboardEvent) => {
      const tecla = TECLAS.indexOf(e.key.toLowerCase())
      if (tecla < 0 || tecla >= colunas || modoRef.current !== 'gravando') return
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
  }, [posicao, tocar, parar, irPara, desfazer, salvar, colunas])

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

      if (ms - ultimoTexto > 30) {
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

      // grade onde as notas encaixam (16 avos; 32 avos onde o mapa pede), bem fraca;
      // os riscos somem se ficarem apertados demais
      g.fillStyle = 'rgba(249,248,237,0.12)'
      let anterior = -Infinity
      for (const t of riscosDaGrade(grade.current, t0, t0 + W / escala, finaRef.current)) {
        const x = xDe(t)
        if (x - anterior >= 4) g.fillRect(x, 0, 1, H)
        anterior = x
      }
      for (const linha of linhasDeBatida(grade.current, t0, t0 + W / escala)) {
        const x = xDe(linha.t)
        g.fillStyle = linha.forte ? 'rgba(249,248,237,0.5)' : 'rgba(249,248,237,0.26)'
        g.fillRect(x, 0, 1, H)
      }

      const faixa = (H * 0.38) / FAIXAS
      const topo = H * 0.6
      const desenharToque = (t: number, dur: number, tecla: number, novo: boolean, marcado = false) => {
        const x = xDe(t)
        if (x + dur * escala < 0 || x > W) return
        g.fillStyle = cores[tecla]
        g.globalAlpha = novo ? 1 : 0.75
        const y = topo + tecla * faixa
        g.fillRect(x, y + 2, Math.max(LARGURA_MIN, dur * escala), faixa - 4)
        g.globalAlpha = 1
        if (marcado) {
          g.strokeStyle = creme
          g.lineWidth = 2
          g.strokeRect(x - 1, y + 1, Math.max(LARGURA_MIN, dur * escala) + 2, faixa - 2)
        }
      }
      const arrastada = arrastoNota.current?.toque
      // notas do Difícil: cor apagada por baixo das notas do nível...
      const visiveis = referencia.current.filter((x) => xDe(x.t) + x.dur * escala >= 0 && xDe(x.t) <= W)
      g.globalAlpha = 0.18
      for (const x of visiveis) {
        g.fillStyle = cores[x.tecla]
        g.fillRect(xDe(x.t), topo + x.tecla * faixa + 2, Math.max(LARGURA_MIN, x.dur * escala), faixa - 4)
      }
      g.globalAlpha = 1
      for (const x of toques.current)
        desenharToque(x.t, x.dur, x.tecla, !!x.novo, x === arrastada || selecionados.current.has(x))
      // ...e o contorno branco delas por cima, por fora da nota: aparece mesmo quando o nível
      // tem nota no mesmo lugar
      g.strokeStyle = '#fff'
      g.lineWidth = 1
      g.globalAlpha = 0.4
      for (const x of visiveis) {
        const [xr, y] = [Math.round(xDe(x.t)), Math.round(topo + x.tecla * faixa + 2)]
        const w = Math.round(Math.max(LARGURA_MIN, x.dur * escala))
        g.strokeRect(xr - 1.5, y - 1.5, w + 3, Math.round(faixa - 4) + 3)
      }
      g.globalAlpha = 1
      const cx = caixa.current
      if (cx) {
        g.fillStyle = 'rgba(249,248,237,0.08)'
        g.strokeStyle = creme
        g.lineWidth = 1
        const [bx, by] = [Math.min(cx.x0, cx.x1), Math.min(cx.y0, cx.y1)]
        g.fillRect(bx, by, Math.abs(cx.x1 - cx.x0), Math.abs(cx.y1 - cx.y0))
        g.strokeRect(bx + 0.5, by + 0.5, Math.abs(cx.x1 - cx.x0), Math.abs(cx.y1 - cx.y0))
      }
      for (const [tecla, t] of abertos.current) desenharToque(t, pos - t, tecla, true)

      g.fillStyle = 'rgba(249,248,237,0.5)'
      g.font = '600 11px sans-serif'
      for (let k = 0; k < FAIXAS; k++) {
        // tecla que o nível não tem: só mostra o Difícil, não aceita nota
        g.globalAlpha = k < colunas ? 1 : 0.35
        g.fillText(TECLAS[k].toUpperCase(), 6, topo + k * faixa + faixa / 2 + 4)
      }
      g.globalAlpha = 1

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
  }, [posicao, parar, colunas])

  // ---------- editar uma nota arrastando ----------
  // pelo corpo: move no tempo (para os lados) e troca de tecla (para cima/baixo);
  // pela pontinha direita: estica ou encolhe. Encaixa na grade; com Shift, livre.
  const escalaDe = (r: DOMRect) => r.width / (JANELA_ANTES + JANELA_DEPOIS)

  const notaEm = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - r.left
    const y = e.clientY - r.top
    const faixa = (r.height * 0.38) / FAIXAS
    const topo = r.height * 0.6
    const linha = Math.floor((y - topo) / faixa)
    if (linha < 0 || linha > colunas - 1) return null
    const escala = escalaDe(r)
    const t0 = relogio.current.pos - JANELA_ANTES
    for (const q of toques.current) {
      if (q.tecla !== linha) continue
      const qx = (q.t - t0) * escala
      const fim = qx + Math.max(LARGURA_MIN, q.dur * escala)
      if (x < qx - 2 || x > fim + 3) continue
      return { toque: q, ponta: x >= fim - PONTA }
    }
    return null
  }

  const encaixar = (t: number, livre: boolean) => {
    if (livre) return t
    // na grade do mapa (16 avos; 32 avos onde ele pede): nota fora dela aparece colada nas
    // linhas de batida (com Shift, livre)
    return encaixarNaGrade(grade.current, t, fina)
  }

  const linhaEm = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const faixa = (r.height * 0.38) / FAIXAS
    return Math.max(0, Math.min(colunas - 1, Math.floor((e.clientY - r.top - r.height * 0.6) / faixa)))
  }

  // ---------- arrastar a agulha ----------
  // barra geral: a agulha vai para onde o mouse está; linha de perto: arrasta a
  // música como se puxasse a fita. Se estava ouvindo, pausa e volta ao soltar.
  const arrasto = useRef<{ geral: boolean; x0: number; pos0: number; retomar: boolean } | null>(null)

  const moverAgulha = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const n = arrastoNota.current
    if (n) {
      const dt = (e.clientX - n.x0) / escalaDe(e.currentTarget.getBoundingClientRect())
      if (n.modo === 'mover') {
        const pega = n.grupo.find((x) => x.toque === n.toque)!
        const dTempo = encaixar(n.t0 + dt, livre || e.shiftKey) - n.t0
        const dTecla = linhaEm(e) - pega.tecla
        // o grupo não sai da tela: limita o deslocamento pela nota mais de cima/baixo/esquerda
        const menorT = Math.min(...n.grupo.map((x) => x.t))
        const menorK = Math.min(...n.grupo.map((x) => x.tecla))
        const maiorK = Math.max(...n.grupo.map((x) => x.tecla))
        const dt2 = Math.max(dTempo, -menorT)
        const dk = Math.max(-menorK, Math.min(colunas - 1 - maiorK, dTecla))
        moverGrupo(n.grupo, dt2, dk)
      } else {
        const fimTempo = encaixar(n.t0 + dt, livre || e.shiftKey)
        const dur = fimTempo - n.toque.t
        n.toque.dur = dur < LONGA ? 0 : Math.round(dur * 1000) / 1000
      }
      return
    }
    const cx = caixa.current
    if (cx) {
      const r = e.currentTarget.getBoundingClientRect()
      cx.x1 = e.clientX - r.left
      cx.y1 = e.clientY - r.top
      const escala = escalaDe(r)
      const t0 = relogio.current.pos - JANELA_ANTES
      const faixa = (r.height * 0.38) / FAIXAS
      const topo = r.height * 0.6
      const [xa, xb] = [Math.min(cx.x0, cx.x1), Math.max(cx.x0, cx.x1)]
      const [ya, yb] = [Math.min(cx.y0, cx.y1), Math.max(cx.y0, cx.y1)]
      const dentro = toques.current.filter((q) => {
        const qx = (q.t - t0) * escala
        const qy = topo + q.tecla * faixa
        return qx + Math.max(LARGURA_MIN, q.dur * escala) >= xa && qx <= xb && qy + faixa >= ya && qy <= yb
      })
      selecionados.current = new Set([...(cx.somar ? cx.antes : []), ...dentro])
      return
    }
    const a = arrasto.current
    if (!a) {
      // mostra o que dá para fazer com a nota embaixo do mouse
      if (e.currentTarget === canvasRef.current && modoRef.current === 'parado') {
        const achou = notaEm(e)
        e.currentTarget.style.cursor = achou ? (achou.ponta ? 'ew-resize' : 'move') : ''
      }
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
      const achou = notaEm(e)
      const somar = e.ctrlKey || e.metaKey
      if (achou) {
        const { toque, ponta } = achou
        const sel = selecionados.current
        if (somar) {
          // Ctrl+clique: põe ou tira a nota da seleção, sem arrastar
          if (sel.has(toque)) sel.delete(toque)
          else sel.add(toque)
          return
        }
        if (!sel.has(toque)) selecionados.current = new Set([toque])
        e.currentTarget.setPointerCapture(e.pointerId)
        const grupo = ponta ? [toque] : [...selecionados.current]
        arrastoNota.current = {
          toque,
          modo: ponta ? 'esticar' : 'mover',
          x0: e.clientX,
          t0: ponta ? toque.t + Math.max(toque.dur, 0) : toque.t,
          grupo: grupo.map((x) => ({ toque: x, t: x.t, tecla: x.tecla })),
          original: JSON.stringify(grupo.map((x) => [x.t, x.dur, x.tecla])),
          copia: toques.current.map((x) => ({ ...x })),
        }
        return
      }
      // espaço vazio na área das notas: retângulo de seleção (em cima, na onda, continua puxando a música)
      const r = e.currentTarget.getBoundingClientRect()
      const y = e.clientY - r.top
      if (y >= r.height * 0.6 - 4) {
        e.currentTarget.setPointerCapture(e.pointerId)
        const x = e.clientX - r.left
        caixa.current = { x0: x, y0: y, x1: x, y1: y, somar, antes: new Set(selecionados.current) }
        if (!somar) selecionados.current = new Set()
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
    if (caixa.current) {
      caixa.current = null
      return
    }
    const n = arrastoNota.current
    if (n) {
      arrastoNota.current = null
      if (JSON.stringify(n.grupo.map((x) => [x.toque.t, x.toque.dur, x.toque.tecla])) !== n.original) {
        historico.current.push(n.copia)
        toques.current.sort((a, b) => a.t - b.t)
        setPendente(true)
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
    setPendente(true)
  }

  return (
    <div className="gravador">
      <header className="gravador__topo">
        <div>
          <span className="eyebrow">Ferramenta interna · gravar mapa</span>
          <h1 className="gravador__titulo">
            {musica.titulo} · {{ dificil: 'Difícil', medio: 'Médio', facil: 'Fácil' }[nivel]}
          </h1>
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
        <button
          type="button"
          className={`btn btn-sm${pendente ? ' btn-solid' : ''}`}
          disabled={modo !== 'parado' || !pendente}
          onClick={salvar}
        >
          {pendente ? 'Salvar' : 'Salvo'} <kbd>Ctrl+S</kbd>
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
        <label className="gravador__opcao">
          <input
            type="checkbox"
            checked={soGuitarra}
            onChange={(e) => {
              setSoGuitarra(e.target.checked)
              if (ganhoBase.current) ganhoBase.current.gain.value = e.target.checked ? 0 : 1
            }}
          />
          Só a guitarra
        </label>
        <label className="gravador__opcao">
          <input type="checkbox" checked={livre} onChange={(e) => setLivre(e.target.checked)} />
          Mover livre (fora da grade)
        </label>
        <label className="gravador__opcao">
          <input type="checkbox" checked={fina} onChange={(e) => setFina(e.target.checked)} />
          Grade de 32 avos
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
          (5s), <kbd>Shift</kbd>+<kbd>←</kbd> (1s) ou <kbd>Alt</kbd>+<kbd>←</kbd> (0,1s), ou arraste a agulha (na barra de baixo ou na linha de cima), e grave de novo. Nada vai para o arquivo
          até apertar <strong>Salvar</strong> (ou <kbd>Ctrl</kbd>+<kbd>S</kbd>). Em velocidade reduzida a música fica mais grave, mas os tempos são gravados certos.
        </p>
        <p>
          Não precisa acertar no milésimo: o atraso do teclado e do som é corrigido depois, e cada toque é encaixado no
          ataque da guitarra mais próximo.
        </p>
        <p>
          Com a música parada, arraste uma nota: para os lados muda o tempo, para cima ou para baixo troca a
          tecla. Pela pontinha direita, estica ou encolhe (vira nota longa). Encaixa nos riscos da grade; segure{' '}
          <kbd>Shift</kbd> para mover livre. Para selecionar várias, arraste um retângulo no espaço vazio entre as
          notas ou use <kbd>Ctrl</kbd>+clique; arrastar uma selecionada leva todas juntas. <kbd>Delete</kbd> apaga as
          selecionadas, <kbd>Esc</kbd> tira a seleção e <kbd>Ctrl</kbd>+<kbd>Z</kbd> desfaz.
        </p>
      </div>
    </div>
  )
}
