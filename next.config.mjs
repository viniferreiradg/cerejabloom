// Config em JavaScript puro (.mjs), sem TypeScript: na Hostinger o Next 16.5 não consegue
// carregar o next.config.ts embrulhado pelo build deles (ERR_MODULE_NOT_FOUND).
import { withPayload } from '@payloadcms/next/withPayload'
import path from 'path'

/** @type {import('next').NextConfig} */
const nextConfig = {
  webpack: (config) => {
    config.resolve.alias = {
      ...config.resolve.alias,
      '@payload-config': path.resolve(process.cwd(), 'payload.config.ts'),
    }
    return config
  },
  // cabeçalhos de segurança em todas as páginas: o site não abre dentro de página de outro
  // domínio (golpe de clique escondido), o navegador não "adivinha" tipo de arquivo, links para
  // fora não levam o endereço completo, e câmera, microfone e localização ficam desligados
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'self'" },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ]
  },
  // Links curtos que já estavam divulgados no site antigo (redes sociais,
  // bio do Spotify, etc.) — mantidos pra não quebrar o que já foi compartilhado.
  async redirects() {
    return [
      // o jogo nasceu em /jogo; o endereço ficou /game
      { source: '/jogo', destination: '/game', permanent: true },
      // o recrutamento foi testado em /game2 antes de ir para o /game
      { source: '/game2', destination: '/game', permanent: false },
      {
        source: '/mar-de-marmara',
        destination: 'https://ditto.fm/mar-de-marmara',
        permanent: false,
      },
      {
        source: '/presskit',
        destination:
          'https://drive.google.com/drive/folders/1YLFJCYAraAMsO8ciXwnYafeJr1R-mDuj?usp=drive_link',
        permanent: false,
      },
    ]
  },
}

export default withPayload(nextConfig)
