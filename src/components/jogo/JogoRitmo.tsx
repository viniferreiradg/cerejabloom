'use client'

import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { salvarRecorde } from '@/app/(frontend)/game/actions'
import { chavePlacar, TOPO, type Placar } from '@/lib/jogo/placar'
import AberturaContra from './AberturaContra'
import MarcasIniciais from './MarcasIniciais'
import Invasao, { finalPronto, prepararFinal } from './Invasao'
import ClipeFundo from './ClipeFundo'
import { ampliar, ImagemPng, MARCA_HERO, MarcaChegando, useFundoFlores, type Marca } from './Marca'
import { assinarEntrada, modoEntrada, vigiarEntrada, type ModoEntrada } from './entrada'
import { compartilhar, copiarLink, gerarCard, noCelular, type DadosCard } from './compartilhar'
import { musicaMenu, somLetra, tocarSom, tocarVinheta } from './sons'
import {
  carregarPng,
  MotorJogo,
  NOMES_CONTROLE,
  semAcento as px,
  TECLAS,
  type EstadoTreino,
  type Nivel,
  type Resultado,
} from './motor'

export type MusicaJogo = {
  slug: string
  titulo: string
  base: string
  guitarra: string
  mapa: string
  clipe?: string // vídeo em loop tocado mudo no fundo durante a partida
  fim?: number // segundo em que a partida acaba (sem ele, vai até o fim do áudio)
}

// música da lista; sem `musica` ela aparece bloqueada
export type FaixaJogo = { titulo: string; capa?: string; musica?: MusicaJogo }

type Tela =
  | 'inicio'
  | 'marcas'
  | 'intro'
  | 'abertura'
  | 'recordes'
  | 'musicas'
  | 'niveis'
  | 'carregando'
  | 'convite'
  | 'treino'
  | 'treinoFim'
  | 'ajuste'
  | 'jogando'
  | 'fim'
  | 'creditos'

// telas em que a pista está rodando (música dos menus desligada, controle nas colunas)
const EM_PARTIDA: Tela[] = ['jogando', 'treino', 'ajuste']

const ANO = 2026 // ano de lançamento do jogo

const NIVEIS: { id: Nivel; nome: string }[] = [
  { id: 'facil', nome: 'Fácil' },
  { id: 'medio', nome: 'Médio' },
  { id: 'dificil', nome: 'Difícil' },
]

// música zerada (chegou ao fim, em qualquer dificuldade): abre a próxima da lista, uma vez só
const zerou = (slug: string) => `jogo:zerou:${slug}`

// em desenvolvimento, ?tudo no endereço abre todas as músicas para testar
const abrirTudo = () => process.env.NODE_ENV !== 'production' && new URLSearchParams(location.search).has('tudo')

// a primeira música está sempre aberta; cada outra abre quando a anterior foi zerada
function liberada(faixas: FaixaJogo[], i: number) {
  if (!faixas[i]?.musica) return false // depois da última não tem próxima
  if (i === 0 || abrirTudo()) return true
  const anterior = faixas[i - 1].musica
  return !!anterior && !!ler(zerou(anterior.slug))
}

// ---------- créditos ----------
const CREDITOS: { funcao: string; nome: string }[] = [
  { funcao: 'Produtor, designer e programador', nome: 'Vini Ferreira' },
  { funcao: 'Baterista', nome: 'Vini Ferreira' },
  { funcao: 'Vocalista', nome: 'Chovvve' },
  { funcao: 'Baixista', nome: 'Franciellen Berto' },
  { funcao: 'Tecladista', nome: 'Hyuri de Souza' },
  { funcao: 'Guitarrista', nome: 'Matheus Pires' },
]
const IMAGENS_DOS_CLIPES = ['Vitor Lopes - Arca Films', 'Wally Moraes - Lara Decker', 'Chovvve - Renato Machado']

// ---------- recrutamento: a banda procurando guitarrista ----------
// A cada música zerada um integrante fala, cada vez mais sério; depois da última música
// jogável vem o final, com o convite. O final aparece sozinho uma vez e depois fica no menu.
const VAGA_VISTA = 'jogo:vaga-vista'
const INSTAGRAM_DIRECT = 'https://ig.me/m/cerejabloom'
// o que é dito depois de cada música zerada (uma frase sorteada quando há mais de uma). Quem
// fala é sorteado, ver useIntegrante.
const DESAFIO = ['Você aceita o desafio de se tornar um Cereja Hero?']
const FALAS: string[][] = [
  ['Muito bom! Termine as outras 2 músicas e você vai ganhar um prêmio no final!'],
  [
    'Tamo de olho em você! A vaga de guitarrista continua aberta...',
    'Ó, a vaga de guitarrista não vai ficar aberta pra sempre...',
    'Tô vendo tudo daqui. Mais uma dessa e a gente conversa.',
  ],
]

// índice da última música que já dá para jogar (o final vem depois dela)
const ultimaJogavel = (faixas: FaixaJogo[]) => faixas.findLastIndex((f) => f.musica)

// "chamar um amigo guitarrista": copia o link do jogo para a pessoa mandar para o amigo
async function chamarAmigo() {
  try {
    await navigator.clipboard.writeText(`${location.origin}/game`)
    return true
  } catch {
    return false // sem permissão de copiar
  }
}

// já viu o dialog "me ensina / já sei jogar" (ele só aparece uma vez)
const CONVITE_VISTO = 'jogo:convite-visto'

function ler(chave: string) {
  try {
    return localStorage.getItem(chave)
  } catch {
    return null
  }
}

const ouvintes = new Set<() => void>()

function gravar(chave: string, valor: string) {
  try {
    localStorage.setItem(chave, valor)
  } catch {
    /* sem armazenamento: segue sem lembrar */
  }
  ouvintes.forEach((f) => f())
}

function assinar(f: () => void) {
  ouvintes.add(f)
  return () => ouvintes.delete(f)
}

// valor guardado no navegador (no servidor é sempre null)
function useGuardado(chave: string) {
  return useSyncExternalStore(
    assinar,
    () => ler(chave),
    () => null,
  )
}

// nos menus, o controle vira teclado: direcional = setas, X (botão de baixo) = Enter,
// bolinha (botão da direita) = Esc. Desligado durante a partida, quando os botões são
// as colunas (o Start, que pausa, fica com o motor do jogo).
const CONTROLE_MENU: Record<number, string> = {
  12: 'ArrowUp',
  13: 'ArrowDown',
  14: 'ArrowLeft',
  15: 'ArrowRight',
  0: 'Enter',
  1: 'Escape',
}

function useControleNosMenus(ativo: boolean) {
  useEffect(() => {
    if (!ativo) return
    let raf = 0
    let antes = new Set<string>()
    const ler = () => {
      raf = requestAnimationFrame(ler)
      const agora = new Set<string>()
      for (const p of navigator.getGamepads?.() ?? []) {
        if (!p) continue
        for (const [b, tecla] of Object.entries(CONTROLE_MENU)) if (p.buttons[+b]?.pressed) agora.add(tecla)
        // alavanca esquerda também anda pelos menus
        if ((p.axes[1] ?? 0) < -0.6) agora.add('ArrowUp')
        if ((p.axes[1] ?? 0) > 0.6) agora.add('ArrowDown')
        if ((p.axes[0] ?? 0) < -0.6) agora.add('ArrowLeft')
        if ((p.axes[0] ?? 0) > 0.6) agora.add('ArrowRight')
      }
      for (const tecla of agora) {
        if (!antes.has(tecla)) window.dispatchEvent(new KeyboardEvent('keydown', { key: tecla, code: tecla }))
      }
      antes = agora
    }
    // os botões que já estavam apertados ao entrar não contam (ex.: o X que acabou a partida)
    for (const p of navigator.getGamepads?.() ?? []) {
      if (!p) continue
      for (const [b, tecla] of Object.entries(CONTROLE_MENU)) if (p.buttons[+b]?.pressed) antes.add(tecla)
    }
    raf = requestAnimationFrame(ler)
    return () => cancelAnimationFrame(raf)
  }, [ativo])
}

// jeito de jogar agora (teclado, controle ou toque); muda com o último aperto
function useModoEntrada() {
  return useSyncExternalStore(assinarEntrada, modoEntrada, () => 'teclado' as ModoEntrada)
}

// ---------- textos do tutorial ----------

function Botoes({ entrada, cols }: { entrada: ModoEntrada; cols: number[] }) {
  const nomes = entrada === 'controle' ? NOMES_CONTROLE : TECLAS
  return (
    <>
      {cols.map((c) => (
        <kbd key={c} className="jogo__tecla">
          {nomes[c]}
        </kbd>
      ))}
    </>
  )
}

