'use client'

import { useEffect } from 'react'
import { carregarClarity } from './carregadores'
import { lerConsentimento } from './consentimento'

// Só aceita ID no formato esperado antes de colocar em script
const CLARITY = /^[a-z0-9]+$/i

// Jogo: só o Clarity (projeto próprio), sem banner de cookies. Carrega direto, a não ser
// que a pessoa já tenha recusado no banner do site ou da lojinha (mesma escolha guardada).
export default function AnaliseJogo() {
  const id = process.env.NEXT_PUBLIC_CLARITY_JOGO_ID
  const clarity = id && CLARITY.test(id) ? id : null

  useEffect(() => {
    if (clarity && lerConsentimento() !== 'recusado') carregarClarity(clarity)
  }, [clarity])

  return null
}
