import type { NextConfig } from 'next'
import { withPayload } from '@payloadcms/next/withPayload'
import path from 'path'

const nextConfig: NextConfig = {
  webpack: (config) => {
    config.resolve.alias = {
      ...config.resolve.alias,
      '@payload-config': path.resolve(process.cwd(), 'payload.config.ts'),
    }
    return config
  },
  // Links curtos que já estavam divulgados no site antigo (redes sociais,
  // bio do Spotify, etc.) — mantidos pra não quebrar o que já foi compartilhado.
  async redirects() {
    return [
      // o jogo nasceu em /jogo; o endereço ficou /game
      { source: '/jogo', destination: '/game', permanent: true },
      // a abertura nova foi testada em /game2 antes de virar a oficial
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
