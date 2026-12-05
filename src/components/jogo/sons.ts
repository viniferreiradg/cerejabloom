// Sons dos menus do jogo, sintetizados em onda quadrada como nos consoles de 8/16 bits,
// a vinheta da tela de entrada e a música de fundo dos menus.

export type SomMenu = 'mover' | 'escolher' | 'voltar' | 'negado'

// cada som: notas (Hz) tocadas em sequência, duração de cada uma e tipo de onda
const SONS: Record<SomMenu, { notas: number[]; dur: number; onda: OscillatorType; volume: number }> = {
  mover: { notas: [1320], dur: 0.04, onda: 'square', volume: 0.07 },
  escolher: { notas: [880, 1320, 1760], dur: 0.055, onda: 'square', volume: 0.08 },
  voltar: { notas: [1320, 880], dur: 0.06, onda: 'square', volume: 0.08 },
  negado: { notas: [180, 140], dur: 0.08, onda: 'sawtooth', volume: 0.06 },
}

const MUSICA_MENU = '/jogo/menu.m4a' // teclados de Mar de Mármara
const VOLUME_MENU = 0.3

let ctx: AudioContext | null = null

// No iPhone, o som do Web Audio sai como "toque" e some com a chave do silencioso.
// Marcando a sessão como "playback" ele toca como música (iOS 16.4+, Safari e Chrome).
export function liberarAudio() {
  const sessao = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
  if (sessao && sessao.type !== 'playback') sessao.type = 'playback'
}

function obterCtx() {
  try {
    liberarAudio()
    ctx ??= new AudioContext()
    if (ctx.state !== 'running') ctx.resume().catch(() => {})
    return ctx
  } catch {
    return null // navegador sem áudio: segue em silêncio
  }
}

export function tocarSom(nome: SomMenu) {
  const c = obterCtx()
  if (!c) return
  const { notas, dur, onda, volume } = SONS[nome]
  const ini = c.currentTime + 0.005
  const ganho = c.createGain()
  ganho.connect(c.destination)
  notas.forEach((f, i) => {
    const t = ini + i * dur
    const o = c.createOscillator()
    o.type = onda
    o.frequency.setValueAtTime(f, t)
    ganho.gain.setValueAtTime(volume, t)
    ganho.gain.setValueAtTime(0, t + dur * 0.9)
    o.connect(ganho)
    o.start(t)
    o.stop(t + dur)
  })
}

// ---------- vinheta da entrada ----------
// O dedilhado do começo de Mar de Mármara (Lá, Dó, Sol, Lá / Lá, Dó, Sol, Mi) em
// chiptune: melodia em onda "pulso" de 25% (o timbre do NES), um eco mais fraco
// logo atrás, baixo em onda triangular e um chiado de prato no final.

// [nota MIDI, duração em colcheias]
const MELODIA: [number, number][] = [
  [57, 1], [60, 1], [67, 1], [69, 1],
  [57, 1], [60, 1], [67, 1], [64, 1],
  [69, 0.5], [72, 0.5], [76, 0.5], [81, 5],
]
const BAIXO: [number, number][] = [
  [45, 2], [45, 2], [43, 2], [43, 2],
  [45, 6.5],
]
const COLCHEIA = 0.16 // segundos

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

// onda quadrada "estreita" (ciclo de trabalho de 25%), montada pela série de Fourier
function pulso(c: AudioContext, ciclo: number) {
  const n = 32
  const real = new Float32Array(n)
  const imag = new Float32Array(n)
  for (let k = 1; k < n; k++) imag[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * ciclo)
  return c.createPeriodicWave(real, imag)
}

