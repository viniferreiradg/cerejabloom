// Motor do jogo de ritmo: áudio (Web Audio), regras e desenho no canvas.
// O relógio é sempre o do AudioContext — o da tela vai se descolando da música.

import { modoEntrada, usarEntrada } from './entrada'
import { liberarAudio } from './sons'

export type Nivel = 'facil' | 'medio' | 'dificil'

export type MapaNivel = { colunas: number; notas: [number, number, number][] }
export type Mapa = { bpm: number; offset: number; duracao: number; niveis: Record<Nivel, MapaNivel> }

export type Resultado = {
  pontos: number
  precisao: number
  conceito: string
  maiorCombo: number
  perfeitos: number
  bons: number
  ok: number
  erros: number
  total: number
}

type Nota = {
  t: number
  col: number
  dur: number
  estado: 'pendente' | 'acertou' | 'errou'
  segurando: boolean
}

type Particula = { x: number; y: number; vx: number; vy: number; vida: number; cor: string; rot: number; r: number }
type Aviso = { texto: string; cor: string; vida: number; col: number }

const ANTECEDENCIA = 3 // segundos de contagem antes da música
const JANELA = 0.13 // tolerância máxima para acertar, em segundos
const PERFEITO = 0.045
const BOM = 0.09
const FESTA = 3 // segundos de "YOU ROCK!!" antes da tela de pontuação
const ALTURA_VIRTUAL = 250 // altura da pista em pixels de console
const VISIVEL: Record<Nivel, number> = { facil: 2.1, medio: 1.7, dificil: 1.35 }
export const TECLAS = ['a', 's', 'd', 'f', 'g']

// controle (mapeamento padrão do navegador): L2, L1, R1, R2 e o botão de baixo
// (X no PlayStation, A no Xbox, B na Nintendo) = colunas A S D F G
export const BOTOES_CONTROLE = [6, 4, 5, 7, 0]
export const NOMES_CONTROLE = ['L2', 'L1', 'R1', 'R2', 'X']
const BOTAO_START = 9

const MARCOS = [50, 100, 200, 300] // sequências sem errar que ganham comemoração no meio da tela
const SEQUENCIA_GRANDE = 50 // perder uma sequência a partir daqui faz a tela tremer
const TEMPO_MARCO = 1.6 // segundos na tela
const TEMPO_TREMOR = 0.35

function cssVar(nome: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(nome).trim()
}

const SONS_ERRO = [1, 2, 3, 4, 5, 6].map((n) => `/jogo/erros/erro-${n}.mp3`)

// fontes de videogame antigo não têm letras acentuadas (como nos jogos da época)
export function semAcento(texto: string) {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '')
}

export class MotorJogo {
  private ctx: AudioContext
  private base: AudioBuffer | null = null
  private guitarra: AudioBuffer | null = null
  private fontes: AudioBufferSourceNode[] = []
  private ganhoGuitarra: GainNode
  private ganhoSom: GainNode
  private sonsErro: AudioBuffer[] = []
  private ultimoErro = -1

  private canvas: HTMLCanvasElement
  private g: CanvasRenderingContext2D
  // camada em resolução cheia por cima da pista pixelada: flores e rastros das notas
  // ficam com desenho suave (no celular, em pixel, ficavam pequenas e serrilhadas demais)
  private suave: HTMLCanvasElement
  // camada de cima de todas, também em pixel: os textos (placar, avisos, marcos, YOU ROCK!!)
  // ficam por cima das flores e dos rastros
  private topo: HTMLCanvasElement
  private gt: CanvasRenderingContext2D
  private gs: CanvasRenderingContext2D
  private W = 0
  private H = 0
  private raf = 0
  private ultimoQuadro = 0

  private mapa: Mapa | null = null
  private fim: number | null = null // segundo da música em que a partida acaba
  private festa: number | null = null // momento em que começou o "YOU ROCK!!"
  private ganhoBase: GainNode | null = null
  private nivel: Nivel = 'medio'
  // a pista tem sempre 5 colunas; nos níveis mais fáceis as notas só usam as primeiras
  private readonly colunas = 5
  private notas: Nota[] = []
  private primeiraPendente = 0
  private inicio = 0
  private rodando = false
  private pausado = false
  private ajuste = 0 // ms, calibração do jogador

  private pressionadas: boolean[] = []
  private ponteiros = new Map<number, number>()
  private particulas: Particula[] = []
  private avisos: Aviso[] = []
  private brilho: number[] = []

  private pontos = 0
  private combo = 0
  private maiorCombo = 0
  private perfeitos = 0
  private bons = 0
  private oks = 0
  private erros = 0

  private cores: string[] = []
  private corCreme = '#fff'
  private fonteTexto = 'sans-serif'
  private corEscura = '#000'
  private escala = 2 // pixels da tela por pixel do jogo
  private sprites = new Map<string, HTMLCanvasElement>()

