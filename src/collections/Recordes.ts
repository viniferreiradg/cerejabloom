import type { CollectionConfig } from 'payload'

// Placar do jogo (/jogo). Os recordes são gravados pelo próprio jogo, pelo
// servidor (src/lib/jogo/recordes.ts); aqui no admin dá para apagar algum
// nome indevido.
export const Recordes: CollectionConfig = {
  slug: 'recordes',
  labels: { singular: 'Recorde', plural: 'Recordes do jogo' },
  admin: {
    group: 'Jogo',
    useAsTitle: 'nome',
    defaultColumns: ['nome', 'pontos', 'musica', 'nivel', 'createdAt'],
  },
  access: {
    read: () => true,
    // só o servidor do jogo cria (com overrideAccess); ninguém cria pela API pública
    create: () => false,
  },
  fields: [
    { name: 'nome', type: 'text', label: 'Nome', required: true, maxLength: 10 },
    { name: 'pontos', type: 'number', label: 'Pontos', required: true, min: 0, index: true },
    { name: 'musica', type: 'text', label: 'Música (slug)', required: true, index: true },
    {
      name: 'nivel',
      type: 'select',
      label: 'Dificuldade',
      required: true,
      options: [
        { label: 'Fácil', value: 'facil' },
        { label: 'Médio', value: 'medio' },
        { label: 'Difícil', value: 'dificil' },
      ],
    },
    { name: 'conceito', type: 'text', label: 'Conceito', maxLength: 1 },
    { name: 'precisao', type: 'number', label: 'Precisão (%)', min: 0, max: 100 },
  ],
}