function voz(
  c: AudioContext,
  notas: [number, number][],
  ini: number,
  forma: PeriodicWave | OscillatorType,
  volume: number,
  vibratoNoFim = false,
) {
  const saida = c.createGain()
  saida.gain.value = 0
  saida.connect(c.destination)
  const o = c.createOscillator()
  if (typeof forma === 'string') o.type = forma as OscillatorType
  else o.setPeriodicWave(forma)
  o.connect(saida)
  let t = ini
  notas.forEach(([midi, dur], i) => {
    const d = dur * COLCHEIA
    o.frequency.setValueAtTime(hz(midi), t)
    saida.gain.setValueAtTime(volume, t)
    if (i === notas.length - 1) {
      if (vibratoNoFim) {
        for (let v = 0.15; v < d; v += 0.06) {
          o.frequency.setValueAtTime(hz(midi) * (Math.floor(v / 0.06) % 2 ? 1.012 : 0.988), t + v)
        }
      }
      saida.gain.setValueAtTime(volume, t + d * 0.4)
      saida.gain.linearRampToValueAtTime(0, t + d)
    } else {
      saida.gain.setValueAtTime(volume * 0.6, t + d * 0.7)
    }
    t += d
  })
  o.start(ini)
  o.stop(t + 0.05)
  return t - ini
}

function prato(c: AudioContext, quando: number) {
  const dur = 1
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  const r = c.createBufferSource()
  r.buffer = buf
  const filtro = c.createBiquadFilter()
  filtro.type = 'highpass'
  filtro.frequency.value = 5000
  const g = c.createGain()
  g.gain.setValueAtTime(0.12, quando)
  g.gain.exponentialRampToValueAtTime(0.001, quando + dur)
  r.connect(filtro).connect(g).connect(c.destination)
  r.start(quando)
}

// toca a vinheta e devolve quantos segundos ela dura
export function tocarVinheta() {
  const c = obterCtx()
  if (!c) return 0
  const ini = c.currentTime + 0.05
  const dur = voz(c, MELODIA, ini, pulso(c, 0.25), 0.1, true)
  voz(c, MELODIA, ini + COLCHEIA / 2, pulso(c, 0.125), 0.035) // eco
  voz(c, BAIXO, ini, 'triangle', 0.22)
  const finalDaMelodia = MELODIA.slice(0, -1).reduce((s, [, d]) => s + d, 0) * COLCHEIA
  prato(c, ini + finalDaMelodia)
  return dur
}

// ---------- música de fundo dos menus ----------

// guardada na página (e não só neste arquivo) para nunca existir uma segunda cópia tocando
// por cima, nem quando o código é recarregado durante o desenvolvimento
type Musica = { el: HTMLAudioElement; ganho: GainNode; ctx: AudioContext; ligada: boolean }
const pagina = globalThis as typeof globalThis & { __musicaMenu?: Musica }

// liga ou desliga (com fade) a música dos menus; `atraso` espera antes de subir o volume.
// O play() precisa acontecer num toque/tecla do jogador, por isso começa mudo e só depois sobe.
export function musicaMenu(ligar: boolean, atraso = 0) {
  if (!pagina.__musicaMenu) {
    const c = obterCtx()
    if (!c || !ligar) return
    const el = new Audio(MUSICA_MENU)
    el.loop = true
    el.preload = 'auto'
    const ganho = c.createGain()
    ganho.gain.value = 0
    c.createMediaElementSource(el).connect(ganho).connect(c.destination)
    pagina.__musicaMenu = { el, ganho, ctx: c, ligada: false }
  }
  const musica = pagina.__musicaMenu
  const { el, ganho, ctx: c } = musica
  musica.ligada = ligar
  const t = c.currentTime
  ganho.gain.cancelScheduledValues(t)
  ganho.gain.setValueAtTime(ganho.gain.value, t)
  if (ligar) {
    el.play().catch(() => {})
    ganho.gain.setValueAtTime(ganho.gain.value, t + atraso)
    ganho.gain.linearRampToValueAtTime(VOLUME_MENU, t + atraso + 1.5)
  } else {
    ganho.gain.linearRampToValueAtTime(0, t + 0.6)
    setTimeout(() => {
      if (!musica.ligada) el.pause()
    }, 700)
  }
}