function TextoTreino({ estado, entrada, nivel }: { estado: EstadoTreino; entrada: ModoEntrada; nivel: Nivel }) {
  const toque = entrada === 'toque'
  const nCol = nivel === 'facil' ? 3 : nivel === 'medio' ? 4 : 5
  const titulo = {
    encaixe: 'Encaixe a flor',
    colunas: 'Cada coluna, um botão',
    longa: 'Flor com rastro',
    acorde: 'Duas flores juntas',
  }[estado.etapa]
  const texto = {
    encaixe: toque ? (
      'Quando a flor encaixar na silhueta, toque nela'
    ) : (
      <>
        Quando a flor encaixar na silhueta, aperte <Botoes entrada={entrada} cols={[0]} />
      </>
    ),
    colunas: toque ? (
      'Toque na silhueta de cada flor que chegar'
    ) : (
      <>
        {px('Aperte o botão da coluna:')} <Botoes entrada={entrada} cols={Array.from({ length: nCol }, (_, c) => c)} />
      </>
    ),
    longa: toque ? (
      'Toque e deixe o dedo até o rastro acabar'
    ) : (
      <>
        Aperte <Botoes entrada={entrada} cols={[1]} /> {px('e segure até o rastro acabar')}
      </>
    ),
    acorde: toque ? 'Use dois dedos, um em cada flor' : 'Aperte os dois botões ao mesmo tempo',
  }[estado.etapa]
  return (
    <div key={`${estado.indice}-${estado.repetindo}`} className="jogo__treino">
      <span className="jogo__treino-passo">
        {estado.indice + 1}/{estado.total}
      </span>
      <strong className="jogo__treino-titulo">{estado.repetindo ? 'Quase! De novo' : px(titulo)}</strong>
      <span className="jogo__treino-texto">{typeof texto === 'string' ? px(texto) : texto}</span>
    </div>
  )
}

// quem fez o jogo, no rodapé do menu: a produtora e a banda, cada uma com o link do site
function AssinaturaJogo() {
  return (
    <>
      <a href="https://joycombo.com.br/" target="_blank" rel="noopener noreferrer">
        Joycombo
      </a>{' '}
      &amp;{' '}
      <a href="https://www.cerejabloom.com.br" target="_blank" rel="noopener noreferrer">
        Cereja Bloom
      </a>
    </>
  )
}

// ---------- "Conheça a banda" (clicando na marca ou na banda, no menu) ----------

const LINKS_BANDA = [
  { rotulo: 'Site', href: '/' },
  { rotulo: 'Instagram', href: 'https://www.instagram.com/cerejabloom' },
  { rotulo: 'Spotify', href: 'https://open.spotify.com/intl-pt/artist/3ncaDAia7CJQooNn4XasjY' },
  { rotulo: 'YouTube', href: 'https://www.youtube.com/@CerejaBloom' },
]

function DialogoBanda({ fechar }: { fechar: () => void }) {
  const fecharRef = useRef(fechar)
  useEffect(() => {
    fecharRef.current = fechar
  })
  useEffect(() => {
    // com o dialog aberto, as teclas (e o controle) não chegam no menu de trás
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Tab') return
      e.stopImmediatePropagation()
      if (['Escape', 'Backspace', 'Enter', ' '].includes(e.key) && (e.target as HTMLElement)?.tagName !== 'A') {
        e.preventDefault()
        tocarSom('voltar')
        fecharRef.current()
      }
    }
    window.addEventListener('keydown', tecla, true)
    return () => window.removeEventListener('keydown', tecla, true)
  }, [])
  return (
    <div
      className="jogo__dialogo"
      role="dialog"
      aria-modal="true"
      aria-labelledby="jogo-banda-titulo"
      onClick={(e) => {
        // clicar fora da caixa fecha
        if (e.target === e.currentTarget) {
          tocarSom('voltar')
          fechar()
        }
      }}
    >
      <div className="jogo__dialogo-caixa jogo__sobre-banda">
        <h2 id="jogo-banda-titulo" className="jogo__titulo">
          {px('Conheça a banda')}
        </h2>
        <Image
          className="jogo__sobre-banda-foto"
          src="/jogo/banda/foto.webp"
          alt="A Cereja Bloom com os instrumentos na frente de um carro com o porta-malas aberto, à noite"
          width={1500}
          height={900}
          unoptimized // a foto vai como está, sem a recompressão do Next (que baixa a qualidade)
        />
        <div className="jogo__sobre-banda-texto">
          <p>
            A Cereja Bloom nasceu do encontro de artistas da cena independente, vindos de bandas como Não É
            Mais Inverno, Rivokill, Simetria e Casebre e do projeto solo Chovvve. Desde 2024, a banda compõe
            tudo em conjunto, em encontros semanais.
          </p>
          <p>
            O som parte do indie, do shoegaze e da neopsicodelia, com órgão e timbres analógicos setentistas,
            e as letras falam de afetos, ciclos e transformações. Já são três singles, “Desaforo”, “Souvenir”
            e “Mar de Mármara”, e o primeiro EP sai em 2027.
          </p>
        </div>
        <nav className="jogo__sobre-banda-links" aria-label="Links da banda">
          {LINKS_BANDA.map((l) => (
            <a key={l.rotulo} href={l.href} target="_blank" rel="noopener noreferrer">
              {l.rotulo}
            </a>
          ))}
        </nav>
        <button
          type="button"
          className="jogo__voltar jogo__voltar--dialogo"
          onClick={() => {
            tocarSom('voltar')
            fechar()
          }}
          autoFocus
        >
          Fechar
        </button>
      </div>
    </div>
  )
}

// ---------- dialog depois do carregando ----------

function DialogoComoJogar({
  subtitulo,
  ensinar,
  jogar,
}: {
  subtitulo: string
  ensinar: () => void
  jogar: () => void
}) {
  const [marcado, setMarcado] = useState(0)
  const atual = useRef({ marcado, acoes: [ensinar, jogar] })
  useEffect(() => {
    atual.current = { marcado, acoes: [ensinar, jogar] }
  })
  const escolher = (i: number) => {
    tocarSom('escolher')
    atual.current.acoes[i]()
  }
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault()
        tocarSom('mover')
        setMarcado((m) => 1 - m)
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        escolher(atual.current.marcado)
      }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [])
  return (
    <div className="jogo__dialogo" role="dialog" aria-modal="true" aria-label="Como jogar">
      <div className="jogo__dialogo-caixa">
        <span className="jogo__subtitulo">{subtitulo}</span>
        <h2 className="jogo__titulo">Tudo pronto!</h2>
        <button
          type="button"
          className="jogo__destaque"
          aria-current={marcado === 0}
          onMouseEnter={() => setMarcado(0)}
          onClick={() => escolher(0)}
        >
          Me ensina a jogar
        </button>
        <button
          type="button"
          className="jogo__opcao"
          aria-current={marcado === 1}
          onMouseEnter={() => setMarcado(1)}
          onClick={() => escolher(1)}
        >
          {px('Já sei jogar')}
        </button>
      </div>
    </div>
  )
}

// botões do convite no fim do recrutamento: os grandes (vermelhos, como o "Me ensina a jogar")
// e, depois, as opções normais; setas mudam o marcado, Enter escolhe
type BotaoConvite = { rotulo: string; escolher: () => void; grande?: boolean; volta?: boolean }

function BotoesConvite({ itens }: { itens: BotaoConvite[] }) {
  const [marcado, setMarcado] = useState(0)
  const atual = useRef({ marcado, itens })
  useEffect(() => {
    atual.current = { marcado, itens }
  })
  const escolher = (i: number) => {
    const item = atual.current.itens[i]
    tocarSom(item.volta ? 'voltar' : 'escolher')
    item.escolher()
  }
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      const n = atual.current.itens.length
      if (['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'].includes(e.key)) {
        e.preventDefault()
        tocarSom('mover')
        const passo = e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? n - 1 : 1
        setMarcado((m) => (m + passo) % n)
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        escolher(atual.current.marcado)
      }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [])
  return (
    <>
      {itens.map((item, i) => (
        <button
          key={item.rotulo}
          type="button"
          className={item.grande ? 'jogo__destaque' : 'jogo__opcao'}
          aria-current={marcado === i}
          onMouseEnter={() => setMarcado(i)}
          onClick={() => escolher(i)}
        >
          {px(item.rotulo)}
        </button>
      ))}
    </>
  )
}

// ---------- menu de videogame: ↑ ↓ escolhem, Enter confirma, ← → mudam valores ----------

