'use client'

import { limparConsentimento } from './consentimento'

// Apaga a escolha de cookies e reabre o banner
export default function ReverCookies({ className = 'btn btn-sm' }: { className?: string }) {
  return (
    <p>
      <button type="button" className={className} onClick={limparConsentimento}>
        Rever minha escolha de cookies
      </button>
    </p>
  )
}