// O celular apagou a tela: o contexto de áudio pode não voltar nunca mais. No primeiro toque
// depois disso ele é trocado por um novo, e a música dos menus segue de onde estava.
let dormiu = false
function renovar() {
  if (!dormiu) return
  dormiu = false
  const velho = ctx
  const musica = pagina.__musicaMenu
  ctx = null
  pagina.__musicaMenu = undefined
  if (musica) {
    const { currentTime } = musica.el
    musica.el.pause()
    if (musica.ligada) {
      musicaMenu(true)
      const nova = pagina.__musicaMenu as Musica | undefined
      if (nova) nova.el.currentTime = currentTime
    }
  }
  velho?.close().catch(() => {})
}
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden || !ctx || !matchMedia('(pointer: coarse)').matches) return
    dormiu = true
    pagina.__musicaMenu?.el.pause()
  })
  // antes de qualquer botão: o som do próprio toque já sai no contexto novo
  for (const tipo of ['touchend', 'click', 'keydown']) document.addEventListener(tipo, renovar, true)
}

// ---------- fala dos integrantes ----------
// o "bipe" de cada letra das caixas de diálogo dos RPGs japoneses antigos; cada integrante
// tem o seu tom (tom = multiplicador da frequência)
export function somLetra(tom = 1) {
  const c = obterCtx()
  if (!c || c.state !== 'running') return
  const t = c.currentTime + 0.005
  const o = c.createOscillator()
  const g = c.createGain()
  o.type = 'square'
  o.frequency.setValueAtTime(440 * tom, t)
  g.gain.setValueAtTime(0.05, t)
  g.gain.setValueAtTime(0, t + 0.03)
  o.connect(g).connect(c.destination)
  o.start(t)
  o.stop(t + 0.04)
}

// ---------- efeitos da abertura (homenagem a Contra: Hard Corps) ----------

function ruido(c: AudioContext, dur: number, granulado = 1) {
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate)
  const d = buf.getChannelData(0)
  let v = 0
  for (let i = 0; i < d.length; i++) {
    if (i % granulado === 0) v = Math.random() * 2 - 1
    d[i] = v
  }
  const r = c.createBufferSource()
  r.buffer = buf
  return r
}

// integrante cruzando a tela: o efeito feito pela banda, no estilo da abertura do Contra
const SOM_CHEGADA = '/jogo/abertura/chegada.m4a'
let chegada: Promise<AudioBuffer | null> | null = null

// baixa e decodifica o som antes da abertura começar, para tocar sem atraso
export function prepararRasante() {
  const c = obterCtx()
  if (!c) return
  chegada ??= fetch(SOM_CHEGADA)
    .then((r) => r.arrayBuffer())
    .then((b) => c.decodeAudioData(b))
    .catch(() => null)
}

export function somRasante() {
  const c = obterCtx()
  if (!c) return
  prepararRasante()
  chegada?.then((buf) => {
    if (!buf) return
    const f = c.createBufferSource()
    f.buffer = buf
    f.connect(c.destination)
    f.start()
  })
}

// a tela estourando em branco: ruído que sobe
export function somClarao() {
  const c = obterCtx()
  if (!c) return
  const t = c.currentTime
  const r = ruido(c, 0.65, 4)
  const f = c.createBiquadFilter()
  f.type = 'lowpass'
  f.frequency.setValueAtTime(300, t)
  f.frequency.exponentialRampToValueAtTime(6000, t + 0.6)
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(0.3, t + 0.55)
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.65)
  r.connect(f).connect(g).connect(c.destination)
  r.start(t)
}

// final do recrutamento: a tela "invadida" chiando e estalando, em rajadas
export function somFalha(dur: number) {
  const c = obterCtx()
  if (!c) return
  const t0 = c.currentTime
  let t = t0
  while (t < t0 + dur) {
    const rajada = 0.04 + Math.random() * 0.14
    const r = ruido(c, rajada, 2 + Math.floor(Math.random() * 12))
    const f = c.createBiquadFilter()
    f.type = 'bandpass'
    f.frequency.value = 400 + Math.random() * 4000
    const g = c.createGain()
    g.gain.setValueAtTime(0.12 + Math.random() * 0.15, t)
    g.gain.setValueAtTime(0, t + rajada)
    r.connect(f).connect(g).connect(c.destination)
    r.start(t)
    t += rajada + Math.random() * 0.08
  }
}