type ItemMenu = {
  rotulo: React.ReactNode
  escolher?: () => void
  lado?: (direcao: -1 | 1) => void
  bloqueado?: boolean
  aoMarcar?: () => void
  volta?: boolean // som de voltar em vez do de confirmar
  separado?: boolean // um respiro acima (ex.: "Voltar" depois da lista)
  aoNegar?: () => void // tentou escolher uma opção bloqueada
}

// cadeado (pixelarticons, licença MIT: github.com/halfmage/pixelarticons)
function Cadeado() {
  return (
    <svg className="jogo__cadeado" viewBox="0 0 24 24" fill="currentColor" aria-label="bloqueada" role="img">
      <path d="M5 8h14v2H5zm0 12h14v2H5zM3 10h2v10H3zm16 0h2v10h-2zM7 4h2v4H7zm2-2h6v2H9zm6 2h2v4h-2z" />
    </svg>
  )
}

function confirmar(item: ItemMenu, el: HTMLElement | null) {
  if (item.bloqueado) {
    tocarSom('negado')
    negar(el)
    item.aoNegar?.()
    return
  }
  tocarSom(item.volta ? 'voltar' : 'escolher')
  item.escolher?.()
}

// opção bloqueada: treme e não faz nada
function negar(el: HTMLElement | null) {
  el?.animate(
    [
      { transform: 'translateX(0)' },
      { transform: 'translateX(-6px)' },
      { transform: 'translateX(6px)' },
      { transform: 'translateX(0)' },
    ],
    { duration: 240, easing: 'steps(4)' },
  )
}

// `centro`: opções centralizadas, com a seta dos dois lados da marcada
function MenuRetro({ itens, inicial = 0, centro }: { itens: ItemMenu[]; inicial?: number; centro?: boolean }) {
  const [marcado, setMarcado] = useState(inicial)
  const atual = useRef({ itens, marcado })
  const botoes = useRef<(HTMLButtonElement | null)[]>([])

  useEffect(() => {
    atual.current = { itens, marcado }
  })

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return
      const { itens: lista, marcado: m } = atual.current
      const item = lista[m]
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const n = (m + (e.key === 'ArrowDown' ? 1 : lista.length - 1)) % lista.length
        tocarSom('mover')
        setMarcado(n)
        lista[n].aoMarcar?.()
      } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && item?.lado) {
        e.preventDefault()
        tocarSom('mover')
        item.lado(e.key === 'ArrowLeft' ? -1 : 1)
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        if (item) confirmar(item, botoes.current[m])
      }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [])

  return (
    <ul className={centro ? 'jogo__menu jogo__menu--centro' : 'jogo__menu'}>
      {itens.map((item, i) => (
        <li
          key={i}
          className={item.separado ? 'jogo__item jogo__item--separado' : 'jogo__item'}
          style={{ '--i': i } as React.CSSProperties}
        >
          <button
            ref={(el) => {
              botoes.current[i] = el
            }}
            type="button"
            className="jogo__opcao"
            aria-current={i === marcado}
            aria-disabled={item.bloqueado || undefined}
            onMouseEnter={() => {
              if (i !== marcado) tocarSom('mover')
              setMarcado(i)
              item.aoMarcar?.()
            }}
            onFocus={() => setMarcado(i)}
            onClick={(e) => confirmar(item, e.currentTarget)}
          >
            {item.rotulo}
          </button>
        </li>
      ))}
    </ul>
  )
}

// marca da abertura padrão, antiga (a da abertura Contra está em Marca.tsx)
const MARCA_TOUR: Marca = { src: '/jogo/titulo/logo.png', alt: 'Cereja Tour', width: 160, height: 89 }

// caixa de diálogo de RPG antigo: retrato do integrante e o texto saindo letra por letra,
// com um bipe a cada letra. É tudo span para poder ficar dentro do botão da tela de entrada.
type Integrante = 'baterista' | 'baixista' | 'tecladista' | 'vocalista'
const TOM: Record<Integrante, number> = { baterista: 0.75, baixista: 0.9, tecladista: 1.1, vocalista: 1.35 }
// quem está desenhada olhando para a esquerda vira, para olhar para o texto da conversa
const OLHA_PRA_ESQUERDA: Integrante[] = ['baixista', 'vocalista']
const LETRA = 45 // ms por letra
const PAUSA = 280 // ms a mais depois de pontuação

