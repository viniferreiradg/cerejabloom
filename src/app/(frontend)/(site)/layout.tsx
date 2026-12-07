import Analise from '@/components/analise/Analise'
import BannerCookies from '@/components/analise/BannerCookies'
import { carregarSeo } from '@/lib/lojinha/seo'

// Páginas do site (fora do jogo e da lojinha): Clarity, GA4 e Pixel, com banner de cookies.
// O GA4 é o mesmo da lojinha (ID em Admin da lojinha → Configurações → SEO).
export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const gaId = await carregarSeo()
    .then((seo) => seo.googleAnalytics)
    .catch(() => null)

  return (
    <>
      {children}
      <Analise
        gaId={gaId}
        clarityId={process.env.NEXT_PUBLIC_CLARITY_SITE_ID}
        pixelId={process.env.NEXT_PUBLIC_META_PIXEL_ID}
      />
      <BannerCookies />
    </>
  )
}
