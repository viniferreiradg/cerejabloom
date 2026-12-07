'use client'

import { limparConsentimento } from './consentimento'

// Apaga a escolha de cookies e reabre o banner
export default function ReverCookies() {
  return (
    <p>
      <button type="button" className="btn btn-sm" onClick={limparConsentimento}>
        Rever minha escolha de cookies
      </button>
    </p>
  )
}