  onFim: (r: Resultado) => void = () => {}
  onPausa: (pausado: boolean) => void = () => {}

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas
    this.g = canvas.getContext('2d')!
    this.suave = document.createElement('canvas')
    this.suave.className = 'jogo__palco jogo__palco--suave'
    this.suave.setAttribute('aria-hidden', 'true')
    canvas.after(this.suave)
    this.gs = this.suave.getContext('2d')!
    this.topo = document.createElement('canvas')
    this.topo.className = 'jogo__palco jogo__palco--topo'
    this.topo.setAttribute('aria-hidden', 'true')
    this.suave.after(this.topo)
    this.gt = this.topo.getContext('2d')!
    liberarAudio()
    this.ctx = new AudioContext({ latencyHint: 'interactive' })
    this.ganhoGuitarra = this.ctx.createGain()
    this.ganhoGuitarra.connect(this.ctx.destination)
    this.ganhoSom = this.ctx.createGain()
    this.ganhoSom.gain.value = 0.8
    this.ganhoSom.connect(this.ctx.destination)

    this.lerTema()
    this.redimensionar()
    window.addEventListener('resize', this.redimensionar)
    window.addEventListener('keydown', this.teclaDesce)
    window.addEventListener('keyup', this.teclaSobe)
    document.addEventListener('visibilitychange', this.aoEsconder)
    canvas.addEventListener('pointerdown', this.toqueDesce)
    canvas.addEventListener('pointerup', this.toqueSobe)
    canvas.addEventListener('pointercancel', this.toqueSobe)
    this.raf = requestAnimationFrame(this.quadro)
  }

  // `fim`: segundo da música em que a partida acaba (sem ele, vai até o fim do áudio)
  async carregar(urlBase: string, urlGuitarra: string, urlMapa: string, fim?: number) {
    this.fim = fim ?? null
    const baixar = async (url: string) => {
      const r = await fetch(url)
      if (!r.ok) throw new Error(`Falha ao baixar ${url}`)
      return r
    }
    const [b, gt, m] = await Promise.all([baixar(urlBase), baixar(urlGuitarra), baixar(urlMapa)])
    const [ab, ag, mapa] = await Promise.all([b.arrayBuffer(), gt.arrayBuffer(), m.json()])
    ;[this.base, this.guitarra] = await Promise.all([this.ctx.decodeAudioData(ab), this.ctx.decodeAudioData(ag)])
    this.mapa = mapa
    // sons de erro: se algum falhar, o jogo segue sem ele
    const sons = await Promise.all(
      SONS_ERRO.map((url) =>
        fetch(url)
          .then((r) => r.arrayBuffer())
          .then((a) => this.ctx.decodeAudioData(a))
          .catch(() => null),
      ),
    )
    this.sonsErro = sons.filter((s): s is AudioBuffer => s !== null)
  }

  destruir() {
    this.pararFontes()
    cancelAnimationFrame(this.raf)
    window.removeEventListener('resize', this.redimensionar)
    window.removeEventListener('keydown', this.teclaDesce)
    window.removeEventListener('keyup', this.teclaSobe)
    document.removeEventListener('visibilitychange', this.aoEsconder)
    this.canvas.removeEventListener('pointerdown', this.toqueDesce)
    this.canvas.removeEventListener('pointerup', this.toqueSobe)
    this.canvas.removeEventListener('pointercancel', this.toqueSobe)
    this.suave.remove()
    this.topo.remove()
    this.ctx.close()
  }

  async iniciar(nivel: Nivel, ajusteMs: number) {
    if (!this.mapa || !this.base || !this.guitarra) return
    liberarAudio()
    await this.ctx.resume()
    this.pararFontes()
    this.nivel = nivel
    this.ajuste = ajusteMs
    const dados = this.mapa.niveis[nivel]
    this.notas = dados.notas.map(([t, col, dur]) => ({ t, col, dur, estado: 'pendente', segurando: false }))
    this.primeiraPendente = 0
    this.pressionadas = new Array(this.colunas).fill(false)
    this.brilho = new Array(this.colunas).fill(0)
    this.ponteiros.clear()
    this.particulas = []
    this.avisos = []
    this.pontos = this.combo = this.maiorCombo = 0
    this.perfeitos = this.bons = this.oks = this.erros = 0
    this.festa = null
    this.marco = null
    this.tremor = -1
    this.lerTema()

    this.inicio = this.ctx.currentTime + ANTECEDENCIA
    this.ganhoGuitarra.gain.cancelScheduledValues(0)
    this.ganhoGuitarra.gain.value = 1
    const fb = this.ctx.createBufferSource()
    fb.buffer = this.base
    this.ganhoBase = this.ctx.createGain()
    this.ganhoBase.gain.value = 0.9
    fb.connect(this.ganhoBase).connect(this.ctx.destination)
    const fg = this.ctx.createBufferSource()
    fg.buffer = this.guitarra
    fg.connect(this.ganhoGuitarra)
    fb.start(this.inicio)
    fg.start(this.inicio)
    this.fontes = [fb, fg]
    this.rodando = true
    this.pausado = false
  }

  pausar() {
    if (!this.rodando || this.pausado || this.festa !== null) return
    this.pausado = true
    this.ctx.suspend()
    this.pressionadas.fill(false)
    this.onPausa(true)
  }

  async continuar() {
    if (!this.pausado) return
    await this.ctx.resume()
    this.pausado = false
    this.onPausa(false)
  }

  sair() {
    this.tremor = -1
    this.canvas.style.transform = this.suave.style.transform = this.topo.style.transform = ''
    this.rodando = false
    this.pausado = false
    this.pararFontes()
    this.ctx.resume()
  }

  // ---------- tempo ----------

  // para o clipe do fundo acompanhar: posição da música e se está tocando
  situacao() {
    return { t: this.agora(), rodando: this.rodando, pausado: this.pausado }
  }

  private latencia() {
    const saida = this.ctx.outputLatency || this.ctx.baseLatency || 0
    return saida + this.ajuste / 1000
  }

  // posição da música que o jogador está ouvindo agora
  private agora() {
    return this.ctx.currentTime - this.inicio - this.latencia()
  }

  private pararFontes() {
    for (const f of this.fontes) {
      try {
        f.stop()
      } catch {
        /* já parada */
      }
      f.disconnect()
    }
    this.fontes = []
  }

  // ---------- regras ----------

  private multiplicador() {
    return Math.min(4, 1 + Math.floor(this.combo / 10))
  }

  private guitarraLigada(ligada: boolean) {
    const g = this.ganhoGuitarra.gain
    g.cancelScheduledValues(this.ctx.currentTime)
    g.setTargetAtTime(ligada ? 1 : 0, this.ctx.currentTime, ligada ? 0.005 : 0.03)
  }

  private marco: { valor: number; desde: number } | null = null
  private tremor = -1 // quando começou a tremida (performance.now), ou -1

  private quebrarCombo() {
    // perdeu uma sequência grande: tremidinha na tela e um som grave curto
    if (this.combo >= SEQUENCIA_GRANDE && this.festa === null) {
      this.tremor = performance.now()
      this.somPerda()
    }
    this.combo = 0
    this.guitarraLigada(false)
  }

  private pressionar(col: number) {
    if (!this.rodando || this.pausado || this.festa !== null || col < 0 || col >= this.colunas) return
    this.pressionadas[col] = true
    const t = this.agora()
    let alvo: Nota | null = null
    for (let i = this.primeiraPendente; i < this.notas.length; i++) {
      const n = this.notas[i]
      if (n.t > t + JANELA) break
      if (n.estado === 'pendente' && n.col === col && Math.abs(n.t - t) <= JANELA) {
        alvo = n
        break
      }
    }
    if (!alvo) {
      // palhetada no vazio: som de erro e combo quebrado
      this.somErro()
      if (this.combo > 0) this.avisar('Errou', this.cores[col], col)
      this.quebrarCombo()
      return
    }
    const dt = Math.abs(alvo.t - t)
    alvo.estado = 'acertou'
    let base: number
    if (dt <= PERFEITO) {
      this.perfeitos++
      base = 100
      this.avisar('Perfeito!', this.corCreme, col)
    } else if (dt <= BOM) {
      this.bons++
      base = 70
      this.avisar('Bom', this.cores[col], col)
    } else {
      this.oks++
      base = 40
      this.avisar('Quase', this.cores[col], col)
    }
    this.combo++
    this.maiorCombo = Math.max(this.maiorCombo, this.combo)
    if (MARCOS.includes(this.combo)) this.comemorarMarco()
    this.pontos += base * this.multiplicador()
    if (alvo.dur > 0) alvo.segurando = true
    this.guitarraLigada(true)
    this.brilho[col] = 1
    this.explodir(col)
  }

  private soltar(col: number) {
    if (col < 0 || col >= this.colunas) return
    this.pressionadas[col] = false
    if (!this.rodando || this.pausado) return
    const t = this.agora()
    for (const n of this.notas) {
      if (n.col === col && n.segurando) {
        n.segurando = false
        if (t < n.t + n.dur - 0.12) this.guitarraLigada(false)
      }
    }
  }

  private atualizar(dt: number) {
    if (!this.rodando || this.pausado || !this.mapa) return
    const t = this.agora()

    while (this.primeiraPendente < this.notas.length) {
      const n = this.notas[this.primeiraPendente]
      if (n.estado === 'pendente' && n.t < t - JANELA) {
        n.estado = 'errou'
        this.erros++
        this.quebrarCombo()
      } else if (n.estado === 'pendente') {
        break
      }
      this.primeiraPendente++
    }

    for (const n of this.notas) {
      if (!n.segurando) continue
      if (t >= n.t + n.dur) {
        n.segurando = false
      } else {
        this.pontos += dt * 60 * this.multiplicador()
        this.brilho[n.col] = Math.max(this.brilho[n.col], 0.6)
        if (Math.random() < dt * 20) this.explodir(n.col, 1)
      }
    }

    if (this.festa === null && t > this.duracaoJogo()) this.comemorar(t)
    if (this.festa !== null && t - this.festa > FESTA) this.terminar()
  }

  private duracaoJogo() {
    return this.fim ?? (this.mapa?.duracao ?? 0) + 0.6
  }

  // fim da música: "YOU ROCK!!", explosão, a música vai sumindo e depois vem a pontuação
  private comemorar(t: number) {
    this.festa = t
    this.pressionadas.fill(false)
    for (const n of this.notas) n.segurando = false
    const agora = this.ctx.currentTime
    for (const ganho of [this.ganhoGuitarra.gain, this.ganhoBase?.gain]) {
      if (!ganho) continue
      ganho.cancelScheduledValues(agora)
      ganho.setValueAtTime(ganho.value, agora)
      ganho.linearRampToValueAtTime(0, agora + FESTA)
    }
    this.somExplosao()
    for (let i = 0; i < 60; i++) {
      const ang = Math.random() * Math.PI * 2
      const v = 40 + Math.random() * 140
      this.particulas.push({
        x: this.W / 2,
        y: this.H * 0.42,
        vx: Math.cos(ang) * v,
        vy: Math.sin(ang) * v - 40,
        vida: 1 + Math.random() * 1.2,
        cor: this.cores[i % this.cores.length],
        rot: 0,
        r: Math.random() < 0.5 ? 2 : 3,
      })
    }
  }

  private terminar() {
    this.tremor = -1
    this.canvas.style.transform = this.suave.style.transform = this.topo.style.transform = ''
    this.rodando = false
    this.festa = null
    this.pararFontes()
    const total = this.notas.length
    const precisao = total ? (this.perfeitos + this.bons * 0.75 + this.oks * 0.45) / total : 0
    const conceito =
      precisao >= 0.95 ? 'S' : precisao >= 0.85 ? 'A' : precisao >= 0.7 ? 'B' : precisao >= 0.5 ? 'C' : 'D'
    this.onFim({
      pontos: Math.round(this.pontos),
      precisao,
      conceito,
      maiorCombo: this.maiorCombo,
      perfeitos: this.perfeitos,
      bons: this.bons,
      ok: this.oks,
      erros: this.erros,
      total,
    })
  }

  // ---------- marcos de sequência ----------

  private comemorarMarco() {
    this.marco = { valor: this.combo, desde: performance.now() }
    for (let i = 0; i < 30; i++) {
      const ang = Math.random() * Math.PI * 2
      const v = 30 + Math.random() * 90
      this.particulas.push({
        x: this.W / 2,
        y: this.H * 0.3,
        vx: Math.cos(ang) * v,
        vy: Math.sin(ang) * v - 30,
        vida: 0.8 + Math.random() * 0.6,
        cor: this.cores[i % this.cores.length],
        rot: 0,
        r: 2,
      })
    }
  }

  // "50 NOTAS SEGUIDAS!" no meio da tela: aparece com as pétalas e some piscando
  private desenharMarco() {
    if (!this.marco) return
    const passou = (performance.now() - this.marco.desde) / 1000
    if (passou > TEMPO_MARCO) {
      this.marco = null
      return
    }
    if (passou > TEMPO_MARCO - 0.4 && Math.floor(passou * 12) % 2) return // pisca antes de sumir
    const cor = this.cores[Math.floor(passou * 10) % this.cores.length]
    const linhas = [`${this.marco.valor} NOTAS`, 'SEGUIDAS!']
    const tamanho = 8 // o mesmo tamanho dos avisos (Perfeito!, Bom...), nítido na fonte pixel
    linhas.forEach((texto, i) => {
      const y = Math.round(this.H * 0.26 + i * (tamanho + 4))
      this.textoPixel(texto, this.W / 2, y, tamanho, i ? this.corCreme : cor, 'center')
    })
  }

  // tremidinha nos dois canvas (pista em pixel e camada suave)
  private aplicarTremor() {
    if (this.tremor < 0) return
    const passou = (performance.now() - this.tremor) / 1000
    if (passou > TEMPO_TREMOR) {
      this.tremor = -1
      this.canvas.style.transform = this.suave.style.transform = this.topo.style.transform = ''
      return
    }
    const forca = 6 * (1 - passou / TEMPO_TREMOR)
    const deslocar = `translate(${Math.round((Math.random() - 0.5) * forca * 2)}px, ${Math.round((Math.random() - 0.5) * forca)}px)`
    this.canvas.style.transform = this.suave.style.transform = this.topo.style.transform = deslocar
  }

  // som de "perdeu": grave, curto e caindo
  private somPerda() {
    const c = this.ctx
    const t = c.currentTime
    const o = c.createOscillator()
    o.type = 'square'
    o.frequency.setValueAtTime(140, t)
    o.frequency.exponentialRampToValueAtTime(45, t + 0.28)
    const g = c.createGain()
    g.gain.setValueAtTime(0.35, t)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.3)
    const filtro = c.createBiquadFilter()
    filtro.type = 'lowpass'
    filtro.frequency.value = 900
    o.connect(filtro).connect(g).connect(this.ganhoSom)
    o.start(t)
    o.stop(t + 0.32)
  }

  // ---------- som de explosão ----------

  private somExplosao() {
    const c = this.ctx
    const t = c.currentTime
    const dur = 1.6
    // ruído com amostras repetidas: soa granulado como nos consoles
    const n = Math.floor(c.sampleRate * dur)
    const buf = c.createBuffer(1, n, c.sampleRate)
    const d = buf.getChannelData(0)
    let v = 0
    for (let i = 0; i < n; i++) {
      if (i % 24 === 0) v = Math.random() * 2 - 1
      d[i] = v
    }
    const ruido = c.createBufferSource()
    ruido.buffer = buf
    const filtro = c.createBiquadFilter()
    filtro.type = 'lowpass'
    filtro.frequency.setValueAtTime(4000, t)
    filtro.frequency.exponentialRampToValueAtTime(120, t + dur)
    const gr = c.createGain()
    gr.gain.setValueAtTime(0.9, t)
    gr.gain.exponentialRampToValueAtTime(0.001, t + dur)
    ruido.connect(filtro).connect(gr).connect(this.ganhoSom)
    ruido.start(t)

    const boom = c.createOscillator()
    boom.type = 'square'
    boom.frequency.setValueAtTime(110, t)
    boom.frequency.exponentialRampToValueAtTime(30, t + 0.7)
    const gb = c.createGain()
    gb.gain.setValueAtTime(0.5, t)
    gb.gain.exponentialRampToValueAtTime(0.001, t + 0.8)
    boom.connect(gb).connect(this.ganhoSom)
    boom.start(t)
    boom.stop(t + 0.8)
  }

  // ---------- som de erro ----------

  // um dos sons de erro, sorteado, sem repetir o anterior
  private somErro() {
    const n = this.sonsErro.length
    if (!n) return
    let i = Math.floor(Math.random() * n)
    if (n > 1 && i === this.ultimoErro) i = (i + 1 + Math.floor(Math.random() * (n - 1))) % n
    this.ultimoErro = i
    const f = this.ctx.createBufferSource()
    f.buffer = this.sonsErro[i]
    f.connect(this.ganhoSom)
    f.start()
  }

  // ---------- entrada ----------

  private teclaDesce = (e: KeyboardEvent) => {
    if (e.key === 'Escape' || e.key.toLowerCase() === 'p') {
      if (this.pausado) this.continuar()
      else this.pausar()
      return
    }
    const col = TECLAS.indexOf(e.key.toLowerCase())
    if (col < 0 || col >= this.colunas || !this.rodando) return
    e.preventDefault()
    if (e.repeat) return
    this.pressionar(col)
  }

  private teclaSobe = (e: KeyboardEvent) => {
    const col = TECLAS.indexOf(e.key.toLowerCase())
    if (col >= 0) this.soltar(col)
  }

  private colunaNoX(x: number) {
    const { esquerda, larguraColuna } = this.geometria()
    return Math.max(0, Math.min(this.colunas - 1, Math.floor((x - esquerda) / larguraColuna)))
  }

  private toqueDesce = (e: PointerEvent) => {
    if (!this.rodando || this.pausado) return
    e.preventDefault()
    const r = this.canvas.getBoundingClientRect()
    const col = this.colunaNoX((e.clientX - r.left) / this.escala)
    this.ponteiros.set(e.pointerId, col)
    this.pressionar(col)
  }

  private toqueSobe = (e: PointerEvent) => {
    const col = this.ponteiros.get(e.pointerId)
    if (col === undefined) return
    this.ponteiros.delete(e.pointerId)
    this.soltar(col)
  }

  private aoEsconder = () => {
    if (document.hidden) this.pausar()
  }

  // ---------- desenho ----------

  private texto(t: string) {
    return semAcento(t)
  }

  private lerTema() {
    const paleta = [
      // cores das colunas, da 1ª à 5ª: rosa, vermelho, amarelo, azul, laranja
      cssVar('--color-rose'),
      cssVar('--color-red-bright'),
      cssVar('--color-mustard'),
      cssVar('--accent-text'),
      cssVar('--color-orange'),
    ]
    this.cores = paleta
    this.corCreme = cssVar('--color-cream')
    // fonte de videogame quando a página tem (--font-pixel); senão, as da marca
    const css = getComputedStyle(this.canvas)
    const pixel = css.getPropertyValue('--font-pixel').trim()
    this.fonteTexto = pixel || css.getPropertyValue('--font-body').trim() || 'sans-serif'
    this.corEscura = cssVar('--color-black')
  }

  // A pista é desenhada numa resolução baixa (uns 250 px de altura, como num console de
  // 16 bits) e ampliada sem suavizar. Círculos, flores e retas são montados pixel a pixel.
  private redimensionar = () => {
    const r = this.canvas.getBoundingClientRect()
    this.escala = Math.max(2, Math.round(r.height / ALTURA_VIRTUAL))
    this.W = Math.ceil(r.width / this.escala)
    this.H = Math.ceil(r.height / this.escala)
    this.canvas.width = this.W
    this.canvas.height = this.H
    this.g.imageSmoothingEnabled = false
    this.topo.width = this.W
    this.topo.height = this.H
    this.gt.imageSmoothingEnabled = false
    // a camada suave usa as mesmas coordenadas do jogo, só que em resolução cheia
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    this.suave.width = Math.round(r.width * dpr)
    this.suave.height = Math.round(r.height * dpr)
    this.gs.setTransform(this.escala * dpr, 0, 0, this.escala * dpr, 0, 0)
  }

  private geometria() {
    const largura = Math.min(this.W * 0.94, this.colunas * 44)
    const larguraColuna = largura / this.colunas
    return {
      largura,
      larguraColuna,
      esquerda: this.W / 2 - largura / 2,
      linhaY: Math.round(this.H * 0.8),
      fugaY: Math.round(this.H * 0.04),
    }
  }

  // d = segundos à frente da linha de acerto -> escala de perspectiva e Y na tela
  private projetar(d: number) {
    const { linhaY, fugaY } = this.geometria()
    const k = 3 / VISIVEL[this.nivel]
    const s = 1 / (1 + Math.max(d, -0.3) * k)
    return { s, y: linhaY - (linhaY - fugaY) * (1 - s) }
  }

  // inverso de projetar: escala de perspectiva numa linha da tela
  private escalaNoY(y: number) {
    const { linhaY, fugaY } = this.geometria()
    return 1 - (linhaY - y) / (linhaY - fugaY)
  }

  private xColuna(col: number, s: number) {
    const { larguraColuna } = this.geometria()
    return this.W / 2 + (col - (this.colunas - 1) / 2) * larguraColuna * s
  }

  // ---------- controle ----------

  private controleAntes: boolean[] = []
  private startAntes = false

  // lido a cada quadro: aperto e soltura de cada botão viram as mesmas ações do teclado
  private lerControle() {
    const pads = navigator.getGamepads?.() ?? []
    const agora = new Array(this.colunas).fill(false)
    let start = false
    for (const p of pads) {
      if (!p) continue
      // qualquer botão ou alavanca mexida: a pessoa está de controle
      if (p.buttons.some((b) => b.pressed) || p.axes.some((a) => Math.abs(a) > 0.6)) usarEntrada('controle')
      BOTOES_CONTROLE.forEach((b, c) => {
        const botao = p.buttons[b]
        if (botao && (botao.pressed || botao.value > 0.4)) agora[c] = true // gatilhos são analógicos
      })
      if (p.buttons[BOTAO_START]?.pressed) start = true
    }
    agora.forEach((apertado, c) => {
      if (apertado && !this.controleAntes[c]) this.pressionar(c)
      else if (!apertado && this.controleAntes[c]) this.soltar(c)
    })
    this.controleAntes = agora
    if (start && !this.startAntes && this.rodando) {
      if (this.pausado) this.continuar()
      else this.pausar()
    }
    this.startAntes = start
  }

  private quadro = (ms: number) => {
    this.lerControle()
    const dt = Math.min(0.05, (ms - (this.ultimoQuadro || ms)) / 1000)
    this.ultimoQuadro = ms
    this.atualizar(dt)
    this.desenhar(dt)
    this.raf = requestAnimationFrame(this.quadro)
  }

  // ---------- sprites gerados pixel a pixel (guardados por tamanho/cor) ----------

  private sprite(chave: string, lado: number, pintar: (x: number, y: number) => string | null) {
    let c = this.sprites.get(chave)
    if (c) return c
    c = document.createElement('canvas')
    c.width = c.height = lado
    const g = c.getContext('2d')!
    for (let y = 0; y < lado; y++) {
      for (let x = 0; x < lado; x++) {
        const cor = pintar(x, y)
        if (!cor) continue
        g.fillStyle = cor
        g.fillRect(x, y, 1, 1)
      }
    }
    this.sprites.set(chave, c)
    return c
  }

  // disco (ou anel, com `espessura`) de raio r
  private disco(r: number, cor: string, espessura = 0) {
    return this.sprite(`disco:${r}:${cor}:${espessura}`, r * 2, (x, y) => {
      const d = Math.hypot(x + 0.5 - r, y + 0.5 - r)
      if (d > r) return null
      if (espessura && d <= r - espessura) return null
      return cor
    })
  }

  private carimbar(img: HTMLCanvasElement, x: number, y: number) {
    this.g.drawImage(img, Math.round(x - img.width / 2), Math.round(y - img.height / 2))
  }

  // transparência em degraus, como nos consoles
  private alfa(a: number) {
    return Math.round(Math.max(0, Math.min(1, a)) * 4) / 4
  }

  // ---------- quadro do jogo ----------

  private desenhar(dt: number) {
    const g = this.g
    g.clearRect(0, 0, this.W, this.H)
    this.gs.clearRect(0, 0, this.W, this.H)
    this.gt.clearRect(0, 0, this.W, this.H)
    if (!this.rodando && !this.pausado) return
    const t = this.agora()
    const vis = VISIVEL[this.nivel]
    const { larguraColuna } = this.geometria()
    const meia = (larguraColuna * this.colunas) / 2
    const y0 = Math.round(this.projetar(vis).y)
    const y1 = Math.round(this.projetar(-0.3).y)

    // pista: uma linha de pixels por vez, clareando em faixas até perto
    for (let y = y0; y <= y1; y++) {
      const s = this.escalaNoY(y)
      const faixa = Math.floor(((y - y0) / (y1 - y0 || 1)) * 4)
      g.fillStyle = `rgba(255,255,255,${0.015 + faixa * 0.018})`
      const w = Math.round(meia * s)
      g.fillRect(Math.round(this.W / 2) - w, y, w * 2, 1)
      // divisórias das colunas: um pixel por linha
      for (let c = 0; c <= this.colunas; c++) {
        const borda = c === 0 || c === this.colunas
        g.fillStyle = borda ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.12)'
        g.fillRect(Math.round(this.W / 2 + (c - this.colunas / 2) * larguraColuna * s), y, 1, 1)
      }
    }

    // linhas de batida
    if (this.mapa) {
      const batida = 60 / this.mapa.bpm
      const primeira = Math.ceil((t - 0.3 - this.mapa.offset) / batida)
      for (let b = primeira; ; b++) {
        const d = this.mapa.offset + b * batida - t
        if (d > vis) break
        const { s, y } = this.projetar(d)
        const forte = b % 4 === 0
        // uma linha por batida e uma mais forte por compasso (os degraus de alfa são de 0,25)
        const surge = Math.min(1, (vis - d) / 0.4)
        g.fillStyle = `rgba(255,255,255,${Math.max(0.25, this.alfa((forte ? 0.5 : 0.25) * surge))})`
        if (surge < 0.3) continue
        const w = Math.round(meia * s)
        g.fillRect(Math.round(this.W / 2) - w, Math.round(y), w * 2, forte && s > 0.5 ? 2 : 1)
      }
    }

    // alvos na linha de acerto
    const linha = this.projetar(0)
    const rAlvo = Math.max(4, Math.round(larguraColuna * 0.34))
    for (let c = 0; c < this.colunas; c++) {
      this.brilho[c] = Math.max(0, this.brilho[c] - dt * 4)
      const x = this.xColuna(c, 1)
      const aceso = this.pressionadas[c] ? 0.5 : 0
      g.globalAlpha = this.alfa(0.25 + aceso + this.brilho[c] * 0.5)
      this.carimbar(this.disco(rAlvo + (this.brilho[c] > 0.5 ? 1 : 0), this.cores[c]), x, linha.y)
      g.globalAlpha = 1
      this.carimbar(this.disco(rAlvo, this.cores[c], 2), x, linha.y)
      const modo = modoEntrada()
      if (modo !== 'toque') {
        const rotulo = modo === 'controle' ? NOMES_CONTROLE[c] : TECLAS[c].toUpperCase()
        g.globalAlpha = 0.75
        this.textoPixel(rotulo, x, linha.y + rAlvo + 5, 8, this.corCreme, 'center')
        g.globalAlpha = 1
      }
    }

    // notas (de trás para frente, para as de perto ficarem por cima)
    for (let i = this.notas.length - 1; i >= this.primeiraPendente - 40 && i >= 0; i--) {
      const n = this.notas[i]
      const d = n.t - t
      if (d > vis) continue
      if (n.dur > 0 && (n.estado !== 'acertou' || n.segurando) && n.t + n.dur > t - 0.3) {
        this.desenharCauda(n, t, vis)
      }
      if (n.estado === 'acertou' || d < -0.3 || this.festa !== null) continue
      const { s, y } = this.projetar(d)
      const fade = Math.min(1, (vis - d) / 0.35)
      this.gs.globalAlpha = n.estado === 'errou' ? 0.3 * fade : fade
      this.flor(this.xColuna(n.col, s), y, larguraColuna * 0.36 * s, this.cores[n.col], n.t * 1.7)
      this.gs.globalAlpha = 1
    }

    this.desenharParticulas(dt)
    this.desenharAvisos(dt, linha.y, rAlvo)
    this.desenharPlacar(t)
    this.desenharMarco()
    this.aplicarTremor()
    if (this.festa !== null) this.desenharFesta(t - this.festa)
  }

  // "YOU ROCK!!": clarão, tremida e letras trocando de cor
  private desenharFesta(passou: number) {
    const g = this.gt // o clarão cobre tudo, inclusive as flores
    if (passou < 0.2) {
      g.fillStyle = this.corCreme
      g.globalAlpha = this.alfa(1 - passou / 0.2)
      g.fillRect(0, 0, this.W, this.H)
      g.globalAlpha = 1
    }
    const tremor = passou < 0.6 ? Math.round((Math.random() - 0.5) * 6) : 0
    const cor = this.cores[Math.floor(passou * 10) % this.cores.length]
    // cada letra da fonte pixel ocupa a largura do tamanho: numa linha se couber,
    // senão em duas ("YOU" / "ROCK!!"), sempre no maior tamanho que cabe na tela
    const cabe = (letras: number, t: number) => letras * t + 8 <= this.W
    const umaLinha = [32, 16].find((t) => cabe(10, t))
    const linhas = umaLinha ? ['YOU ROCK!!'] : ['YOU', 'ROCK!!']
    const tamanho = umaLinha ?? [32, 16, 8].find((t) => cabe(6, t)) ?? 8
    const alto = linhas.length * tamanho + (linhas.length - 1) * 6
    linhas.forEach((texto, i) => {
      const y = Math.round(this.H * 0.42 - alto / 2 + i * (tamanho + 6))
      this.textoPixel(texto, this.W / 2 + tremor, y + tremor, tamanho, cor, 'center')
    })
  }

  // nota longa: faixa que afina com a perspectiva; brilha enquanto está sendo segurada
  private desenharCauda(n: Nota, t: number, vis: number) {
    const g = this.gs
    const ini = Math.max(n.segurando ? 0 : n.t - t, -0.3)
    const fim = Math.min(n.t + n.dur - t, vis)
    if (fim <= ini) return
    const a = this.projetar(ini)
    const b = this.projetar(fim)
    const { larguraColuna } = this.geometria()
    const w = larguraColuna * 0.1
    g.save()
    g.globalAlpha = n.estado === 'errou' ? 0.2 : n.segurando ? 0.95 : 0.6
    g.fillStyle = this.cores[n.col]
    if (n.segurando) {
      g.shadowColor = this.cores[n.col]
      g.shadowBlur = 18
    }
    g.beginPath()
    g.moveTo(this.xColuna(n.col, a.s) - w * a.s, a.y)
    g.lineTo(this.xColuna(n.col, a.s) + w * a.s, a.y)
    g.lineTo(this.xColuna(n.col, b.s) + w * b.s, b.y)
    g.lineTo(this.xColuna(n.col, b.s) - w * b.s, b.y)
    g.closePath()
    g.fill()
    g.restore()
  }

  // flor de cerejeira: 5 pétalas com a pontinha recortada
  private flor(x: number, y: number, r: number, cor: string, giro: number) {
    const g = this.gs
    g.save()
    g.translate(x, y)
    g.rotate(giro)
    g.fillStyle = cor
    for (let i = 0; i < 5; i++) {
      g.rotate((Math.PI * 2) / 5)
      g.beginPath()
      g.moveTo(0, 0)
      g.bezierCurveTo(-r * 0.62, -r * 0.35, -r * 0.5, -r * 0.98, -r * 0.14, -r)
      g.lineTo(0, -r * 0.84)
      g.lineTo(r * 0.14, -r)
      g.bezierCurveTo(r * 0.5, -r * 0.98, r * 0.62, -r * 0.35, 0, 0)
      g.fill()
    }
    g.fillStyle = this.corCreme
    g.beginPath()
    g.arc(0, 0, r * 0.2, 0, Math.PI * 2)
    g.fill()
    g.restore()
  }

  private explodir(col: number, qtd = 9) {
    const { y } = this.projetar(0)
    const x = this.xColuna(col, 1)
    for (let i = 0; i < qtd; i++) {
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * 2.4
      const v = 50 + Math.random() * 90
      this.particulas.push({
        x,
        y,
        vx: Math.cos(ang) * v,
        vy: Math.sin(ang) * v,
        vida: 0.7 + Math.random() * 0.4,
        cor: Math.random() < 0.35 ? this.corCreme : this.cores[col],
        rot: 0,
        r: Math.random() < 0.5 ? 1 : 2,
      })
    }
  }

  // pétalas: quadradinhos de 1 ou 2 pixels caindo
  private desenharParticulas(dt: number) {
    const g = this.g
    for (const p of this.particulas) {
      p.vida -= dt
      p.vy += 180 * dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      g.globalAlpha = this.alfa(p.vida * 1.6)
      g.fillStyle = p.cor
      g.fillRect(Math.round(p.x), Math.round(p.y), p.r, p.r)
    }
    g.globalAlpha = 1
    this.particulas = this.particulas.filter((p) => p.vida > 0)
  }

  private avisar(texto: string, cor: string, col: number) {
    this.avisos = this.avisos.filter((a) => a.col !== col)
    this.avisos.push({ texto, cor, vida: 0.55, col })
  }

  private desenharAvisos(dt: number, linhaY: number, rAlvo: number) {
    for (const a of this.avisos) {
      a.vida -= dt
      const subida = Math.round((0.55 - a.vida) * 24)
      this.g.globalAlpha = this.alfa(a.vida * 3)
      this.textoPixel(this.texto(a.texto), this.xColuna(a.col, 1), linhaY - rAlvo - 12 - subida, 8, a.cor, 'center')
    }
    this.g.globalAlpha = 1
    this.avisos = this.avisos.filter((a) => a.vida > 0)
  }

  // texto na fonte pixel, em coordenada inteira e tamanho múltiplo de 8 (fica nítido), com sombra
  private textoPixel(texto: string, x: number, y: number, tamanho: number, cor: string, alinhar: CanvasTextAlign) {
    // vai na camada de cima, com a mesma transparência que estiver valendo na pista
    const g = this.gt
    g.globalAlpha = this.g.globalAlpha
    g.font = `${tamanho}px ${this.fonteTexto}`
    g.textAlign = alinhar
    g.textBaseline = 'top'
    g.fillStyle = this.corEscura
    g.fillText(texto, Math.round(x) + 1, Math.round(y) + 1)
    g.fillStyle = cor
    g.fillText(texto, Math.round(x), Math.round(y))
  }

  private desenharPlacar(t: number) {
    const g = this.g
    const pad = 6
    const dur = this.duracaoJogo() || 1

    // progresso da música
    g.fillStyle = 'rgba(255,255,255,0.15)'
    g.fillRect(0, 0, this.W, 2)
    g.fillStyle = this.cores[0]
    g.fillRect(0, 0, Math.round(this.W * Math.max(0, Math.min(1, t / dur))), 2)

    const grande = this.W < 260 ? 8 : 16
    this.textoPixel(Math.round(this.pontos).toLocaleString('pt-BR'), pad, pad + 2, grande, this.corCreme, 'left')

    const mult = this.multiplicador()
    const corMult = mult > 1 ? this.cores[Math.min(mult, this.colunas) - 1] : this.corCreme
    this.textoPixel(`x${mult}`, this.W - pad, pad + 2, grande, corMult, 'right')
    if (this.combo > 1) {
      g.globalAlpha = 0.75
      this.textoPixel(this.texto(`${this.combo} em sequência`), this.W - pad, pad + grande + 6, 8, this.corCreme, 'right')
      g.globalAlpha = 1
    }

    // barrinha do multiplicador (10 acertos por nível), em blocos
    if (mult < 4) {
      const blocos = this.combo % 10
      for (let i = 0; i < 10; i++) {
        g.fillStyle = i < blocos ? this.corCreme : 'rgba(255,255,255,0.15)'
        g.fillRect(this.W - pad - (10 - i) * 4, pad + grande + 18, 3, 3)
      }
    }

    if (t < 0) {
      const n = Math.ceil(-t)
      const frac = -t - Math.floor(-t)
      g.globalAlpha = this.alfa(frac * 2)
      this.textoPixel(String(n), this.W / 2, Math.round(this.H * 0.36), 32, this.corCreme, 'center')
      g.globalAlpha = 1
    }
  }
}
