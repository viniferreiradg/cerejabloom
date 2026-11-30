import type { MetadataRoute } from 'next'

// O que o Google pode ler: o site todo, menos os painéis e a ferramenta interna do jogo.
// /api fica liberado porque as imagens do site são servidas por lá (/api/media/...),
// e /game/card também, porque é a imagem de prévia dos links compartilhados.
const SITE = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/admin', '/lojinha/admin', '/game/gravar'] },
    sitemap: [`${SITE}/sitemap.xml`, `${SITE}/lojinha/sitemap.xml`],
  }
}
