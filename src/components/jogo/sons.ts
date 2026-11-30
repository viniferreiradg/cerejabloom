// Sons dos menus do jogo, sintetizados em onda quadrada como nos consoles de 8/16 bits.

export type SomMenu = 'mover' | 'escolher' | 'voltar' | 'negado'

// cada som: notas (Hz) tocadas em sequência, duração de cada uma e tipo de onda
const SONS: Record<SomMenu, { notas: number[]; dur: number; onda: OscillatorType; volume: number }> = {
  mover: { notas: [1320], dur: 0.04, onda: 'square', volume: 0.07 },
  escolher: { notas: [880, 1320, 1760], dur: 0.055, onda: 'square', volume: 0.08 },
  voltar: { notas: [1320, 880], dur: 0.06, onda: 'square', volume: 0.08 },
  negado: { notas: [180, 140], dur: 0.08, onda: 'sawtooth', volume: 0.06 },
}

let ctx: AudioContext | null = null

// No iPhone, o som do Web Audio sai como "toque" e some com a chave do silencioso.
// Marcando a sessão como "playback" ele toca como música (iOS 16.4+, Safari e Chrome).
export function liberarAudio() {
  const sessao = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
  if (sessao && sessao.type !== 'playback') sessao.type = 'playback'
}

export function tocarSom(nome: SomMenu) {
  try {
    liberarAudio()
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') ctx.resume()
  } catch {
    return // navegador sem áudio: segue em silêncio
  }
  const { notas, dur, onda, volume } = SONS[nome]
  const ini = ctx.currentTime + 0.005
  const ganho = ctx.createGain()
  ganho.connect(ctx.destination)
  notas.forEach((f, i) => {
    const t = ini + i * dur
    const o = ctx!.createOscillator()
    o.type = onda
    o.frequency.setValueAtTime(f, t)
    ganho.gain.setValueAtTime(volume, t)
    ganho.gain.setValueAtTime(0, t + dur * 0.9)
    o.connect(ganho)
    o.start(t)
    o.stop(t + dur)
  })
}
