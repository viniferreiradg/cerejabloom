// Escolha do banner de cookies, guardada no navegador. Vale para o site, a lojinha e o jogo
// (mesmo domínio). Sem escolha ainda = null.
export type Consentimento = 'aceito' | 'recusado'

const CHAVE = 'cb-cookies'
export const EVENTO_CONSENTIMENTO = 'cb-consentimento'

export function lerConsentimento(): Consentimento | null {
  try {
    const valor = localStorage.getItem(CHAVE)
    return valor === 'aceito' || valor === 'recusado' ? valor : null
  } catch {
    return null
  }
}

export function salvarConsentimento(valor: Consentimento) {
  try {
    localStorage.setItem(CHAVE, valor)
  } catch {}
  window.dispatchEvent(new CustomEvent(EVENTO_CONSENTIMENTO, { detail: valor }))
}

export function limparConsentimento() {
  try {
    localStorage.removeItem(CHAVE)
  } catch {}
  window.dispatchEvent(new CustomEvent(EVENTO_CONSENTIMENTO, { detail: null }))
}
