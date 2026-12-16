// Motor do jogo de ritmo: áudio (Web Audio), regras e desenho no canvas.
// O relógio é sempre o do AudioContext — o da tela vai se descolando da música.

import { modoEntrada, usarEntrada } from './entrada'
import { liberarAudio } from './sons'

export type Nivel = 'facil' | 'medio' | 'dificil'

export type MapaNivel = { colunas: number; notas: [number, number, number][] }
// mudança de compasso no meio da música: a partir de `t`, uma batida a cada `batida` segundos,
// `tempos` batidas por compasso e `divisao` riscos de grade por batida, onde as notas encaixam
// (ex.: o 6/8 do fim de Mar de Mármara: 3 dezesseis-avos por batida, ou 6 com 32 avos)
export type Compasso = { t: number; batida: number; tempos: number; divisao?: number }
export type Mapa = {
  bpm: number
  offset: number
  duracao: number
  compassos?: Compasso[]
  niveis: Record<Nivel, MapaNivel>
}

type Trecho = { t: number; fim: number; origem: number; batida: number; tempos: number; divisao: number }
type Grade = Pick<Mapa, 'bpm' | 'offset' | 'compassos'>

// a música em trechos de compasso fixo; o primeiro é o 4/4 do bpm, com 16 avos
function trechos(mapa: Grade): Trecho[] {
  const lista: Trecho[] = [{ t: -Infinity, fim: Infinity, origem: mapa.offset, batida: 60 / mapa.bpm, tempos: 4, divisao: 4 }]
  for (const c of mapa.compassos ?? []) {
    lista[lista.length - 1].fim = c.t
    lista.push({ ...c, fim: Infinity, origem: c.t, divisao: c.divisao ?? 4 })
  }
  return lista
}

// tempos de `passo` em `passo` dentro de cada trecho, entre `de` e `ate`
function marcas(mapa: Grade, de: number, ate: number, passo: (tr: Trecho) => number) {
  const saida: { t: number; k: number; tr: Trecho }[] = []
  for (const tr of trechos(mapa)) {
    const p = passo(tr)
    const fim = Math.min(ate, tr.fim)
    for (let k = Math.ceil((Math.max(de, tr.t) - tr.origem) / p - 1e-6); ; k++) {
      const t = tr.origem + k * p
      if (t >= fim - 1e-6) break
      saida.push({ t, k, tr })
    }
  }
  return saida
}

// linhas de batida entre `de` e `ate` (segundos); `forte` = cabeça do compasso
export function linhasDeBatida(mapa: Grade, de: number, ate: number) {
  return marcas(mapa, de, ate, (tr) => tr.batida).map(({ t, k, tr }) => ({
    t,
    forte: ((k % tr.tempos) + tr.tempos) % tr.tempos === 0,
  }))
}

// distância entre riscos da grade; `fina`: 32 avos em toda a música
const passoDaGrade = (mapa: Grade, tr: Trecho, fina: boolean) =>
  fina ? Math.min(tr.batida / tr.divisao, 60 / mapa.bpm / 8) : tr.batida / tr.divisao

// riscos da grade (onde as notas encaixam) entre `de` e `ate`
export function riscosDaGrade(mapa: Grade, de: number, ate: number, fina = false) {
  return marcas(mapa, de, ate, (tr) => passoDaGrade(mapa, tr, fina)).map((m) => m.t)
}

// o risco da grade mais perto de `t`
export function encaixarNaGrade(mapa: Grade, t: number, fina = false) {
  const tr = trechos(mapa).find((x) => t < x.fim) ?? trechos(mapa)[0]
  const passo = passoDaGrade(mapa, tr, fina)
  return tr.origem + Math.round((t - tr.origem) / passo) * passo
}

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
  completa?: boolean // nota longa segurada até o fim
}

// ---------- tutorial ----------
// Etapas do "como jogar", na própria pista, sem a música: só avança quando a pessoa acerta.
export type EtapaTreino = 'encaixe' | 'colunas' | 'longa' | 'acorde'
export type EstadoTreino = { etapa: EtapaTreino; indice: number; total: number; repetindo: boolean }

const COLUNAS_DO_NIVEL: Record<Nivel, number> = { facil: 3, medio: 4, dificil: 5 }
const VISIVEL_TREINO = 2.6 // as flores descem mais devagar no tutorial
// notinha de cada coluna no tutorial (Lá, Dó, Mi, Sol, Lá, o dedilhado da música, uma oitava acima)
const NOTAS_TREINO = [57, 60, 64, 67, 69].map((m) => 440 * 2 ** ((m + 12 - 69) / 12))

export function etapasTreino(nivel: Nivel): EtapaTreino[] {
  return nivel === 'facil' ? ['encaixe', 'colunas', 'longa'] : ['encaixe', 'colunas', 'longa', 'acorde']
}

type Particula = { x: number; y: number; vx: number; vy: number; vida: number; cor: string; rot: number; r: number }
type Aviso = { texto: string; cor: string; vida: number; col: number }

// contagem "1 2 3 4" no andamento da música: as quatro batidas antes da primeira nota, que cai
// no "1" seguinte (não aparece). Cada número tem uma baqueta; o arquivo começa a soar 37 ms depois do início.
const SOM_BAQUETA = '/jogo/contagem/baqueta.mp3'
const SOM_MARCO = '/jogo/marcos/aplausos.mp3' // toca junto com o "50 NOTAS SEGUIDAS!"
const ATAQUE_BAQUETA = 0.037
const ESPERA_CONTAGEM = 2 // segundos de pista vazia antes do "1"
const ESPERA_RETOMADA = 0.5 // ao sair da pausa: segundos de jogo parado antes do "1"
// ajuste de atraso: depois do 1 2 3 4, flores na coluna A, uma por batida, cada uma com um tique;
// o atraso é a mediana de quanto os apertos chegam depois (ou antes) do tique
const AJUSTE_BPM = 90
const AJUSTE_NOTAS = 10
const AJUSTE_MINIMO = 5 // apertos que contam para dar um resultado
const AJUSTE_ALCANCE = 0.45 // segundos em volta da flor em que o aperto conta
export const AJUSTE_LIMITES = [-250, 400] as const // ms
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
const SOM_YOU_ROCK = '/jogo/final/you-rock.mp3' // toca junto com o "YOU ROCK!!" no fim da música
// o "YOU ROCK!" desenhado em duas peças do mesmo tamanho, alinhadas (feitas com o pxl), para chegarem separadas
const ARTE_YOU = '/jogo/final/you-rock-you.png'
const ARTE_ROCK = '/jogo/final/you-rock-rock.png'

