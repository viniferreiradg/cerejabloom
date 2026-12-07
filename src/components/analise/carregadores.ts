// Carrega os scripts do Clarity e do Pixel da Meta uma vez só (snippets oficiais).
type Janela = Window & { clarity?: unknown; fbq?: unknown; _fbq?: unknown }

function adicionarScript(src: string) {
  const s = document.createElement('script')
  s.async = true
  s.src = src
  document.head.appendChild(s)
}

export function carregarClarity(id: string) {
  const w = window as Janela
  if (w.clarity) return
  const fila: unknown[] = []
  const clarity = (...args: unknown[]) => fila.push(args)
  ;(clarity as unknown as { q: unknown[] }).q = fila
  w.clarity = clarity
  adicionarScript(`https://www.clarity.ms/tag/${id}`)
}

export function carregarPixel(id: string) {
  const w = window as Janela
  if (w.fbq) return
  type Fbq = ((...args: unknown[]) => void) & {
    callMethod?: (...args: unknown[]) => void
    queue: unknown[]
    push: Fbq
    loaded: boolean
    version: string
  }
  const fbq = function (...args: unknown[]) {
    if (fbq.callMethod) fbq.callMethod(...args)
    else fbq.queue.push(args)
  } as Fbq
  fbq.push = fbq
  fbq.loaded = true
  fbq.version = '2.0'
  fbq.queue = []
  w.fbq = fbq
  w._fbq = fbq
  adicionarScript('https://connect.facebook.net/en_US/fbevents.js')
  fbq('init', id)
  fbq('track', 'PageView')
}