// ---------- som do vídeo do final ----------
// O vídeo abre sozinho, sem toque, e aí o iPhone não deixa um vídeo ou <audio> tocar com som.
// O contexto de áudio do jogo já foi liberado pelos toques de antes e pode tocar.
export async function carregarAudio(url: string) {
  const c = obterCtx()
  const r = await fetch(url)
  if (!c || !r.ok) throw new Error(`Falha ao carregar ${url}`)
  return c.decodeAudioData(await r.arrayBuffer())
}

// toca `antes` a partir de `desde` segundos e emenda `depois` quando o vídeo (de `duracao`
// segundos) acabar; devolve como parar
export function tocarEmendado(antes: AudioBuffer, depois: AudioBuffer | null, desde: number, duracao: number) {
  const c = obterCtx()
  if (!c) return () => {}
  const fontes: AudioBufferSourceNode[] = []
  const tocar = (buffer: AudioBuffer, em: number, pos: number) => {
    const f = c.createBufferSource()
    f.buffer = buffer
    f.connect(c.destination)
    f.start(c.currentTime + em, pos)
    fontes.push(f)
  }
  if (desde < antes.duration) tocar(antes, 0, desde)
  if (depois) tocar(depois, Math.max(0, duracao - desde), 0)
  return () => {
    for (const f of fontes) {
      f.stop()
      f.disconnect()
    }
  }
}

// ---------- a marca do Cereja Hero (fim da abertura e chegada ao menu) ----------
// Mais encorpados que os sons de 8 bits dos menus: camadas, filtros, estéreo e um reverb
// sintetizado, para a marca soar "grande".

// reverb: resposta de sala feita de ruído que decai, um por contexto de áudio
const reverbs = new WeakMap<AudioContext, AudioNode>()
function reverb(c: AudioContext) {
  let saida = reverbs.get(c)
  if (!saida) {
    const dur = 2.4
    const buf = c.createBuffer(2, Math.floor(c.sampleRate * dur), c.sampleRate)
    for (let canal = 0; canal < 2; canal++) {
      const d = buf.getChannelData(canal)
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3
    }
    const conv = c.createConvolver()
    conv.buffer = buf
    const volta = c.createGain()
    volta.gain.value = 0.5
    conv.connect(volta).connect(c.destination)
    saida = conv
    reverbs.set(c, saida)
  }
  return saida
}

// saída com um tanto de reverb (`molhado`, de 0 a 1)
function saidaMarca(c: AudioContext, molhado: number) {
  const g = c.createGain()
  g.connect(c.destination)
  const r = c.createGain()
  r.gain.value = molhado
  g.connect(r).connect(reverb(c))
  return g
}

// bumbo de música eletrônica, abafado (o "tum" da marca batendo no menu): uma senoide que cai
// rápido de 130 para 48 Hz (o "punch") e segue descendo até 36 Hz, com uma saturação leve para
// encorpar e um filtro em 220 Hz que tira todo o agudo
function bumbo(c: AudioContext, destino: AudioNode, t: number, volume: number) {
  const o = c.createOscillator()
  o.type = 'sine'
  o.frequency.setValueAtTime(130, t)
  o.frequency.exponentialRampToValueAtTime(48, t + 0.07)
  o.frequency.exponentialRampToValueAtTime(36, t + 0.5)
  const sat = c.createWaveShaper()
  const curva = new Float32Array(1024)
  for (let i = 0; i < curva.length; i++) curva[i] = Math.tanh(((i / (curva.length - 1)) * 2 - 1) * 1.2) / Math.tanh(1.2)
  sat.curve = curva
  const abafar = c.createBiquadFilter()
  abafar.type = 'lowpass'
  abafar.frequency.value = 220
  abafar.Q.value = Math.SQRT1_2
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(volume, t + 0.004)
  g.gain.setValueAtTime(volume, t + 0.08)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.75)
  o.connect(sat).connect(g).connect(abafar).connect(destino)
  o.start(t)
  o.stop(t + 0.8)
}

