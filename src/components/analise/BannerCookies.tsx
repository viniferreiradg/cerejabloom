'use client'

import Link from 'next/link'
import { useSyncExternalStore } from 'react'
import { EVENTO_CONSENTIMENTO, lerConsentimento, salvarConsentimento } from './consentimento'
import estilos from './BannerCookies.module.css'

function assinar(avisar: () => void) {
  window.addEventListener(EVENTO_CONSENTIMENTO, avisar)
  return () => window.removeEventListener(EVENTO_CONSENTIMENTO, avisar)
}

// Banner flutuante no rodapé da tela; some depois que a pessoa escolhe e não volta mais.
// No servidor fica fechado (a escolha só existe no navegador).
// `politica`: página de privacidade do lugar (o site ou a lojinha).
export default function BannerCookies({ politica = '/privacidade' }: { politica?: string }) {
  const aberto = useSyncExternalStore(
    assinar,
    () => lerConsentimento() === null,
    () => false,
  )

  if (!aberto) return null

  return (
    <div className={estilos.banner} role="region" aria-label="Aviso de cookies">
      <p className={estilos.texto}>
        Usamos cookies para entender como as pessoas usam o site e deixar a sua visita melhor.{' '}
        <Link href={politica} className={estilos.link}>
          Política de privacidade
        </Link>
      </p>
      <div className={estilos.botoes}>
        <button type="button" className={estilos.recusar} onClick={() => salvarConsentimento('recusado')}>
          Recusar
        </button>
        <button type="button" className={estilos.aceitar} onClick={() => salvarConsentimento('aceito')}>
          Aceitar
        </button>
      </div>
    </div>
  )
}
