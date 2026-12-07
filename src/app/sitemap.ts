import type { MetadataRoute } from 'next'

// Mapa do site para o Google (a lojinha tem o próprio, em /lojinha/sitemap.xml).
const SITE = process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000'

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${SITE}/`, changeFrequency: 'weekly', priority: 1 },
    { url: `${SITE}/privacidade`, changeFrequency: 'yearly', priority: 0.2 },
    { url: `${SITE}/game`, changeFrequency: 'weekly', priority: 0.8, images: [`${SITE}/jogo/og-2.png`] },
  ]
}