// Download que desiste se ficar PARADO (sem chegar nenhum pedaço) por `LIMITE_PARADO`: com a
// internet caindo no meio, o fetch esperaria para sempre e o "Carregando" não sairia da tela.
// Internet lenta não cai aqui, porque cada pedaço que chega zera a espera.
const LIMITE_PARADO = 20000
async function baixar(url: string, aoReceber?: (recebidos: number, total: number) => void) {
  const parar = new AbortController()
  let espera = setTimeout(() => parar.abort(), LIMITE_PARADO)
  const mexeu = () => {
    clearTimeout(espera)
    espera = setTimeout(() => parar.abort(), LIMITE_PARADO)
  }
  try {
    const r = await fetch(url, { signal: parar.signal })
    if (!r.ok) throw new Error(`Falha ao baixar ${url}`)
    const total = Number(r.headers.get('Content-Length')) || 0
    if (!r.body) return await r.arrayBuffer()
    const leitor = r.body.getReader()
    const pedacos: Uint8Array[] = []
    let recebidos = 0
    for (;;) {
      mexeu()
      const { done, value } = await leitor.read()
      if (done) break
      pedacos.push(value)
      recebidos += value.length
      aoReceber?.(recebidos, total)
    }
    const tudo = new Uint8Array(recebidos)
    let pos = 0
    for (const p of pedacos) {
      tudo.set(p, pos)
      pos += p.length
    }
    return tudo.buffer
  } finally {
    clearTimeout(espera)
  }
}

// para os extras (sons e artes): se não vier a tempo, o jogo segue sem eles
const ouNada = <T,>(p: Promise<T>, ms = LIMITE_PARADO) =>
  Promise.race([p.catch(() => null), new Promise<null>((ok) => setTimeout(() => ok(null), ms))])

// A CDN da hospedagem troca PNG por WebP com perda quando o navegador aceita WebP, e isso
// borra a pixel art e muda as cores. Pedindo só PNG, ela entrega o arquivo original.
// `no-cache` porque a resposta não diz que varia com o Accept: sem isso o navegador podia
// devolver o WebP que já tinha guardado.
const pngs = new Map<string, Promise<string>>()
const pngsProntos = new Map<string, string>()
export function urlPng(src: string) {
  let p = pngs.get(src)
  if (!p) {
    p = fetch(src, { headers: { Accept: 'image/png' }, cache: 'no-cache' })
      .then((r) => (r.ok ? r.blob() : Promise.reject(r.status)))
      .then((b) => URL.createObjectURL(b))
      .catch(() => src)
      .then((url) => {
        pngsProntos.set(src, url)
        return url
      })
    pngs.set(src, p)
  }
  return p
}
// o endereço já carregado, se tiver (para o primeiro quadro já sair com o original)
export function pngPronto(src: string) {
  return pngsProntos.get(src)
}
export function carregarPng(src: string) {
  return urlPng(src).then(
    (url) =>
      new Promise<HTMLImageElement>((ok, erro) => {
        const img = new Image()
        img.onload = () => ok(img)
        img.onerror = erro
        img.src = url
      }),
  )
}

// fontes de videogame antigo não têm letras acentuadas (como nos jogos da época)
export function semAcento(texto: string) {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '')
}

export class MotorJogo {
  private ctx!: AudioContext
  // o celular apagou a tela (ou uma ligação tomou o som): o contexto de áudio pode nunca mais
  // voltar, e é ele o relógio do jogo. No próximo toque ele é trocado por um novo.
  private dormiu = false
  private posicaoPausa = 0 // onde a música estava ao pausar (segundos)
  private base: AudioBuffer | null = null
  private guitarra: AudioBuffer | null = null
  private fontes: AudioScheduledSourceNode[] = []
  private ganhoGuitarra!: GainNode
  private ganhoSom!: GainNode
  private sonsErro: AudioBuffer[] = []
  private somYouRock: AudioBuffer | null = null
  private somBaqueta: AudioBuffer | null = null
  private somMarco: AudioBuffer | null = null
  private contagem: number[] = [] // segundos da música das batidas "1 2 3 4" (vazio no tutorial)
  private batidaContagem = 0 // duração de uma batida da contagem (segundos)
  // ajuste de atraso em andamento: quanto cada aperto chegou depois da flor (segundos)
  private calibrando: { desvios: number[] } | null = null
  private arteYou: HTMLImageElement | null = null
  private arteRock: HTMLImageElement | null = null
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
  private cargas = 0 // conta as chamadas de carregar, para a mais nova ganhar
  private festa: number | null = null // momento em que começou o "YOU ROCK!!"
  private atalhoFim = false // código secreto: encerra a música agora (só para teste)
  private ganhoBase: GainNode | null = null
  private nivel: Nivel = 'medio'
  // a pista tem sempre 5 colunas; nos níveis mais fáceis as notas só usam as primeiras
  private readonly colunas = 5
  private notas: Nota[] = []
  private primeiraPendente = 0
  private inicio = 0
  private rodando = false
  private pausado = false
  // saindo da pausa: a pista fica parada, conta 1 2 3 4 e a música volta de onde parou em `musica`
  // (tudo em segundos do relógio do áudio)
  private retomada: { batidas: number[]; batida: number; musica: number } | null = null
  private ajuste = 0 // ms, calibração do jogador

  private pressionadas: boolean[] = []
  private ponteiros = new Map<number, number>()
  private particulas: Particula[] = []
  private avisos: Aviso[] = []
  private brilho: number[] = []
  private encaixe: number[] = [] // 1 = perfeito, 0,6 = bom, 0,35 = quase; vai sumindo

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

