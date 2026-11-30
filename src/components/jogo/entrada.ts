// Com o que a pessoa está jogando agora: teclado, controle ou toque na tela.
// Muda sozinho conforme o último aperto, e o jogo mostra só os botões desse jeito.

export type ModoEntrada = 'teclado' | 'controle' | 'toque'

let modo: ModoEntrada | null = null
const ouvintes = new Set<() => void>()

export function modoEntrada(): ModoEntrada {
  if (modo) return modo
  return typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches ? 'toque' : 'teclado'
}

export function usarEntrada(novo: ModoEntrada) {
  if (novo === modoEntrada() && modo) return
  modo = novo
  ouvintes.forEach((f) => f())
}

export function assinarEntrada(f: () => void) {
  ouvintes.add(f)
  return () => {
    ouvintes.delete(f)
  }
}

// teclado e toque são percebidos aqui; o controle é percebido onde ele é lido (motor)
export function vigiarEntrada() {
  const tecla = (e: KeyboardEvent) => {
    if (e.isTrusted) usarEntrada('teclado') // as teclas "falsas" vêm do controle nos menus
  }
  const ponteiro = (e: PointerEvent) => usarEntrada(e.pointerType === 'touch' ? 'toque' : 'teclado')
  window.addEventListener('keydown', tecla)
  window.addEventListener('pointerdown', ponteiro)
  return () => {
    window.removeEventListener('keydown', tecla)
    window.removeEventListener('pointerdown', ponteiro)
  }
}
