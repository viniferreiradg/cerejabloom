// Lançamento do Cereja Hero: até essa hora o /game mostra o contador; a partir dela, o jogo.
export const LANCAMENTO = Date.parse('2026-12-15T10:00:00-03:00') // 10h da manhã de Brasília

export const lancado = () => Date.now() >= LANCAMENTO

// hora do servidor, que a contagem usa no lugar do relógio do aparelho
export const agora = () => Date.now()