  onFim: (r: Resultado) => void = () => {}
  onTreino: (e: EstadoTreino) => void = () => {}
  onFimTreino: () => void = () => {}
  // fim do ajuste de atraso: o atraso medido em ms (null: poucos apertos para medir)
  onFimAjuste: (ms: number | null) => void = () => {}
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
    this.criarContexto()

    this.lerTema()
    this.redimensionar()
    window.addEventListener('resize', this.redimensionar)
    window.addEventListener('keydown', this.teclaDesce)
    window.addEventListener('keyup', this.teclaSobe)
    document.addEventListener('visibilitychange', this.aoEsconder)
    canvas.addEventListener('touchstart', this.semLupa, { passive: false })
    canvas.addEventListener('pointerdown', this.toqueDesce)
    canvas.addEventListener('pointerup', this.toqueSobe)
    canvas.addEventListener('pointercancel', this.toqueSobe)
    this.raf = requestAnimationFrame(this.quadro)
  }

  private criarContexto() {
    const c = new AudioContext({ latencyHint: 'interactive' })
    this.ctx = c
    this.ganhoGuitarra = c.createGain()
    this.ganhoGuitarra.connect(c.destination)
    this.ganhoSom = c.createGain()
    this.ganhoSom.gain.value = 0.8
    this.ganhoSom.connect(c.destination)
    // "interrupted" só existe no Safari (ligação, Siri, tela apagada)
    c.onstatechange = () => {
      if (this.ctx !== c || (c.state as string) !== 'interrupted') return
      this.dormiu = true
      this.pausar()
    }
  }

  // Chamado num toque, antes de tocar: se o celular dormiu, troca o contexto de áudio (tem que
  // ser dentro do toque, senão o iPhone não libera o som). As músicas já decodificadas servem
  // no contexto novo. Responde se trocou.
  private acordar() {
    liberarAudio()
    const trocar = this.dormiu || (this.ctx.state as string) === 'interrupted' || this.ctx.state === 'closed'
    if (trocar) {
      this.dormiu = false
      this.pararFontes()
      this.sustentos.clear()
      const velho = this.ctx
      velho.onstatechange = null
      this.criarContexto()
      velho.close().catch(() => {})
    }
    return trocar
  }

  // resume() que não fica esperando para sempre; se o som não voltou, troca no próximo toque
  private async ligarSom() {
    const c = this.ctx
    await Promise.race([c.resume().catch(() => {}), new Promise((ok) => setTimeout(ok, 1500))])
    const ok = this.ctx === c && c.state === 'running'
    if (this.ctx === c && !ok) this.dormiu = true
    return ok
  }

  // começou sem som liberado: fica na pausa, e o "Continuar" (um toque) resolve
  private esperarToque() {
    this.pausado = true
    this.onPausa(true)
  }

  // põe a música para tocar a partir de `pos` (negativo: ainda vai começar), soando em `quando`
  private tocarDe(pos: number, quando = this.ctx.currentTime + (pos < 0 ? 0 : 0.15)) {
    const c = this.ctx
    this.inicio = quando - pos
    this.ganhoGuitarra.gain.cancelScheduledValues(0)
    this.ganhoGuitarra.gain.value = 1
    const fb = c.createBufferSource()
    fb.buffer = this.base
    this.ganhoBase = c.createGain()
    this.ganhoBase.gain.value = 0.9
    fb.connect(this.ganhoBase).connect(c.destination)
    const fg = c.createBufferSource()
    fg.buffer = this.guitarra
    fg.connect(this.ganhoGuitarra)
    for (const f of [fb, fg]) f.start(Math.max(quando, this.inicio), Math.max(0, pos))
    this.fontes = [fb, fg]
    // baquetas da contagem que ainda não passaram (junto da música, no mesmo relógio)
    if (this.somBaqueta) {
      for (const b of this.contagem) {
        if (b - ATAQUE_BAQUETA < pos) continue
        this.fontes.push(this.batidaDeContagem(this.inicio + b))
      }
    }
  }

  // `fim`: segundo da música em que a partida acaba (sem ele, vai até o fim do áudio)
  // `aoProgredir`: fração já baixada dos dois áudios (0 a 1), para a barra do "Carregando"
  async carregar(
    urlBase: string,
    urlGuitarra: string,
    urlMapa: string,
    fim?: number,
    aoProgredir?: (fracao: number) => void,
  ) {
    const vez = ++this.cargas // se outra música for escolhida no meio, esta carga não grava nada
    const recebidos = [0, 0]
    const totais = [0, 0]
    const contar = (i: number) => (r: number, t: number) => {
      recebidos[i] = r
      totais[i] = t
      // só mostra o número quando os dois tamanhos são conhecidos
      if (totais[0] && totais[1]) aoProgredir?.((recebidos[0] + recebidos[1]) / (totais[0] + totais[1]))
    }
    const [ab, ag, m] = await Promise.all([
      baixar(urlBase, contar(0)),
      baixar(urlGuitarra, contar(1)),
      baixar(urlMapa),
    ])
    const mapa: Mapa = JSON.parse(new TextDecoder().decode(m))
    // decodifica fora do contexto que toca, que pode ser trocado no meio (ver acordar)
    const dec = new OfflineAudioContext(2, 1, this.ctx.sampleRate)
    const [base, guitarra] = await Promise.all([dec.decodeAudioData(ab), dec.decodeAudioData(ag)])
    // sons de erro e do "YOU ROCK!!": se algum falhar ou não vier, o jogo segue sem ele
    const sons = await Promise.all(
      [...SONS_ERRO, SOM_MARCO, SOM_BAQUETA, SOM_YOU_ROCK].map((url) =>
        ouNada(baixar(url).then((a) => dec.decodeAudioData(a))),
      ),
    )
    // sem a arte (não baixou), o "YOU ROCK!!" sai escrito na fonte pixel, como antes
    const artes = await Promise.all([ARTE_YOU, ARTE_ROCK].map((u) => ouNada(carregarPng(u))))
    if (vez !== this.cargas) throw new Error('Carga trocada por outra música')
    this.fim = fim ?? null
    this.base = base
    this.guitarra = guitarra
    this.mapa = mapa
    this.somYouRock = sons.pop() ?? null
    this.somBaqueta = sons.pop() ?? null
    this.somMarco = sons.pop() ?? null
    this.sonsErro = sons.filter((s): s is AudioBuffer => s !== null)
    ;[this.arteYou, this.arteRock] = artes
  }

  destruir() {
    this.pararFontes()
    cancelAnimationFrame(this.raf)
    window.removeEventListener('resize', this.redimensionar)
    window.removeEventListener('keydown', this.teclaDesce)
    window.removeEventListener('keyup', this.teclaSobe)
    document.removeEventListener('visibilitychange', this.aoEsconder)
    this.canvas.removeEventListener('touchstart', this.semLupa)
    this.canvas.removeEventListener('pointerdown', this.toqueDesce)
    this.canvas.removeEventListener('pointerup', this.toqueSobe)
    this.canvas.removeEventListener('pointercancel', this.toqueSobe)
    this.suave.remove()
    this.topo.remove()
    this.ctx.onstatechange = null
    this.ctx.close().catch(() => {})
  }

  async iniciar(nivel: Nivel, ajusteMs: number) {
    if (!this.mapa || !this.base || !this.guitarra) return
    this.acordar()
    const comSom = await this.ligarSom()
    this.pararFontes()
    this.nivel = nivel
    this.ajuste = ajusteMs
    this.treino = null
    const dados = this.mapa.niveis[nivel]
    this.notas = dados.notas.map(([t, col, dur]) => ({ t, col, dur, estado: 'pendente', segurando: false }))
    this.zerarPartida()

    // 1 2 3 4 nas batidas antes da primeira nota; a partida começa 2 s antes do "1", com a pista
    // correndo vazia para o jogador entender a tela (e nunca depois do começo do áudio)
    const batida = 60 / this.mapa.bpm
    const primeira = Math.min(...this.notas.map((n) => n.t))
    this.calibrando = null
    this.batidaContagem = batida
    this.contagem = [4, 3, 2, 1].map((k) => primeira - k * batida)
    const comeco = Math.min(0, this.contagem[0] - ESPERA_CONTAGEM)

    this.tocarDe(comeco)
    this.rodando = true
    this.pausado = false
    if (!comSom) {
      this.posicaoPausa = comeco
      this.esperarToque()
    }
  }

  // ajuste de atraso: sem música, 1 2 3 4 e dez flores na coluna A, cada uma com um tique.
  // Roda com atraso 0, então o que se mede já é o atraso inteiro (som, fone, tela e teclado).
  async iniciarAjuste() {
    this.acordar()
    const comSom = await this.ligarSom()
    this.pararFontes()
    this.nivel = 'facil'
    this.ajuste = 0
    this.treino = null
    this.calibrando = { desvios: [] }
    const batida = 60 / AJUSTE_BPM
    this.batidaContagem = batida
    this.contagem = [0, 1, 2, 3].map((k) => k * batida)
    this.notas = Array.from({ length: AJUSTE_NOTAS }, (_, i) => ({
      t: (4 + i) * batida,
      col: 0,
      dur: 0,
      estado: 'pendente' as const,
      segurando: false,
    }))
    this.zerarPartida()
    const comeco = -ESPERA_CONTAGEM
    this.inicio = this.ctx.currentTime + 0.05 - comeco
    for (const b of this.contagem) this.fontes.push(this.batidaDeContagem(this.inicio + b))
    for (const n of this.notas) this.fontes.push(this.tique(this.inicio + n.t, true))
    this.rodando = true
    this.pausado = false
    if (!comSom) {
      this.posicaoPausa = comeco
      this.esperarToque()
    }
  }

  // baqueta da contagem (sem o arquivo, um tique)
  private batidaDeContagem(quando: number): AudioScheduledSourceNode {
    if (!this.somBaqueta) return this.tique(quando, false)
    const f = this.ctx.createBufferSource()
    f.buffer = this.somBaqueta
    f.connect(this.ganhoSom)
    f.start(Math.max(this.ctx.currentTime, quando - ATAQUE_BAQUETA))
    return f
  }

  private fimAjuste() {
    const d = [...(this.calibrando?.desvios ?? [])].sort((a, b) => a - b)
    this.calibrando = null
    this.rodando = false
    this.pararFontes()
    if (d.length < AJUSTE_MINIMO) return this.onFimAjuste(null)
    const meio = d.length / 2
    const mediana = d.length % 2 ? d[Math.floor(meio)] : (d[meio - 1] + d[meio]) / 2
    const [min, max] = AJUSTE_LIMITES
    this.onFimAjuste(Math.max(min, Math.min(max, Math.round((mediana * 1000) / 5) * 5)))
  }

  // tutorial: mesma pista, notas geradas aqui, metrônomo no lugar da música
  async iniciarTreino(nivel: Nivel, ajusteMs: number) {
    if (!this.mapa) return
    this.acordar()
    const comSom = await this.ligarSom()
    this.pararFontes()
    this.nivel = nivel
    this.ajuste = ajusteMs
    this.notas = []
    this.contagem = []
    this.calibrando = null
    this.zerarPartida()
    const etapas = etapasTreino(nivel)
    this.treino = { etapas, indice: 0, notas: [], fimEtapa: 0, proximoTique: 0, tempo: -0.5, esperando: false }
    this.rodando = true
    this.pausado = false
    this.carregarEtapa(1.5)
    if (!comSom) this.esperarToque()
  }

  private zerarPartida() {
    this.primeiraPendente = 0
    this.pressionadas = new Array(this.colunas).fill(false)
    this.brilho = new Array(this.colunas).fill(0)
    this.encaixe = new Array(this.colunas).fill(0)
    this.ponteiros.clear()
    this.particulas = []
    this.avisos = []
    this.pontos = this.combo = this.maiorCombo = 0
    this.perfeitos = this.bons = this.oks = this.erros = 0
    this.festa = null
    this.retomada = null
    this.marco = null
    this.tremor = -1
    this.lerTema()
  }

  private treino: {
    etapas: EtapaTreino[]
    indice: number
    notas: Nota[]
    fimEtapa: number
    proximoTique: number
    tempo: number // relógio do tutorial (segundos); não anda enquanto espera o aperto
    esperando: boolean // uma flor chegou na silhueta e o tutorial está parado esperando
  } | null = null

  // coloca na pista as flores da etapa atual, a partir de `ini` (segundos do tutorial)
  private carregarEtapa(ini: number, repetindo = false) {
    const tr = this.treino!
    const etapa = tr.etapas[tr.indice]
    const batida = 60 / (this.mapa?.bpm ?? 90)
    const nCol = COLUNAS_DO_NIVEL[this.nivel]
    // em batidas a partir do início da etapa: [batida, coluna, duração em batidas]
    const roteiro: [number, number, number][] =
      etapa === 'encaixe'
        ? [[0, 0, 0], [3, 0, 0], [6, 0, 0]]
        : etapa === 'colunas'
          ? Array.from({ length: nCol }, (_, c) => [c * 2, c, 0] as [number, number, number])
          : etapa === 'longa'
            ? [[0, 1, 3], [6, 1, 3]]
            : nCol >= 5
              ? [[0, 0, 0], [0, 2, 0], [4, 1, 0], [4, 3, 0], [8, 2, 0], [8, 4, 0]]
              : [[0, 0, 0], [0, 2, 0], [4, 1, 0], [4, 3, 0]]
    const t0 = Math.ceil(ini / batida) * batida
    tr.notas = roteiro.map(([b, col, d]) => ({
      t: t0 + b * batida,
      col,
      dur: d * batida,
      estado: 'pendente' as const,
      segurando: false,
    }))
    this.notas.push(...tr.notas)
    tr.fimEtapa = Math.max(...tr.notas.map((n) => n.t + n.dur)) + 0.6
    this.onTreino({ etapa, indice: tr.indice, total: tr.etapas.length, repetindo })
  }

  // a etapa terminou (todas as flores passaram): avança se acertou, senão repete
  private avaliarEtapa(t: number) {
    const tr = this.treino!
    const etapa = tr.etapas[tr.indice]
    const ns = tr.notas
    const acertos = ns.filter((n) => n.estado === 'acertou').length
    let passou: boolean
    if (etapa === 'encaixe') passou = acertos >= 2
    else if (etapa === 'colunas') passou = acertos >= ns.length - 1
    else if (etapa === 'longa') passou = ns.some((n) => n.completa)
    else {
      const acordes = new Map<number, Nota[]>()
      for (const n of ns) acordes.set(n.t, [...(acordes.get(n.t) ?? []), n])
      passou = [...acordes.values()].some((a) => a.every((n) => n.estado === 'acertou'))
    }
    if (!passou) return this.carregarEtapa(t + 1.2, true)
    tr.indice++
    if (tr.indice >= tr.etapas.length) {
      this.treino = null
      this.rodando = false
      this.onFimTreino()
      return
    }
    this.carregarEtapa(t + 1.6)
  }

  // tique do metrônomo e um "plim" afinado a cada acerto, no lugar da música
  private tique(quando: number, forte: boolean): AudioScheduledSourceNode {
    const c = this.ctx
    const o = c.createOscillator()
    o.type = 'square'
    o.frequency.value = forte ? 1760 : 1320
    const g = c.createGain()
    g.gain.setValueAtTime(0.05, quando)
    g.gain.exponentialRampToValueAtTime(0.001, quando + 0.04)
    o.connect(g).connect(this.ganhoSom)
    o.start(quando)
    o.stop(quando + 0.05)
    return o
  }

  private plim(col: number) {
    const c = this.ctx
    const t = c.currentTime
    const o = c.createOscillator()
    o.type = 'triangle'
    o.frequency.value = NOTAS_TREINO[col]
    const g = c.createGain()
    g.gain.setValueAtTime(0.25, t)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35)
    o.connect(g).connect(this.ganhoSom)
    o.start(t)
    o.stop(t + 0.36)
  }

  // nota longa no tutorial: um som contínuo e baixinho enquanto a pessoa segura
  private sustentos = new Map<number, { o: OscillatorNode; g: GainNode }>()

  private sustentar(col: number) {
    this.calar(col)
    const c = this.ctx
    const t = c.currentTime
    const o = c.createOscillator()
    o.type = 'triangle'
    o.frequency.value = NOTAS_TREINO[col]
    const vibrato = c.createOscillator() // um balanço leve, para não ficar um apito reto
    vibrato.frequency.value = 5
    const quanto = c.createGain()
    quanto.gain.value = 3
    vibrato.connect(quanto).connect(o.frequency)
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.07, t + 0.08)
    o.connect(g).connect(this.ganhoSom)
    o.start(t)
    vibrato.start(t)
    o.onended = () => vibrato.stop()
    this.sustentos.set(col, { o, g })
  }

  private calar(col?: number) {
    for (const [c, { o, g }] of this.sustentos) {
      if (col !== undefined && c !== col) continue
      const t = this.ctx.currentTime
      g.gain.cancelScheduledValues(t)
      g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), t)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12)
      o.stop(t + 0.13)
      this.sustentos.delete(c)
    }
  }

  private visivel() {
    return this.treino ? VISIVEL_TREINO : VISIVEL[this.nivel]
  }

  // chamado num toque/clique: garante que o navegador deixe a partida tocar som depois,
  // mesmo que ela comece sozinha quando a música terminar de carregar
  destravar() {
    this.acordar()
    this.ctx.resume().catch(() => {})
  }

  pausar() {
    if (!this.rodando || this.pausado || this.festa !== null) return
    this.pausado = true
    // pausou de novo no meio da contagem da volta: a música continua parada no mesmo ponto
    const pos = this.ctx.currentTime - this.inicio
    this.posicaoPausa = this.retomada ? Math.max(this.posicaoPausa, pos) : pos
    this.retomada = null
    this.ctx.suspend().catch(() => {})
    this.pressionadas.fill(false)
    this.onPausa(true)
  }

  async continuar() {
    if (!this.pausado) return
    // numa música já começada, volta com a pista parada, 1 2 3 4 e a música de onde parou.
    // Antes da primeira nota a contagem do começo ainda está por vir: volta direto.
    const ultimaBatida = this.contagem[this.contagem.length - 1]
    const contar =
      !this.treino && !this.calibrando && !!this.mapa && ultimaBatida !== undefined &&
      this.posicaoPausa >= ultimaBatida + this.batidaContagem
    // contexto novo: a música volta de onde tinha parado
    if (this.acordar()) {
      if (this.calibrando) return this.iniciarAjuste()
      if (!this.treino && !contar) this.tocarDe(this.posicaoPausa)
    }
    // as fontes paradas na pausa não podem soar quando o áudio voltar
    if (contar) this.pararFontes()
    if (!(await this.ligarSom()) || !this.pausado) return
    if (contar) this.recontar()
    this.pausado = false
    this.onPausa(false)
  }

  // 0,5 s parado, as quatro baquetas no andamento da música e ela volta no "1" seguinte
  private recontar() {
    if (!this.mapa) return
    const batida = 60 / this.mapa.bpm
    const um = this.ctx.currentTime + ESPERA_RETOMADA
    const batidas = [0, 1, 2, 3].map((k) => um + k * batida)
    const musica = um + 4 * batida
    this.pararFontes()
    this.tocarDe(this.posicaoPausa, musica)
    for (const b of batidas) this.fontes.push(this.batidaDeContagem(b))
    this.retomada = { batidas, batida, musica }
  }

  // contando para voltar da pausa: a pista não anda e os toques não valem
  private congelado() {
    return !!this.retomada && this.ctx.currentTime < this.retomada.musica
  }

  sair() {
    this.calar()
    this.treino = null
    this.calibrando = null
    this.tremor = -1
    this.canvas.style.transform = this.suave.style.transform = this.topo.style.transform = ''
    this.rodando = false
    this.pausado = false
    this.retomada = null
    this.pararFontes()
    this.acordar()
    this.ctx.resume().catch(() => {})
  }

  // ---------- tempo ----------

  // para o clipe do fundo acompanhar: posição da música e se está tocando
  situacao() {
    // no tutorial não tem música, então o clipe fica parado e escondido
    return {
      t: this.agora(),
      rodando: this.rodando && !this.treino && !this.calibrando,
      pausado: this.pausado || this.congelado(),
    }
  }

  private latencia() {
    const saida = this.ctx.outputLatency || this.ctx.baseLatency || 0
    return saida + this.ajuste / 1000
  }

  // posição da música que o jogador está ouvindo agora
  private agora() {
    if (this.treino) return this.treino.tempo
    // na contagem da volta, parado onde pausou (é o mesmo ponto em que a música volta a soar)
    if (this.congelado()) return this.posicaoPausa - this.latencia()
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
    if (this.congelado()) return
    this.pressionadas[col] = true
    const t = this.agora()
    if (this.calibrando) return this.medirAperto(col, t)
    let alvo: Nota | null = null
    for (let i = this.primeiraPendente; i < this.notas.length; i++) {
      const n = this.notas[i]
      if (n.t > t + JANELA) break
      if (n.estado === 'pendente' && n.col === col && Math.abs(n.t - t) <= JANELA) {
        alvo = n
        break
      }
    }
    if (!alvo && this.treino) {
      const perto = this.notas.find((n) => n.estado === 'pendente' && n.col === col && Math.abs(n.t - t) < 0.6)
      if (perto) this.avisar(perto.t > t ? 'Cedo!' : 'Tarde!', this.corCreme, col)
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
      this.encaixe[col] = 1
      this.avisar('Perfeito!', this.corCreme, col)
    } else if (dt <= BOM) {
      this.bons++
      base = 70
      this.encaixe[col] = 0.6
      this.avisar('Bom', this.cores[col], col)
    } else {
      this.oks++
      base = 40
      this.encaixe[col] = 0.35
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
    if (this.treino) {
      this.plim(col)
      if (alvo.dur > 0) this.sustentar(col)
    }
  }

  // ajuste de atraso: o aperto vale para a flor pendente mais perto (qualquer tecla), sem erro nem pontos
  private medirAperto(col: number, t: number) {
    let alvo: Nota | null = null
    for (const n of this.notas) {
      if (n.estado !== 'pendente' || Math.abs(n.t - t) > AJUSTE_ALCANCE) continue
      if (!alvo || Math.abs(n.t - t) < Math.abs(alvo.t - t)) alvo = n
    }
    if (!alvo || !this.calibrando) return
    alvo.estado = 'acertou'
    this.calibrando.desvios.push(t - alvo.t)
    this.brilho[col] = 1
    this.explodir(alvo.col)
  }

  private soltar(col: number) {
    if (col < 0 || col >= this.colunas) return
    this.pressionadas[col] = false
    if (!this.rodando || this.pausado) return
    const t = this.agora()
    for (const n of this.notas) {
      if (n.col === col && n.segurando) {
        n.segurando = false
        this.calar(col)
        if (t < n.t + n.dur - 0.12) this.guitarraLigada(false)
      }
    }
  }

  private atualizar(dt: number) {
    if (!this.rodando || this.pausado) return
    if (this.retomada && !this.congelado()) this.retomada = null
    if (this.calibrando) {
      const t = this.agora()
      for (const n of this.notas) if (n.estado === 'pendente' && n.t < t - AJUSTE_ALCANCE) n.estado = 'errou'
      const ultima = this.notas[this.notas.length - 1]
      if (t > ultima.t + AJUSTE_ALCANCE + 0.3) this.fimAjuste()
      return
    }
    if (!this.mapa) return
    if (this.treino) {
      // a pista anda até a próxima flor encostar na silhueta e para ali até a pessoa apertar
      const tr = this.treino
      const parada = tr.notas.find((n) => n.estado === 'pendente' && n.t <= tr.tempo + dt)
      tr.tempo = parada ? Math.max(tr.tempo, parada.t) : tr.tempo + dt
      tr.esperando = !!parada && tr.tempo >= parada.t
    }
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
        n.completa = true
        this.calar(n.col)
      } else {
        this.pontos += dt * 60 * this.multiplicador()
        this.brilho[n.col] = Math.max(this.brilho[n.col], 0.6)
        if (Math.random() < dt * 20) this.explodir(n.col, 1)
      }
    }

    if (this.treino) {
      // metrônomo: tica a cada batida que o relógio do tutorial cruza (parado, fica quieto)
      const batida = 60 / (this.mapa?.bpm ?? 90)
      const tr = this.treino
      if (tr.proximoTique < t - batida) tr.proximoTique = Math.ceil(t / batida) * batida
      if (t >= tr.proximoTique) {
        this.tique(this.ctx.currentTime, Math.round(tr.proximoTique / batida) % 4 === 0)
        tr.proximoTique += batida
      }
      const pendentes = tr.notas.some((n) => n.estado === 'pendente' || n.segurando)
      if (!pendentes && t > tr.fimEtapa) this.avaliarEtapa(t)
      return
    }
    if (this.festa === null && (t > this.duracaoJogo() || this.atalhoFim)) this.comemorar(t)
    if (this.festa !== null && t - this.festa > FESTA) this.terminar()
  }

  private duracaoJogo() {
    return this.fim ?? (this.mapa?.duracao ?? 0) + 0.6
  }

  // fim da música: "YOU ROCK!!", explosão, a música vai sumindo e depois vem a pontuação
  // código secreto "cereja": pula para o "YOU ROCK!!" e a tela de resultado, para testar
  pularParaOFim() {
    if (this.rodando && !this.treino && this.festa === null) this.atalhoFim = true
  }

  private comemorar(t: number) {
    this.atalhoFim = false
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
    this.somFesta()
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
    // S é acertar todas as notas, não importa se no tempo perfeito; o resto vai pela precisão
    const acertouTodas = total > 0 && this.perfeitos + this.bons + this.oks === total
    const conceito = acertouTodas
      ? 'S'
      : precisao >= 0.85
        ? 'A'
        : precisao >= 0.7
          ? 'B'
          : precisao >= 0.5
            ? 'C'
            : 'D'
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
    if (this.somMarco) {
      const f = this.ctx.createBufferSource()
      f.buffer = this.somMarco
      f.connect(this.ganhoSom)
      f.start()
    }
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

  // ---------- som do "YOU ROCK!!" ----------

  // o som gravado; sem ele (não baixou), a explosão sintetizada de antes
  private somFesta() {
    if (!this.somYouRock) return this.somExplosao()
    const f = this.ctx.createBufferSource()
    f.buffer = this.somYouRock
    // um pouco mais baixo que os outros sons (o arquivo vem alto)
    const volume = this.ctx.createGain()
    volume.gain.value = 0.6
    f.connect(volume).connect(this.ganhoSom)
    f.start()
  }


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

  // segurar o dedo no iPhone abre a lupa de selecionar texto; só cancelar o touchstart impede
  // (o preventDefault do pointerdown não basta)
  private semLupa = (e: TouchEvent) => {
    if (this.rodando && !this.pausado && e.cancelable) e.preventDefault()
  }

  private toqueDesce = (e: PointerEvent) => {
    if (!this.rodando || this.pausado) return
    e.preventDefault()
    const r = this.canvas.getBoundingClientRect()
    const x = (e.clientX - r.left) / this.escala
    // com ?teste no endereço (também no site), tocar na pontuação encerra a música
    if (x < this.W * 0.45 && (e.clientY - r.top) / this.escala < 36 && new URLSearchParams(location.search).has('teste')) {
      this.pularParaOFim()
      return
    }
    const col = this.colunaNoX(x)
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
    if (!document.hidden) return
    this.pausar()
    if (!matchMedia('(pointer: coarse)').matches) return
    this.dormiu = true
    // na comemoração não tem pausa e o relógio ia parar: vai direto para a pontuação
    if (this.rodando && this.festa !== null) this.terminar()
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
    const k = 3 / this.visivel()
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
    const vis = this.visivel()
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
    const grade: Grade | null = this.calibrando ? { bpm: AJUSTE_BPM, offset: 0 } : this.mapa
    if (grade) {
      for (const linha of linhasDeBatida(grade, t - 0.3, t + vis + 1e-3)) {
        const d = linha.t - t
        const { s, y } = this.projetar(d)
        const forte = linha.forte
        // uma linha por batida e uma mais forte por compasso (os degraus de alfa são de 0,25)
        const surge = Math.min(1, (vis - d) / 0.4)
        g.fillStyle = `rgba(255,255,255,${Math.max(0.25, this.alfa((forte ? 0.5 : 0.25) * surge))})`
        if (surge < 0.3) continue
        const w = Math.round(meia * s)
        g.fillRect(Math.round(this.W / 2) - w, Math.round(y), w * 2, forte && s > 0.5 ? 2 : 1)
      }
    }

    // alvos na linha de acerto: a silhueta da flor, onde a flor tem que encaixar
    const linha = this.projetar(0)
    const rAlvo = Math.max(4, Math.round(larguraColuna * 0.34))
    for (let c = 0; c < this.colunas; c++) {
      this.brilho[c] = Math.max(0, this.brilho[c] - dt * 4)
      this.encaixe[c] = Math.max(0, this.encaixe[c] - dt * 2.5)
      const x = this.xColuna(c, 1)
      // no tutorial, a silhueta pisca na hora exata de apertar
      const agoraSim =
        !!this.treino && this.notas.some((n) => n.col === c && n.estado === 'pendente' && Math.abs(n.t - t) < 0.07)
      this.silhueta(x, linha.y, larguraColuna * 0.38, c, agoraSim)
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
      // cada flor tem seu giro, que vai diminuindo até encaixar reta na silhueta
      const giro = ((n.t * 1.7) % ((Math.PI * 2) / 5)) * Math.min(1, Math.max(0, d / vis))
      this.flor(this.xColuna(n.col, s), y, larguraColuna * 0.36 * s, this.cores[n.col], giro)
      this.gs.globalAlpha = 1
    }

    this.desenharParticulas(dt)
    this.desenharAvisos(dt, linha.y, rAlvo)
    if (this.calibrando) this.desenharAjuste(t)
    else if (!this.treino) this.desenharPlacar(t)
    else if (this.treino.esperando && Math.floor(performance.now() / 220) % 2 === 0) {
      const palavra = modoEntrada() === 'toque' ? 'TOQUE!' : 'AGORA!'
      for (const n of this.treino.notas) {
        if (n.estado !== 'pendente' || n.t > t) continue
        this.textoPixel(palavra, this.xColuna(n.col, 1), linha.y - rAlvo - 22, 8, this.corCreme, 'center')
      }
    }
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
    if (this.arteYou && this.arteRock) return this.desenharArteFesta(passou, tremor, this.arteYou, this.arteRock)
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

  // a arte do "YOU ROCK!": o YOU cai de cima, o ROCK! sobe de baixo logo depois, os dois passam um
  // pouco do lugar e assentam; depois flutuam juntos, um pixel da arte para cima e para baixo
  private desenharArteFesta(passou: number, tremor: number, you: HTMLImageElement, rock: HTMLImageElement) {
    const g = this.gt
    // ampliada por um número inteiro, no maior tamanho que cabe, para os pixels ficarem iguais
    const k = Math.max(1, Math.floor(Math.min((this.W * 0.86) / you.width, (this.H * 0.5) / you.height)))
    const w = you.width * k
    const h = you.height * k
    const x = Math.round(this.W / 2 - w / 2) + tremor
    const y = Math.round(this.H * 0.42 - h / 2) + tremor
    // 0 -> 1 passando um pouco do fim e voltando (quique)
    const chegada = (ini: number, dur: number) => {
      const p = Math.min(1, Math.max(0, (passou - ini) / dur)) - 1
      return 1 + 2.7 * p * p * p + 1.7 * p * p
    }
    const peca = (img: HTMLImageElement, ini: number, de: number, fase: number) => {
      if (passou < ini) return
      const c = chegada(ini, 0.32)
      const flutua = Math.round(Math.sin((passou - ini) * Math.PI * 2 * 0.9 + fase) * k)
      g.globalAlpha = this.alfa(Math.min(1, (passou - ini) / 0.12))
      g.drawImage(img, x, y + Math.round((1 - c) * de * h) + flutua, w, h)
      g.globalAlpha = 1
    }
    peca(rock, 0.22, 0.45, 0.6) // o ROCK! fica atrás do YOU
    peca(you, 0, -0.45, 0)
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

  // contorno da flor de cerejeira (5 pétalas com a pontinha recortada), centrado em 0,0
  private caminhoFlor(r: number) {
    const g = this.gs
    g.beginPath()
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5
      const ponto = (px: number, py: number): [number, number] => [
        px * Math.cos(a) - py * Math.sin(a),
        px * Math.sin(a) + py * Math.cos(a),
      ]
      g.moveTo(0, 0)
      g.bezierCurveTo(...ponto(-r * 0.62, -r * 0.35), ...ponto(-r * 0.5, -r * 0.98), ...ponto(-r * 0.14, -r))
      g.lineTo(...ponto(0, -r * 0.84))
      g.lineTo(...ponto(r * 0.14, -r))
      g.bezierCurveTo(...ponto(r * 0.5, -r * 0.98), ...ponto(r * 0.62, -r * 0.35), 0, 0)
    }
  }

  // alvo: a silhueta vazia da flor. Apertar acende de leve; acertar preenche
  // (cheia e brilhando no perfeito, pela metade no bom, pouco no quase)
  private silhueta(x: number, y: number, r: number, col: number, agoraSim = false) {
    const g = this.gs
    const cor = this.cores[col]
    const cheio = Math.max(this.encaixe[col], this.brilho[col] * 0.6, agoraSim ? 0.5 : 0)
    const aceso = this.pressionadas[col] ? 0.22 : 0
    g.save()
    g.translate(x, y)
    if (this.encaixe[col] > 0.9) g.scale(1.08, 1.08) // perfeito: a flor "encaixa" e cresce um tiquinho
    // contorno só por fora: a flor cheia menos uma flor um pouco menor
    g.fillStyle = cor
    g.globalAlpha = 0.9
    this.caminhoFlor(r)
    g.fill()
    g.globalCompositeOperation = 'destination-out'
    g.globalAlpha = 1
    this.caminhoFlor(r * 0.8)
    g.fill()
    g.globalCompositeOperation = 'source-over'
    // miolo: quase vazio; acende ao apertar e enche ao acertar
    g.globalAlpha = 0.12 + aceso + cheio * 0.75
    if (this.encaixe[col] > 0.9) {
      g.shadowColor = cor
      g.shadowBlur = 16
    }
    this.caminhoFlor(r * 0.8)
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
    this.caminhoFlor(r)
    g.fill()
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
    this.desenharContagem(t)
  }

  // ajuste de atraso: instrução em cima e o 1 2 3 4
  private desenharAjuste(t: number) {
    const apertar = modoEntrada() === 'toque' ? 'TOQUE NA PISTA' : modoEntrada() === 'controle' ? 'APERTE O BOTAO' : 'APERTE A'
    this.textoPixel(`${apertar} JUNTO COM O TIQUE`, this.W / 2, 14, 8, this.corCreme, 'center')
    const feitos = this.calibrando?.desvios.length ?? 0
    this.textoPixel(`${feitos}/${AJUSTE_NOTAS}`, this.W / 2, 28, 8, this.cores[0], 'center')
    this.desenharContagem(t)
  }

  // contagem: 1 2 3 4 nas batidas (a primeira nota cai no "1" seguinte, que não aparece)
  private desenharContagem(t: number) {
    if (this.retomada) {
      // volta da pausa: os números seguem o relógio do áudio, com a pista parada
      const { batidas, batida } = this.retomada
      const agora = this.ctx.currentTime - this.latencia()
      const i = batidas.findIndex((b) => agora >= b && agora < b + batida)
      if (i < 0) return
      this.g.globalAlpha = this.alfa((1 - (agora - batidas[i]) / batida) * 2)
      this.textoPixel(String(i + 1), this.W / 2, Math.round(this.H * 0.36), 32, this.corCreme, 'center')
      this.g.globalAlpha = 1
      return
    }
    const i = this.contagem.findIndex((b) => t >= b && t < b + this.batidaContagem)
    if (i < 0) return
    const frac = 1 - (t - this.contagem[i]) / this.batidaContagem
    this.g.globalAlpha = this.alfa(frac * 2)
    this.textoPixel(String(i + 1), this.W / 2, Math.round(this.H * 0.36), 32, this.corCreme, 'center')
    this.g.globalAlpha = 1
  }
}