// retrato da caixa de fala: perto de 11% da altura da tela (entre 64 e 96 px)
function Retrato({ src, virar, onPronto }: { src: string; virar?: boolean; onPronto?: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const pronto = useRef(onPronto)
  useEffect(() => {
    pronto.current = onPronto
  })
  useEffect(() => {
    const cv = ref.current!
    let img: HTMLImageElement | null = null
    const desenhar = () => {
      if (!img) return
      const dpr = devicePixelRatio || 1
      const alvo = Math.min(96, Math.max(64, innerHeight * 0.11))
      const k = Math.max(1, Math.round((alvo * dpr) / img.width))
      ampliar(img, k, cv)
      cv.style.width = `${cv.width / dpr}px`
      cv.style.height = `${cv.height / dpr}px`
    }
    let vivo = true
    carregarPng(src).then((i) => {
      if (!vivo) return
      img = i
      desenhar()
      pronto.current?.()
    })
    addEventListener('resize', desenhar)
    return () => {
      vivo = false
      removeEventListener('resize', desenhar)
    }
  }, [src])
  return (
    <canvas
      ref={ref}
      className={virar ? 'jogo__fala-rosto jogo__fala-rosto--virado' : 'jogo__fala-rosto'}
      aria-hidden="true"
    />
  )
}

// cada aparição (0 = entrada, 1 = depois da 1ª música, 2 = depois da 2ª) é de um integrante,
// sorteado a cada visita e sem repetir: são três aparições, então um dos quatro fica de fora.
// No servidor a ordem é fixa; o sorteio entra depois da hidratação.
const ELENCO: Integrante[] = ['baterista', 'baixista', 'tecladista', 'vocalista']
let sorteados: Integrante[] | null = null
function sortearElenco() {
  if (!sorteados) {
    sorteados = [...ELENCO]
    for (let i = sorteados.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[sorteados[i], sorteados[j]] = [sorteados[j], sorteados[i]]
    }
  }
  return sorteados
}
const semMudanca = () => () => {}
function useIntegrante(aparicao: number) {
  return useSyncExternalStore(semMudanca, sortearElenco, () => ELENCO)[aparicao % ELENCO.length]
}

// fala com a frase sorteada uma vez, quando a caixa aparece
function FalaSorteada({ aparicao, textos, atraso }: { aparicao: number; textos: string[]; atraso?: number }) {
  const quem = useIntegrante(aparicao)
  const [texto] = useState(() => textos[Math.floor(Math.random() * textos.length)])
  return <Fala key={quem} quem={quem} texto={px(texto)} atraso={atraso} />
}

function Fala({ quem, texto, atraso = 0.6 }: { quem: Integrante; texto: string; atraso?: number }) {
  const [n, setN] = useState(0)
  // a caixa só abre (e começa a escrever) com o retrato já carregado, para não aparecer vazia
  const [pronto, setPronto] = useState(false)
  useEffect(() => {
    if (!pronto) return
    let id: ReturnType<typeof setTimeout>
    let i = 0
    const proxima = () => {
      i++
      setN(i)
      const letra = texto[i - 1]
      if (letra.trim()) somLetra(TOM[quem])
      if (i < texto.length) id = setTimeout(proxima, LETRA + ('.,?!'.includes(letra) ? PAUSA : 0))
    }
    // começa a escrever depois que a caixa termina de abrir
    id = setTimeout(proxima, (atraso + 0.3) * 1000)
    return () => clearTimeout(id)
  }, [quem, texto, atraso, pronto])

  return (
    <span
      className={pronto ? 'jogo__fala' : 'jogo__fala jogo__fala--esperando'}
      style={{ '--atraso': `${atraso}s` } as React.CSSProperties}
    >
      <Retrato
        src={`/jogo/abertura/rosto-${quem}.png`}
        virar={OLHA_PRA_ESQUERDA.includes(quem)}
        onPronto={() => setPronto(true)}
      />
      <span className="jogo__fala-texto" role="text" aria-label={texto}>
        <span aria-hidden="true">{texto.slice(0, n)}</span>
        {/* o resto já ocupa o lugar, invisível, para a caixa não mudar de tamanho */}
        <span className="jogo__fala-resto" aria-hidden="true">
          {texto.slice(n)}
        </span>
      </span>
    </span>
  )
}

function LogoPequeno({ marca }: { marca: Marca }) {
  return (
    <div className="jogo__logo jogo__logo--sm">
      <Image {...marca} alt={marca.alt} unoptimized />
    </div>
  )
}

// número que sobe até o valor, como placar de fliperama
function useContagem(alvo: number, duracao = 1200) {
  const [valor, setValor] = useState(0)
  useEffect(() => {
    let raf = 0
    const ini = performance.now()
    const passo = (agora: number) => {
      const p = Math.min(1, (agora - ini) / duracao)
      setValor(Math.round(alvo * p))
      if (p < 1) raf = requestAnimationFrame(passo)
    }
    raf = requestAnimationFrame(passo)
    return () => cancelAnimationFrame(raf)
  }, [alvo, duracao])
  return valor
}

// ---------- placar da tela de entrada: música e dificuldade escolhíveis ----------

function PainelRecordes({ faixas, placar }: { faixas: FaixaJogo[]; placar: Placar }) {
  const musicas = faixas.flatMap((f) => (f.musica ? [f.musica] : []))
  const [m, setM] = useState(0)
  const [n, setN] = useState(1)
  const musica = musicas[m]
  const nivel = NIVEIS[n]
  const lista = musica ? (placar[chavePlacar(musica.slug, nivel.id)] ?? []) : []

  const trocarNivel = (d: number) => {
    tocarSom('mover')
    setN((x) => (x + d + NIVEIS.length) % NIVEIS.length)
  }
  const trocarMusica = (d: number) => {
    tocarSom('mover')
    setM((x) => (x + d + musicas.length) % musicas.length)
  }

  // ← → trocam a dificuldade
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        tocarSom('mover')
        setN((x) => (x + (e.key === 'ArrowLeft' ? -1 : 1) + NIVEIS.length) % NIVEIS.length)
      }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [])

  if (!musica) return null
  return (
    <section className="jogo__recordes" aria-label="Recordes">
      <h2 className="jogo__recordes-titulo">Recordes</h2>
      <div className="jogo__seletor">
        {musicas.length > 1 && (
          <button type="button" onClick={() => trocarMusica(-1)} aria-label="Música anterior">
            ‹
          </button>
        )}
        <span key={musica.slug} className="jogo__muda">
          {px(musica.titulo)}
        </span>
        {musicas.length > 1 && (
          <button type="button" onClick={() => trocarMusica(1)} aria-label="Próxima música">
            ›
          </button>
        )}
      </div>
      <div className="jogo__abas" role="group" aria-label="Dificuldade">
        {NIVEIS.map((x, i) => (
          <button key={x.id} type="button" aria-pressed={i === n} onClick={() => trocarNivel(i - n)}>
            {px(x.nome)}
          </button>
        ))}
      </div>
      <ol key={`${musica.slug}:${nivel.id}`} className="jogo__lista">
        {/* sempre 10 linhas, como nos fliperamas; as vagas aparecem tracejadas */}
        {Array.from({ length: TOPO }, (_, i) => lista[i]).map((r, i) => (
          <li key={i} className={r ? undefined : 'jogo__vaga'} style={{ '--i': i } as React.CSSProperties}>
            <span>{String(i + 1).padStart(2, '0')}</span>
            <span>{r ? r.nome : '----------'}</span>
            <span>{r ? r.pontos.toLocaleString('pt-BR') : '0'}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}

// ---------- nome do jogador no fim da partida ----------

function GravarNome({
  musica,
  nivel,
  resultado,
  aoSalvar,
  aoDigitar,
  aoTerminar,
}: {
  musica: string
  nivel: Nivel
  resultado: Resultado
  aoSalvar: (lista: Placar[string]) => void
  aoDigitar: (nome: string) => void
  aoTerminar: () => void
}) {
  const [nome, setNome] = useState('')
  const [estado, setEstado] = useState<'digitando' | 'salvando' | 'salvo'>('digitando')
  const [aviso, setAviso] = useState('')
  const [posicao, setPosicao] = useState(0)

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault()
    if (estado !== 'digitando') return
    if (!nome.trim()) {
      tocarSom('negado')
      setAviso('Escreva um nome')
      return
    }
    setEstado('salvando')
    const r = await salvarRecorde({
      nome,
      pontos: resultado.pontos,
      musica,
      nivel,
      conceito: resultado.conceito,
      precisao: resultado.precisao * 100,
    })
    if (!r.ok) {
      tocarSom('negado')
      setAviso(r.erro)
      setEstado('digitando')
      aoTerminar() // mesmo sem placar, dá para compartilhar
      return
    }
    tocarSom('escolher')
    setPosicao(r.posicao)
    setEstado('salvo')
    aoSalvar(r.lista)
    aoTerminar()
  }

  if (estado === 'salvo') {
    return <p className="jogo__salvo jogo__muda">{px(`Você ficou em ${posicao}º lugar!`)}</p>
  }
  return (
    <form className="jogo__nome" onSubmit={enviar}>
      <label htmlFor="jogo-nome">Seu nome</label>
      <div className="jogo__nome-linha">
        <input
          id="jogo-nome"
          value={nome}
          maxLength={10}
          autoComplete="off"
          spellCheck={false}
          autoFocus
          disabled={estado === 'salvando'}
          onChange={(e) => {
            setAviso('')
            const limpo = px(e.target.value)
              .toUpperCase()
              .replace(/[^A-Z0-9 ]/g, '')
            setNome(limpo)
            aoDigitar(limpo.trim())
          }}
        />
        <button type="submit" disabled={estado === 'salvando'}>
          {estado === 'salvando' ? '...' : 'Salvar'}
        </button>
      </div>
      {aviso && <p className="jogo__dica jogo__muda">{px(aviso)}</p>}
    </form>
  )
}

export default function JogoRitmo({
  faixas,
  placarInicial,
  abertura = 'padrao',
  recrutamento = false,
}: {
  faixas: FaixaJogo[]
  placarInicial: Placar
  // 'contra': abertura em homenagem a Contra: Hard Corps antes da tela de entrada
  abertura?: 'padrao' | 'contra'
  // a banda chama quem zera as músicas para ser o guitarrista (teste em /game2)
  recrutamento?: boolean
}) {
  const router = useRouter()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const motorRef = useRef<MotorJogo | null>(null)
  const [musica, setMusica] = useState<MusicaJogo | null>(null)
  const [carregada, setCarregada] = useState<string | null>(null)
  const [falha, setFalha] = useState<string | null>(null)
  const [tela, setTela] = useState<Tela>('inicio')
  const marca = abertura === 'contra' ? MARCA_HERO : MARCA_TOUR
  const [tutorialDoMenu, setTutorialDoMenu] = useState(false) // tutorial aberto pelo menu, não pelo dialog
  const [subindo, setSubindo] = useState(false) // opções do menu Contra subindo: tela sem rolagem
  const [bandaAberta, setBandaAberta] = useState(false) // dialog "Conheça a banda"
  const [chegada, setChegada] = useState(false) // logo entrando junto com a vinheta (só na 1ª vez)
  const [pausado, setPausado] = useState(false)
  const [nivelEscolhido, setNivel] = useState<Nivel | null>(null)
  const [ajusteEscolhido, setAjuste] = useState<number | null>(null)
  const [avisoAjuste, setAvisoAjuste] = useState('') // resultado do último ajuste de atraso
  const [focoAjuste, setFocoAjuste] = useState(false) // voltou do ajuste: o menu abre nele
  const [resultado, setResultado] = useState<Resultado | null>(null)
  const [novoRecorde, setNovoRecorde] = useState(false)
  const [desbloqueou, setDesbloqueou] = useState<string | null>(null) // música aberta por esta partida
  // final do recrutamento depois da última música: a pontuação aparece normal ('esperando')
  // e logo começa a "invasão" por cima dela ('ativa')
  const [invasao, setInvasao] = useState<'nao' | 'esperando' | 'ativa'>('nao')
  const [avisoAmigo, setAvisoAmigo] = useState('') // "link copiado" na tela da vaga
  const [primeiraZerada, setPrimeiraZerada] = useState(false) // zerou esta música agora, pela 1ª vez
  const [placar, setPlacar] = useState(placarInicial)
  const [nomeJogador, setNomeJogador] = useState('')
  const [avisoEnvio, setAvisoEnvio] = useState('')
  // aviso de música bloqueada; `n` muda a cada tentativa para a animação repetir
  const [avisoBloqueio, setAvisoBloqueio] = useState<{ texto: string; n: number; i: number } | null>(null)
  // o aviso de música trancada some sozinho
  useEffect(() => {
    if (!avisoBloqueio) return
    const some = setTimeout(() => setAvisoBloqueio(null), 2400)
    return () => clearTimeout(some)
  }, [avisoBloqueio])
  const [dialogo, setDialogo] = useState(false)
  const [previa, setPrevia] = useState<string | null>(null)
  const raizRef = useRef<HTMLDivElement>(null)

  // só no desenvolvimento: /game?zerar apaga o progresso deste navegador (músicas zeradas,
  // tutorial visto, recordes pessoais, final visto) e recarrega como jogador novo
  useEffect(() => {
    // no site só vale junto com ?teste (/game?teste&zerar)
    const params = new URLSearchParams(location.search)
    const teste = params.has('teste')
    if (!params.has('zerar') || (process.env.NODE_ENV === 'production' && !teste)) return
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith('jogo:'))
        .forEach((k) => localStorage.removeItem(k))
    } catch {
      /* sem acesso ao armazenamento: nada a apagar */
    }
    location.replace(location.pathname + (teste ? '?teste' : ''))
  }, [])
  const cardRef = useRef<{ chave: string; blob: Blob } | null>(null)
  const entrada = useModoEntrada()
  useEffect(vigiarEntrada, [])
  const pontosNaTela = useContagem(resultado?.pontos ?? 0)

  const nivelGuardado = useGuardado('jogo:nivel') as Nivel | null
  const nivel: Nivel = nivelEscolhido ?? (NIVEIS.some((x) => x.id === nivelGuardado) ? nivelGuardado! : 'medio')
  const ajusteGuardado = useGuardado('jogo:ajuste')
  const [estadoTreino, setEstadoTreino] = useState<EstadoTreino | null>(null)
  const ajuste = ajusteEscolhido ?? (Number(ajusteGuardado) || 0)
  const recordeGuardado = useGuardado(`jogo:recorde:${musica?.slug}:${nivel}`)
  const recorde = recordeGuardado ? Number(recordeGuardado) : null
  const pronto = !!musica && carregada === musica.slug
  const falhou = !!musica && falha === musica.slug

  useEffect(() => {
    const motor = new MotorJogo(canvasRef.current!)
    motorRef.current = motor
    motor.onPausa = setPausado
    motor.onTreino = setEstadoTreino
    motor.onFimTreino = () => setTela('treinoFim')
    motor.onFimAjuste = (ms) => {
      if (ms !== null) {
        setAjuste(ms)
        gravar('jogo:ajuste', String(ms))
      }
      setAvisoAjuste(
        ms === null
          ? 'Não deu para medir. Tente de novo, apertando junto com o tique.'
          : ms === 0
            ? 'Sem atraso: 0 ms. Está tudo no tempo.'
            : ms > 0
              ? `Você estava ${ms} ms atrasado. O jogo já foi ajustado.`
              : `Você estava ${-ms} ms adiantado. O jogo já foi ajustado.`,
      )
      setFocoAjuste(true)
      setTela('niveis')
    }
    return () => motor.destruir()
  }, [])

  // a música só é baixada quando é escolhida (e de novo a cada "Tentar de novo")
  const [tentativa, setTentativa] = useState(0)
  // fração baixada da carga atual; sem ela (tamanho ainda desconhecido), a barra anda sozinha
  const [baixado, setBaixado] = useState<{ chave: string; fracao: number } | null>(null)
  const chaveCarga = musica ? `${musica.slug}:${tentativa}` : ''
  const progresso = baixado?.chave === chaveCarga ? baixado.fracao : null
  useEffect(() => {
    if (!musica) return
    let vivo = true
    const chave = `${musica.slug}:${tentativa}`
    const aoProgredir = (fracao: number) => vivo && setBaixado({ chave, fracao })
    motorRef.current!.carregar(musica.base, musica.guitarra, musica.mapa, musica.fim, aoProgredir).then(
      () => vivo && setCarregada(musica.slug),
      () => vivo && setFalha(musica.slug),
    )
    return () => {
      vivo = false
    }
  }, [musica, tentativa])

  useEffect(() => {
    const motor = motorRef.current
    if (!motor || !musica) return
    motor.onFim = (r) => {
      const chave = `jogo:recorde:${musica.slug}:${nivel}`
      const antigo = Number(ler(chave)) || 0
      setNovoRecorde(r.pontos > antigo)
      if (r.pontos > antigo) gravar(chave, String(r.pontos))
      // zerou pela primeira vez: a próxima música da lista abre
      const i = faixas.findIndex((f) => f.musica?.slug === musica.slug)
      const proxima = faixas[i + 1]
      const fechada = proxima && !liberada(faixas, i + 1)
      const primeiraVez = !ler(zerou(musica.slug))
      if (primeiraVez) gravar(zerou(musica.slug), '1')
      const abriu = fechada && liberada(faixas, i + 1)
      // recrutamento: zerou a última música jogável -> o final com o convite (uma vez só)
      const final = recrutamento && i === ultimaJogavel(faixas) && !ler(VAGA_VISTA)
      setPrimeiraZerada(primeiraVez)
      setDesbloqueou(abriu ? proxima.titulo : null)
      if (abriu) tocarSom('escolher')
      setResultado(r)
      setNomeJogador('')
      setAvisoEnvio('')
      setDialogo(false)
      setAvisoAmigo('')
      setInvasao(final ? 'esperando' : 'nao')
      setTela('fim')
    }
  }, [musica, nivel, faixas, recrutamento])

  const jogar = (n: Nivel = nivel) => {
    if (!pronto) return
    setNivel(n)
    gravar('jogo:nivel', n)
    gravar('jogo:ajuste', String(ajuste))
    setTela('jogando')
    setPausado(false)
    motorRef.current?.iniciar(n, ajuste)
  }

  // na última música, o vídeo do final já vai baixando
  useEffect(() => {
    if (tela !== 'jogando' || !recrutamento || !musica || ler(VAGA_VISTA)) return
    if (faixas.findIndex((f) => f.musica?.slug === musica.slug) === ultimaJogavel(faixas)) prepararFinal()
  }, [tela, recrutamento, musica, faixas])

  const ajustarAtraso = () => {
    motorRef.current?.destravar() // o som é liberado aqui, no toque
    setAvisoAjuste('')
    setTela('ajuste')
    setPausado(false)
    motorRef.current?.iniciarAjuste()
  }

  const comecarTreino = () => {
    setEstadoTreino(null)
    setTela('treino')
    setPausado(false)
    motorRef.current?.iniciarTreino(nivel, ajuste)
  }

  // música -> dificuldade -> carregando (se precisar) -> dialog "me ensina / já sei jogar".
  // O dialog aparece uma única vez, como aviso de cookies: depois da escolha, vai direto à partida.
  const escolherNivel = (n: Nivel) => {
    setFocoAjuste(false)
    motorRef.current?.destravar() // o som da partida é liberado aqui, no toque
    setNivel(n)
    if (!pronto) setTela('carregando')
    else if (ler(CONVITE_VISTO)) jogar(n)
    else setTela('convite')
  }

  // terminou de carregar com a pessoa esperando: abre o dialog
  useEffect(() => {
    if (tela !== 'carregando' || !pronto) return
    const abre = setTimeout(() => {
      if (tutorialDoMenu) comecarTreino()
      else if (ler(CONVITE_VISTO)) jogar()
      else setTela('convite')
    }, 400)
    return () => clearTimeout(abre)
  })

  const tentarDeNovo = () => {
    setFalha(null)
    setTentativa((t) => t + 1)
  }

  const sairPara = (destino: Tela) => {
    motorRef.current?.sair()
    setPausado(false)
    setTela(destino)
  }

  // "aperte qualquer tecla": o navegador só deixa tocar som depois de um toque ou tecla,
  // então a vinheta, a entrada do logo e a música dos menus começam aqui
  const comecar = () => {
    if (abertura === 'contra') {
      setTela('marcas')
      return
    }
    musicaMenu(true, tocarVinheta())
    setChegada(true)
    setTela('abertura')
  }

  // fim da abertura do Contra (ou pulada): tela de entrada com a música dos menus
  const depoisDaIntro = () => {
    musicaMenu(true)
    setChegada(true)
    setSubindo(true)
    setTela('abertura')
  }

  useEffect(() => {
    if (tela !== 'inicio') return
    const tecla = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      e.preventDefault()
      comecar()
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  })

  useControleNosMenus(!EM_PARTIDA.includes(tela) || pausado)

  // código secreto, só em desenvolvimento: digitar "cereja" na partida encerra a música
  // (YOU ROCK!! e tela de resultado), para testar o fim sem tocar a música toda
  useEffect(() => {
    if (process.env.NODE_ENV === 'production' || tela !== 'jogando') return
    let digitado = ''
    const tecla = (e: KeyboardEvent) => {
      if (e.key.length !== 1) return
      digitado = (digitado + e.key.toLowerCase()).slice(-6)
      if (digitado === 'cereja') {
        motorRef.current?.pularParaOFim()
      }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [tela])

  // sai do final do recrutamento e volta para a pontuação
  const sairDaInvasao = () => {
    musicaMenu(true)
    setInvasao('nao')
  }

  // final do recrutamento: a pontuação fica um pouco na tela e aí começa a invasão, mas só com
  // o vídeo e os sons já baixados; se ainda não chegaram, aparece a rodinha de carregando
  const [baixandoFinal, setBaixandoFinal] = useState(false)
  useEffect(() => {
    if (tela !== 'fim' || invasao !== 'esperando') return
    let vivo = true
    const mostraRoda = setTimeout(() => vivo && setBaixandoFinal(true), 1200)
    Promise.all([finalPronto(), new Promise((ok) => setTimeout(ok, 1200))]).then(() => {
      if (!vivo) return
      clearTimeout(mostraRoda)
      setBaixandoFinal(false)
      gravar(VAGA_VISTA, '1')
      musicaMenu(false)
      setInvasao('ativa')
    })
    return () => {
      vivo = false
      clearTimeout(mostraRoda)
      setBaixandoFinal(false)
    }
  }, [tela, invasao])

  // música dos menus sai durante a partida e volta depois
  const telaAnterior = useRef(tela)
  useEffect(() => {
    const antes = telaAnterior.current
    telaAnterior.current = tela
    if (EM_PARTIDA.includes(tela)) musicaMenu(false)
    else if (EM_PARTIDA.includes(antes)) musicaMenu(true)
  }, [tela])

  // "Tutorial" do menu: o treino usa a pista de uma música carregada, então carrega a primeira
  const abrirTutorial = () => {
    const m = faixas.find((f) => f.musica)?.musica
    if (!m) return
    motorRef.current?.destravar() // libera o som no toque
    setTutorialDoMenu(true)
    setMusica(m)
    if (carregada === m.slug) comecarTreino()
    else setTela('carregando')
  }

  const escolherMusica = (m: MusicaJogo) => {
    setTutorialDoMenu(false)
    setMusica(m)
    setTela('niveis')
  }

  const dadosCard: DadosCard | null =
    musica && resultado
      ? {
          musica: musica.titulo,
          slug: musica.slug,
          nivel,
          nomeNivel: NIVEIS.find((x) => x.id === nivel)!.nome,
          conceito: resultado.conceito,
          pontos: resultado.pontos,
          nome: nomeJogador || undefined,
        }
      : null
  const chaveCard = dadosCard ? JSON.stringify(dadosCard) : ''

  // o card fica pronto antes do toque em "Compartilhar"
  useEffect(() => {
    if (tela !== 'fim' || !dadosCard || cardRef.current?.chave === chaveCard) return
    const espera = setTimeout(() => {
      gerarCard(dadosCard, raizRef.current!)
        .then((blob) => {
          cardRef.current = { chave: chaveCard, blob }
          setPrevia((antiga) => {
            if (antiga) URL.revokeObjectURL(antiga)
            return URL.createObjectURL(blob)
          })
        })
        .catch(() => {})
    }, 400)
    return () => clearTimeout(espera)
  })

  const enviarCard = async () => {
    if (!dadosCard) return
    setAvisoEnvio('')
    if (!noCelular()) {
      const copiou = await copiarLink(dadosCard).then(
        () => true,
        () => false,
      )
      setAvisoEnvio(copiou ? 'Link copiado!' : 'Não deu para copiar o link')
      return
    }
    const pronto = cardRef.current?.chave === chaveCard ? cardRef.current.blob : null
    const r = await (pronto ? Promise.resolve(pronto) : gerarCard(dadosCard, raizRef.current!))
      .then((blob) => compartilhar(dadosCard, blob))
      .catch(() => null)
    setAvisoEnvio(
      r === 'baixado'
        ? 'Imagem baixada e link copiado!'
        : r === 'compartilhado'
          ? 'Link copiado! No story do Instagram, cole com o adesivo de Link.'
          : r === 'cancelado'
            ? ''
            : 'Não deu para gerar a imagem',
    )
  }

  useFundoFlores(raizRef)


  const inicialNivel = NIVEIS.findIndex((x) => x.id === nivel)

  return (
    // na versão Contra, as telas do menu ficam sobre o padrão de flores correndo
    <div
      className={
        abertura === 'contra' && !EM_PARTIDA.includes(tela) && tela !== 'inicio' && tela !== 'marcas'
          ? 'jogo jogo--contra'
          : 'jogo'
      }
      ref={raizRef}
    >
      {musica?.clipe && <ClipeFundo key={musica.clipe} src={musica.clipe} motor={motorRef} />}
      <canvas ref={canvasRef} className="jogo__palco" aria-label="Pista do jogo" />

      {tela === 'treino' && !pausado && (
        <>
          {estadoTreino && <TextoTreino estado={estadoTreino} entrada={entrada} nivel={nivel} />}
          <button
            type="button"
            className="jogo__pular"
            onClick={() => {
              tocarSom('voltar')
              motorRef.current?.sair()
              setTela('treinoFim')
            }}
          >
            Pular
          </button>
        </>
      )}

      {EM_PARTIDA.includes(tela) && !pausado && (
        <button type="button" className="jogo__pausa" onClick={() => motorRef.current?.pausar()} aria-label="Pausar">
          <span />
          <span />
        </button>
      )}

      {tela === 'inicio' && (
        <button type="button" className="jogo__tela jogo__comecar" onClick={comecar}>
          {abertura === 'contra' &&
            (recrutamento ? (
              <FalaSorteada aparicao={0} textos={DESAFIO} atraso={0.2} />
            ) : (
              <span className="jogo__desafio">{px(DESAFIO[0])}</span>
            ))}
          <span className="jogo__piscar">{entrada === 'toque' ? 'Toque na tela' : 'Aperte qualquer tecla'}</span>
        </button>
      )}

      {tela === 'marcas' && <MarcasIniciais onFim={() => setTela('intro')} />}
      {tela === 'intro' && <AberturaContra onFim={depoisDaIntro} />}

      {tela === 'abertura' && abertura === 'contra' && (
        <div
          className={chegada ? `jogo__tela jogo__tela--pouso${subindo ? ' jogo__tela--subindo' : ''}` : 'jogo__tela'}
        >
          <div className="jogo__logo jogo__logo--lg">
            <MarcaChegando
              animar={chegada}
              aoClicar={() => {
                tocarSom('escolher')
                setBandaAberta(true)
              }}
            />
          </div>
          {/* opções, créditos e Instagram sobem juntos de baixo da tela depois que a marca assenta */}
          <div
            className="jogo__base"
            onAnimationEnd={(e) => {
              // terminou a subida: a tela volta a poder rolar (em telas baixas)
              if (e.target === e.currentTarget) setSubindo(false)
            }}
          >
            <MenuRetro
              centro
              itens={[
                {
                  rotulo: 'Jogar',
                  escolher: () => {
                    setChegada(false)
                    setAvisoBloqueio(null)
                    setTela('musicas')
                  },
                },
                {
                  rotulo: 'Recordes',
                  escolher: () => {
                    setChegada(false)
                    setTela('recordes')
                  },
                },
                {
                  rotulo: 'Tutorial',
                  escolher: () => {
                    setChegada(false)
                    abrirTutorial()
                  },
                },
                {
                  rotulo: px('Créditos'),
                  escolher: () => {
                    setChegada(false)
                    setTela('creditos')
                  },
                },
              ]}
            />
            <div className="jogo__assinatura">
              <p className="jogo__creditos">
                © {ANO} by <AssinaturaJogo />
              </p>
              <a
                className="jogo__instagram"
                href="https://www.instagram.com/cerejabloom"
                target="_blank"
                rel="noopener noreferrer"
              >
                @cerejabloom
              </a>
              <span className="jogo__versao">v1.0.0.002</span>
            </div>
          </div>
        </div>
      )}

      {tela === 'abertura' && bandaAberta && <DialogoBanda fechar={() => setBandaAberta(false)} />}

      {tela === 'creditos' && (
        <div className="jogo__tela">
          <LogoPequeno marca={marca} />
          <div className="jogo__ficha">
            <h2 className="jogo__recordes-titulo">{px('Créditos')}</h2>
            <dl className="jogo__ficha-lista">
              {CREDITOS.map((c) => (
                <div key={`${c.funcao}:${c.nome}`} className="jogo__ficha-item">
                  <dt>{c.funcao}</dt>
                  <dd>{c.nome}</dd>
                </div>
              ))}
              <div className="jogo__ficha-item">
                <dt>Imagens dos clipes</dt>
                {IMAGENS_DOS_CLIPES.map((x) => (
                  <dd key={x}>{x}</dd>
                ))}
              </div>
            </dl>
            <p className="jogo__ficha-streaming">
              {px('Cereja Bloom está disponível em todas as plataformas de streaming')}
            </p>
            <div className="jogo__assinatura">
              <a className="jogo__ficha-site" href="https://cerejabloom.com.br" target="_blank" rel="noopener noreferrer">
                cerejabloom.com.br
              </a>
              <a
                className="jogo__instagram"
                href="https://www.instagram.com/cerejabloom"
                target="_blank"
                rel="noopener noreferrer"
              >
                @cerejabloom
              </a>
            </div>
          </div>
          <MenuRetro itens={[{ rotulo: 'Voltar', volta: true, escolher: () => setTela('abertura') }]} />
        </div>
      )}

      {tela === 'recordes' && (
        <div className="jogo__tela">
          <LogoPequeno marca={marca} />
          <PainelRecordes faixas={faixas} placar={placar} />
          <MenuRetro itens={[{ rotulo: 'Voltar', volta: true, escolher: () => setTela('abertura') }]} />
        </div>
      )}

      {tela === 'abertura' && abertura !== 'contra' && (
        <div
          className={
            chegada ? 'jogo__tela jogo__tela--abertura jogo__tela--chegada' : 'jogo__tela jogo__tela--abertura'
          }
        >
          <div className="jogo__coluna">
            {/* as duas palavras entram no ritmo da vinheta: CEREJA pela esquerda, TOUR pela
                direita, depois um brilho passa pela marca e ela dá uma tremidinha */}
            <div className="jogo__logo jogo__logo--palavras">
              <Image
                className="jogo__palavra jogo__palavra--esquerda"
                src="/jogo/titulo/logo_cereja.png"
                alt="Cereja Tour"
                width={160}
                height={89}
                unoptimized
                priority
              />
              <Image
                className="jogo__palavra jogo__palavra--direita"
                src="/jogo/titulo/logo_tour.png"
                alt=""
                width={160}
                height={89}
                unoptimized
                priority
              />
              <span className="jogo__brilho" aria-hidden="true" />
            </div>
            <MenuRetro
              itens={[
                {
                  rotulo: 'New game',
                  escolher: () => {
                    setChegada(false)
                    setAvisoBloqueio(null)
                    setTela('musicas')
                  },
                },
              ]}
            />
            <p className="jogo__creditos">
              © {ANO} by <AssinaturaJogo />
            </p>
          </div>
          <PainelRecordes faixas={faixas} placar={placar} />
        </div>
      )}

      {tela === 'musicas' && (
        <div className="jogo__tela">
          <LogoPequeno marca={marca} />
          <h2 className="jogo__titulo">{px('Escolha a música')}</h2>
          <MenuRetro
            itens={[
              ...faixas.map((f, i) => ({
                rotulo: (
                  <span className="jogo__faixa">
                    {/* capa do single; trancada, fica escura e borrada com o cadeado por cima */}
                    {f.capa && (
                      <span className={liberada(faixas, i) ? 'jogo__capa' : 'jogo__capa jogo__capa--bloqueada'}>
                        <ImagemPng className="jogo__capa-img" src={f.capa} alt="" width={240} height={240} unoptimized />
                        {!liberada(faixas, i) && <Cadeado />}
                      </span>
                    )}
                    {px(f.titulo)}
                    {!liberada(faixas, i) && !f.capa && <Cadeado />}
                    {/* caixinha ao lado da música, por cima do resto (não empurra a tela) */}
                    {!liberada(faixas, i) && avisoBloqueio?.i === i && (
                      <span key={avisoBloqueio.n} className="jogo__balao" role="status">
                        {px(avisoBloqueio.texto)}
                      </span>
                    )}
                  </span>
                ),
                bloqueado: !liberada(faixas, i),
                // cada música abre depois da anterior da lista
                aoNegar: () =>
                  setAvisoBloqueio((a) => ({
                    texto: `Você precisa jogar ${faixas[i - 1]?.titulo ?? ''} primeiro`,
                    n: (a?.n ?? 0) + 1,
                    i,
                  })),
                escolher: () => f.musica && liberada(faixas, i) && escolherMusica(f.musica),
              })),
              {
                rotulo: 'Voltar',
                volta: true,
                separado: true,
                escolher: () => setTela('abertura'),
              },
            ]}
          />
          <button
            type="button"
            className="jogo__voltar"
            onClick={() => {
              tocarSom('voltar')
              router.push('/')
            }}
          >
            Sair para o site
          </button>
        </div>
      )}

      {tela === 'niveis' && musica && (
        <div className="jogo__tela">
          <LogoPequeno marca={marca} />
          <span className="jogo__subtitulo">{px(musica.titulo)}</span>
          <h2 className="jogo__titulo">Dificuldade</h2>
          <MenuRetro
            inicial={focoAjuste ? NIVEIS.length : inicialNivel}
            itens={[
              ...NIVEIS.map((n) => ({
                rotulo: px(n.nome),
                aoMarcar: () => setNivel(n.id),
                escolher: () => escolherNivel(n.id),
              })),
              {
                rotulo: (
                  <>
                    Ajustar atraso (
                    <span key={ajuste} className="jogo__muda">
                      {ajuste > 0 ? `+${ajuste}` : ajuste}
                    </span>{' '}
                    ms)
                  </>
                ),
                escolher: ajustarAtraso,
                separado: true,
              },
              {
                rotulo: 'Voltar',
                volta: true,
                escolher: () => {
                  setFocoAjuste(false)
                  setAvisoAjuste('')
                  setTela('musicas')
                },
              },
            ]}
          />
          <p className="jogo__dica jogo__muda" key={nivel}>
            {recorde !== null ? `Recorde: ${recorde.toLocaleString('pt-BR')}` : 'Sem recorde ainda'}
          </p>
          {/* só os botões do jeito que a pessoa está jogando; no celular (toque) não precisa */}
          {entrada !== 'toque' && (
            <p key={entrada} className="jogo__dica jogo__muda">
              {entrada === 'controle' ? 'Controle' : 'Teclas'}{' '}
              {(entrada === 'controle' ? NOMES_CONTROLE : TECLAS).map((t) => (
                <kbd key={t} className="jogo__tecla">
                  {t}
                </kbd>
              ))}
              {entrada === 'controle' && ' · Start pausa'}
            </p>
          )}
          <p key={avisoAjuste} className={`jogo__dica${avisoAjuste ? ' jogo__muda' : ' jogo__dica--fraca'}`}>
            {px(avisoAjuste || 'Ajustar atraso: aperte junto com o tique e o jogo acerta o tempo do seu som e da sua tela.')}
          </p>
        </div>
      )}

      {tela === 'carregando' && musica && (
        <div className="jogo__tela">
          <LogoPequeno marca={marca} />
          <span className="jogo__subtitulo">
            {px(`${musica.titulo} · ${NIVEIS.find((x) => x.id === nivel)!.nome}`)}
          </span>
          {falhou ? (
            <>
              <h2 className="jogo__titulo">{px('Não deu para carregar')}</h2>
              <p className="jogo__dica">{px('Confira a internet e tente de novo.')}</p>
              <MenuRetro
                itens={[
                  { rotulo: 'Tentar de novo', escolher: tentarDeNovo },
                  { rotulo: 'Voltar', volta: true, escolher: () => setTela(tutorialDoMenu ? 'abertura' : 'niveis') },
                ]}
              />
            </>
          ) : (
            <>
              <h2 className="jogo__titulo">
                {pronto ? 'Pronto!' : 'Carregando'}
                {!pronto && <span className="jogo__reticencias" aria-hidden="true" />}
              </h2>
              <div className="jogo__barra" aria-hidden="true">
                {pronto || progresso !== null ? (
                  <span
                    className="jogo__barra-cheia"
                    style={{ width: `${Math.round((pronto ? 1 : progresso!) * 100)}%` }}
                  />
                ) : (
                  <span />
                )}
              </div>
              <MenuRetro
                itens={[
                  { rotulo: 'Voltar', volta: true, escolher: () => setTela(tutorialDoMenu ? 'abertura' : 'niveis') },
                ]}
              />
            </>
          )}
        </div>
      )}

      {tela === 'convite' && musica && (
        <DialogoComoJogar
          subtitulo={px(`${musica.titulo} · ${NIVEIS.find((x) => x.id === nivel)!.nome}`)}
          ensinar={() => {
            gravar(CONVITE_VISTO, '1')
            comecarTreino()
          }}
          jogar={() => {
            gravar(CONVITE_VISTO, '1')
            jogar()
          }}
        />
      )}

      {tela === 'treinoFim' && (
        <div className="jogo__tela">
          <LogoPequeno marca={marca} />
          <h2 className="jogo__titulo">Pronto!</h2>
          <p className="jogo__dica">
            {px('Se errar, a guitarra some. Acerte que ela volta.')}
            {recrutamento && <span className="jogo__aparte">{px(' (Na banda ela já sumiu.)')}</span>}
          </p>
          <p className="jogo__dica">{px('Acertos seguidos aumentam o multiplicador de pontos.')}</p>
          <MenuRetro
            itens={[
              // vindo do menu, ainda não escolheu música: vai escolher
              tutorialDoMenu
                ? {
                    rotulo: 'Bora tocar!',
                    escolher: () => {
                      setTutorialDoMenu(false)
                      setTela('musicas')
                    },
                  }
                : { rotulo: 'Bora tocar!', escolher: () => jogar() },
              { rotulo: 'Ver de novo', escolher: comecarTreino },
            ]}
          />
        </div>
      )}

      {tela === 'treino' && pausado && (
        <div className="jogo__tela jogo__tela--sobre">
          <h2 className="jogo__titulo">Pausa</h2>
          <MenuRetro
            itens={[
              { rotulo: 'Continuar', escolher: () => motorRef.current?.continuar() },
              {
                rotulo: 'Pular tutorial',
                escolher: () => {
                  motorRef.current?.sair()
                  setTela('treinoFim')
                },
              },
              { rotulo: 'Sair', volta: true, escolher: () => sairPara('niveis') },
            ]}
          />
        </div>
      )}

      {tela === 'ajuste' && pausado && (
        <div className="jogo__tela jogo__tela--sobre">
          <h2 className="jogo__titulo">Pausa</h2>
          <MenuRetro
            itens={[
              { rotulo: 'Continuar', escolher: () => motorRef.current?.continuar() },
              { rotulo: px('Recomeçar'), escolher: ajustarAtraso },
              {
                rotulo: 'Sair',
                volta: true,
                escolher: () => {
                  setFocoAjuste(true)
                  sairPara('niveis')
                },
              },
            ]}
          />
        </div>
      )}

      {tela === 'jogando' && pausado && (
        <div className="jogo__tela jogo__tela--sobre">
          <h2 className="jogo__titulo">Pausa</h2>
          <MenuRetro
            itens={[
              {
                rotulo: 'Continuar',
                escolher: () => motorRef.current?.continuar(),
              },
              { rotulo: px('Recomeçar'), escolher: () => jogar() },
              {
                rotulo: 'Sair',
                volta: true,
                escolher: () => sairPara('niveis'),
              },
            ]}
          />
        </div>
      )}

      {tela === 'fim' && invasao === 'esperando' && baixandoFinal && (
        <div className="jogo__final-carregando" role="status">
          <span className="jogo__celular-roda" aria-hidden="true" />
          {px('Carregando')}
        </div>
      )}

      {/* final do recrutamento: depois de Desaforo, por cima da pontuação */}
      {tela === 'fim' && invasao === 'ativa' && (
        <Invasao
          onSair={sairDaInvasao}
          botoes={
            <>
              <BotoesConvite
                itens={[
                  {
                    rotulo: 'Entre em contato',
                    grande: true,
                    escolher: () => window.open(INSTAGRAM_DIRECT, '_blank', 'noopener'),
                  },
                  {
                    rotulo: 'Envie para seu amigo\nguitarrista', // sempre em duas linhas
                    grande: true,
                    escolher: async () => {
                      const copiou = await chamarAmigo()
                      setAvisoAmigo(copiou ? 'Link copiado. Envie para seu amigo.' : '')
                    },
                  },
                  { rotulo: 'Voltar ao jogo', volta: true, escolher: sairDaInvasao },
                ]}
              />
              {avisoAmigo && <p className="jogo__dica jogo__aviso">{px(avisoAmigo)}</p>}
            </>
          }
        />
      )}

      {tela === 'fim' && resultado && musica && (
        <div className={invasao === 'ativa' ? 'jogo__tela jogo__tela--fim jogo__tela--invadida' : 'jogo__tela jogo__tela--fim'}>
          <LogoPequeno marca={marca} />
          <span className="jogo__subtitulo">
            {px(`${musica.titulo} · ${NIVEIS.find((x) => x.id === nivel)!.nome}`)}
          </span>
          {/* nota e pontuação lado a lado (no celular estreito, uma embaixo da outra) */}
          <div className="jogo__nota">
            <div className="jogo__conceito">{resultado.conceito}</div>
            <p className="jogo__pontos">
              <span className="jogo__placar">{pontosNaTela.toLocaleString('pt-BR')}</span>
              {novoRecorde && <span className="jogo__recorde">Novo recorde!</span>}
            </p>
          </div>
          {desbloqueou && <p className="jogo__desbloqueio">{px(`${desbloqueou} desbloqueada!`)}</p>}
          {recrutamento &&
            primeiraZerada &&
            (() => {
              // um integrante fala na primeira vez que cada música é zerada, antes da última
              const i = faixas.findIndex((f) => f.musica?.slug === musica.slug)
              const textos = i < ultimaJogavel(faixas) ? FALAS[i] : undefined
              if (!textos) return null
              return <FalaSorteada key={musica.slug} aparicao={i + 1} textos={textos} />
            })()}
          {resultado.pontos > 0 && (
            <GravarNome
              key={`${musica.slug}:${nivel}:${resultado.pontos}`}
              musica={musica.slug}
              nivel={nivel}
              resultado={resultado}
              aoSalvar={(lista) =>
                setPlacar((p) => ({
                  ...p,
                  [chavePlacar(musica.slug, nivel)]: lista,
                }))
              }
              aoDigitar={setNomeJogador}
              aoTerminar={() => setDialogo(true)}
            />
          )}
          <dl className="jogo__numeros">
            <div>
              <dt>{px('Precisão')}</dt>
              <dd>{Math.round(resultado.precisao * 100)}%</dd>
            </div>
            <div>
              <dt>{px('Sequência')}</dt>
              <dd>{resultado.maiorCombo}</dd>
            </div>
            <div>
              <dt>Perfeitos</dt>
              <dd>{resultado.perfeitos}</dd>
            </div>
            <div>
              <dt>Erros</dt>
              <dd>{resultado.erros}</dd>
            </div>
          </dl>
          {!dialogo && invasao !== 'ativa' && (
            <MenuRetro
              itens={[
                // a próxima música da lista, se já está aberta, na mesma dificuldade
                ...(() => {
                  const i = faixas.findIndex((f) => f.musica?.slug === musica.slug)
                  const proxima = faixas[i + 1]?.musica
                  if (!proxima || !liberada(faixas, i + 1)) return []
                  return [
                    {
                      rotulo: px(`Jogar ${proxima.titulo}`),
                      escolher: () => {
                        motorRef.current?.sair()
                        motorRef.current?.destravar() // libera o som no toque
                        setPausado(false)
                        setTutorialDoMenu(false)
                        setMusica(proxima)
                        setTela('carregando')
                      },
                    },
                  ]
                })(),
                { rotulo: 'Jogar de novo', escolher: () => jogar() },
                {
                  rotulo: 'Dificuldade',
                  volta: true,
                  escolher: () => sairPara('niveis'),
                },
                {
                  rotulo: px('Músicas'),
                  volta: true,
                  escolher: () => sairPara('musicas'),
                },
              ]}
            />
          )}
          {dialogo && (
            <div className="jogo__dialogo" role="dialog" aria-modal="true" aria-label="Compartilhar">
              <div className="jogo__dialogo-caixa">
                <h2 className="jogo__titulo">Desafie a galera</h2>
                {previa && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className="jogo__previa" src={previa} alt="Card com a sua pontuação" />
                )}
                <button type="button" className="jogo__destaque" onClick={enviarCard} autoFocus>
                  {noCelular() ? 'Compartilhar' : 'Copiar link'}
                </button>
                {avisoEnvio && (
                  <p key={avisoEnvio} className="jogo__dica jogo__muda">
                    {px(avisoEnvio)}
                  </p>
                )}
                <button
                  type="button"
                  className="jogo__voltar jogo__voltar--dialogo"
                  onClick={() => {
                    tocarSom('voltar')
                    setDialogo(false)
                  }}
                >
                  Fechar
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