// 1. ondulação: a marca entra distorcida em faixas. O acorde de Mar de Mármara (Lá menor com
// sétima: Lá, Mi, Lá, Dó, Sol, Mi) passando por um flanger que ondula junto com a imagem. O
// efeito vai sumindo até a marca assentar (`dur`); aí o acorde fica limpo e mais duro (o filtro
// abre) e vai morrendo no reverb.
export function somOndulacao(dur: number) {
  const c = obterCtx()
  if (!c) return
  const t = c.currentTime
  const solida = t + dur // a marca assenta
  const fim = solida + 2.2
  const saida = saidaMarca(c, 0.45)

  // volume: entra rápido, segura, dá um acento quando a marca assenta e vai morrendo
  const g = c.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(0.09, t + 0.06)
  g.gain.setValueAtTime(0.09, solida - 0.02)
  g.gain.linearRampToValueAtTime(0.13, solida + 0.02)
  g.gain.exponentialRampToValueAtTime(0.0001, fim)
  g.connect(saida)

  // filtro: abafado enquanto ondula, abre de uma vez quando a marca assenta (o acorde "duro")
  const filtro = c.createBiquadFilter()
  filtro.type = 'lowpass'
  filtro.Q.value = 1.5
  filtro.frequency.setValueAtTime(1600, t)
  filtro.frequency.setValueAtTime(1600, solida - 0.02)
  filtro.frequency.exponentialRampToValueAtTime(5200, solida + 0.03)
  filtro.frequency.exponentialRampToValueAtTime(1400, fim)

  // flanger: uma cópia do som com atraso de poucos milissegundos que balança, com realimentação
  const atraso = c.createDelay(0.02)
  atraso.delayTime.value = 0.004
  const realim = c.createGain()
  realim.gain.setValueAtTime(0.75, t)
  realim.gain.linearRampToValueAtTime(0, solida)
  const molhado = c.createGain()
  molhado.gain.setValueAtTime(1, t)
  molhado.gain.linearRampToValueAtTime(0, solida)
  filtro.connect(g) // o som seco
  filtro.connect(atraso)
  atraso.connect(realim).connect(atraso)
  atraso.connect(molhado).connect(g)
  // o balanço do flanger: rápido e fundo no começo, acalmando junto com a distorção
  const lfo = c.createOscillator()
  lfo.frequency.setValueAtTime(7, t)
  lfo.frequency.exponentialRampToValueAtTime(1.5, solida)
  const fundo = c.createGain()
  fundo.gain.setValueAtTime(0.0032, t)
  fundo.gain.linearRampToValueAtTime(0, solida)
  lfo.connect(fundo).connect(atraso.delayTime)
  lfo.start(t)
  lfo.stop(solida + 0.05)

  const notas = [45, 52, 57, 60, 67, 76]
  notas.forEach((midi, i) => {
    for (const desafino of [-6, 6]) {
      const o = c.createOscillator()
      o.type = 'sawtooth'
      o.frequency.value = hz(midi)
      o.detune.value = desafino
      const p = c.createStereoPanner()
      p.pan.value = ((i / (notas.length - 1)) * 2 - 1) * 0.5 * Math.sign(desafino)
      o.connect(p).connect(filtro)
      o.start(t)
      o.stop(fim + 0.05)
    }
  })
}

// 2. a marca caindo até o lugar dela no menu: o bumbo quando ela bate, `daqui` segundos
export function somImpacto(daqui: number) {
  const c = obterCtx()
  if (!c) return
  // quase seco: o bumbo eletrônico é curto e direto, com só um pouco de sala
  bumbo(c, saidaMarca(c, 0.12), c.currentTime + 0.01 + daqui, 0.7)
}
