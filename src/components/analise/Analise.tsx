'use client'

import Script from 'next/script'
import { useEffect, useRef } from 'react'
import { carregarClarity, carregarPixel } from './carregadores'
import { EVENTO_CONSENTIMENTO, lerConsentimento, type Consentimento } from './consentimento'

type Props = { gaId?: string | null; clarityId?: string | null; pixelId?: string | null }

// Só aceita IDs no formato esperado antes de colocar em script
const GA = /^G-[A-Z0-9]+$/i
const CLARITY = /^[a-z0-9]+$/i
const PIXEL = /^\d+$/

// GA4 em Consent Mode v2: carrega desde o início, mas sem cookies até a pessoa aceitar.
// Clarity e Pixel só carregam depois de "Aceitar" no banner.
export default function Analise({ gaId, clarityId, pixelId }: Props) {
  const ga = gaId && GA.test(gaId) ? gaId : null
  const clarity = clarityId && CLARITY.test(clarityId) ? clarityId : null
  const pixel = pixelId && PIXEL.test(pixelId) ? pixelId : null

  const liberado = useRef(false)

  useEffect(() => {
    const aplicar = (valor: Consentimento | null) => {
      // aceitou antes e recusou agora (pela página de privacidade): recarrega sem os scripts
      if (valor === 'recusado' && liberado.current) return window.location.reload()
      if (valor !== 'aceito') return
      liberado.current = true
      const w = window as Window & { gtag?: (...args: unknown[]) => void }
      w.gtag?.('consent', 'update', {
        analytics_storage: 'granted',
        ad_storage: 'granted',
        ad_user_data: 'granted',
        ad_personalization: 'granted',
      })
      if (clarity) carregarClarity(clarity)
      if (pixel) carregarPixel(pixel)
    }
    aplicar(lerConsentimento())
    const ouvir = (e: Event) => aplicar((e as CustomEvent<Consentimento>).detail)
    window.addEventListener(EVENTO_CONSENTIMENTO, ouvir)
    return () => window.removeEventListener(EVENTO_CONSENTIMENTO, ouvir)
  }, [clarity, pixel])

  if (!ga) return null
  return (
    <>
      <Script id="ga-consentimento" strategy="afterInteractive">
        {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;` +
          `var ok=false;try{ok=localStorage.getItem('cb-cookies')==='aceito'}catch(e){}` +
          `var v=ok?'granted':'denied';` +
          `gtag('consent','default',{analytics_storage:v,ad_storage:v,ad_user_data:v,ad_personalization:v});` +
          `gtag('js',new Date());gtag('config','${ga}');`}
      </Script>
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${ga}`} strategy="afterInteractive" />
    </>
  )
}
