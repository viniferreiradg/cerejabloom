'use client'

import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { salvarRecorde } from '@/app/(frontend)/game/actions'
import { chavePlacar, TOPO, type Placar } from '@/lib/jogo/placar'
import ClipeFundo from './ClipeFundo'
import { assinarEntrada, modoEntrada, vigiarEntrada, type ModoEntrada } from './entrada'
import { compartilhar, gerarCard, type DadosCard } from './compartilhar'
import { musicaMenu, tocarSom, tocarVinheta } from './sons'
import {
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
  clipe?: string // id do vídeo no YouTube, tocado mudo no fundo
  fim?: number // segundo em que a partida acaba (sem ele, vai até o fim do áudio)
}

// música da lista; sem `musica` ela aparece bloqueada
export type FaixaJogo = { titulo: string; musica?: MusicaJogo }

type Tela =
  | 'inicio'
  | 'abertura'
  | 'musicas'
  | 'niveis'
  | 'carregando'
  | 'convite'
  | 'treino'
  | 'treinoFim'
  | 'jogando'
  | 'fim'

// telas em que a pista está rodando (música dos menus desligada, controle nas colunas)
const EM_PARTIDA: Tela[] = ['jogando', 'treino']

const ANO = 2026 // ano de lançamento do jogo

const NIVEIS: { id: Nivel; nome: string }[] = [
  { id: 'facil', nome: 'Fácil' },
  { id: 'medio', nome: 'Médio' },
  { id: 'dificil', nome: 'Difícil' },
]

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

// ---------- dialog depois do carregando ----------

function DialogoComoJogar({ subtitulo, ensinar, jogar }: { subtitulo: string; ensinar: () => void; jogar: () => void }) {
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

// ---------- menu de videogame: ↑ ↓ escolhem, Enter confirma, ← → mudam valores ----------

type ItemMenu = {
  rotulo: React.ReactNode
  escolher?: () => void
  lado?: (direcao: -1 | 1) => void
  bloqueado?: boolean
  aoMarcar?: () => void
  volta?: boolean // som de voltar em vez do de confirmar
  separado?: boolean // um respiro acima (ex.: "Voltar" depois da lista)
}

function confirmar(item: ItemMenu, el: HTMLElement | null) {
  if (item.bloqueado) {
    tocarSom('negado')
    negar(el)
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

function MenuRetro({ itens, inicial = 0 }: { itens: ItemMenu[]; inicial?: number }) {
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
    <ul className="jogo__menu">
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

function LogoPequeno() {
  return (
    <div className="jogo__logo jogo__logo--sm">
      <Image src="/jogo/titulo/logo.png" alt="Cereja Tour" width={160} height={89} unoptimized />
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

export default function JogoRitmo({ faixas, placarInicial }: { faixas: FaixaJogo[]; placarInicial: Placar }) {
  const router = useRouter()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const motorRef = useRef<MotorJogo | null>(null)
  const [musica, setMusica] = useState<MusicaJogo | null>(null)
  const [carregada, setCarregada] = useState<string | null>(null)
  const [falha, setFalha] = useState<string | null>(null)
  const [tela, setTela] = useState<Tela>('inicio')
  const [chegada, setChegada] = useState(false) // logo entrando junto com a vinheta (só na 1ª vez)
  const [pausado, setPausado] = useState(false)
  const [nivelEscolhido, setNivel] = useState<Nivel | null>(null)
  const [ajusteEscolhido, setAjuste] = useState<number | null>(null)
  const [resultado, setResultado] = useState<Resultado | null>(null)
  const [novoRecorde, setNovoRecorde] = useState(false)
  const [placar, setPlacar] = useState(placarInicial)
  const [nomeJogador, setNomeJogador] = useState('')
  const [avisoEnvio, setAvisoEnvio] = useState('')
  const [dialogo, setDialogo] = useState(false)
  const [previa, setPrevia] = useState<string | null>(null)
  const raizRef = useRef<HTMLDivElement>(null)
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
    return () => motor.destruir()
  }, [])

  // a música só é baixada quando é escolhida (e de novo a cada "Tentar de novo")
  const [tentativa, setTentativa] = useState(0)
  useEffect(() => {
    if (!musica) return
    let vivo = true
    motorRef.current!.carregar(musica.base, musica.guitarra, musica.mapa, musica.fim).then(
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
      setResultado(r)
      setNomeJogador('')
      setAvisoEnvio('')
      setDialogo(false)
      setTela('fim')
    }
  }, [musica, nivel])

  const jogar = (n: Nivel = nivel) => {
    if (!pronto) return
    setNivel(n)
    gravar('jogo:nivel', n)
    gravar('jogo:ajuste', String(ajuste))
    setTela('jogando')
    setPausado(false)
    motorRef.current?.iniciar(n, ajuste)
  }

  const comecarTreino = () => {
    setEstadoTreino(null)
    setTela('treino')
    setPausado(false)
    motorRef.current?.iniciarTreino(nivel, ajuste)
  }

  // música -> dificuldade -> carregando (se precisar) -> dialog "me ensina / já sei jogar"
  const escolherNivel = (n: Nivel) => {
    motorRef.current?.destravar() // o som da partida é liberado aqui, no toque
    setNivel(n)
    setTela(pronto ? 'convite' : 'carregando')
  }

  // terminou de carregar com a pessoa esperando: abre o dialog
  useEffect(() => {
    if (tela !== 'carregando' || !pronto) return
    const abre = setTimeout(() => setTela('convite'), 400)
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
    musicaMenu(true, tocarVinheta())
    setChegada(true)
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

  // música dos menus sai durante a partida e volta depois
  const telaAnterior = useRef(tela)
  useEffect(() => {
    const antes = telaAnterior.current
    telaAnterior.current = tela
    if (EM_PARTIDA.includes(tela)) musicaMenu(false)
    else if (EM_PARTIDA.includes(antes)) musicaMenu(true)
  }, [tela])

  const escolherMusica = (m: MusicaJogo) => {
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

  const mudarAjuste = (d: -1 | 1) => setAjuste(Math.max(-250, Math.min(250, ajuste + d * 10)))

  const inicialNivel = NIVEIS.findIndex((x) => x.id === nivel)

  return (
    <div className="jogo" ref={raizRef}>
      {musica?.clipe && <ClipeFundo id={musica.clipe} motor={motorRef} />}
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
          <span className="jogo__piscar">{entrada === 'toque' ? 'Toque na tela' : 'Aperte qualquer tecla'}</span>
        </button>
      )}

      {tela === 'abertura' && (
        <div
          className={
            chegada ? 'jogo__tela jogo__tela--abertura jogo__tela--chegada' : 'jogo__tela jogo__tela--abertura'
          }
        >
          <div className="jogo__coluna">
            {/* as duas palavras entram no ritmo da vinheta: CEREJA pela esquerda, TOUR pela
                direita, depois um brilho passa pela marca e ela dá uma tremidinha */}
            <h1 className="jogo__logo jogo__logo--palavras">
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
            </h1>
            <MenuRetro
              itens={[
                {
                  rotulo: 'New game',
                  escolher: () => {
                    setChegada(false)
                    setTela('musicas')
                  },
                },
              ]}
            />
            <p className="jogo__creditos">
              © {ANO} by <span>Cereja Bloom</span>
            </p>
          </div>
          <PainelRecordes faixas={faixas} placar={placar} />
        </div>
      )}

      {tela === 'musicas' && (
        <div className="jogo__tela">
          <LogoPequeno />
          <h2 className="jogo__titulo">{px('Escolha a música')}</h2>
          <MenuRetro
            itens={[
              ...faixas.map((f) => ({
                rotulo: f.musica ? (
                  px(f.titulo)
                ) : (
                  <>
                    {px(f.titulo)} <small>bloqueada</small>
                  </>
                ),
                bloqueado: !f.musica,
                escolher: () => f.musica && escolherMusica(f.musica),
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
          <LogoPequeno />
          <span className="jogo__subtitulo">{px(musica.titulo)}</span>
          <h2 className="jogo__titulo">Dificuldade</h2>
          <MenuRetro
            inicial={inicialNivel}
            itens={[
              ...NIVEIS.map((n) => ({
                rotulo: px(n.nome),
                aoMarcar: () => setNivel(n.id),
                escolher: () => escolherNivel(n.id),
              })),
              {
                rotulo: (
                  <>
                    Atraso ‹{' '}
                    <span key={ajuste} className="jogo__muda">
                      {ajuste > 0 ? `+${ajuste}` : ajuste}
                    </span>{' '}
                    ms ›
                  </>
                ),
                lado: mudarAjuste,
                escolher: () => mudarAjuste(1),
                separado: true,
              },
              {
                rotulo: 'Voltar',
                volta: true,
                escolher: () => setTela('musicas'),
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
          <p className="jogo__dica jogo__dica--fraca">
            {px('Atraso: se você acerta no tempo e o jogo diz cedo, aumente. Fone bluetooth: +150 a +250.')}
          </p>
        </div>
      )}

      {tela === 'carregando' && musica && (
        <div className="jogo__tela">
          <LogoPequeno />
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
                  { rotulo: 'Voltar', volta: true, escolher: () => setTela('niveis') },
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
                <span />
              </div>
              <MenuRetro itens={[{ rotulo: 'Voltar', volta: true, escolher: () => setTela('niveis') }]} />
            </>
          )}
        </div>
      )}

      {tela === 'convite' && musica && (
        <DialogoComoJogar
          subtitulo={px(`${musica.titulo} · ${NIVEIS.find((x) => x.id === nivel)!.nome}`)}
          ensinar={comecarTreino}
          jogar={() => jogar()}
        />
      )}

      {tela === 'treinoFim' && (
        <div className="jogo__tela">
          <LogoPequeno />
          <h2 className="jogo__titulo">Pronto!</h2>
          <p className="jogo__dica">{px('Se errar, a guitarra some. Acerte que ela volta.')}</p>
          <p className="jogo__dica">{px('Acertos seguidos aumentam o multiplicador de pontos.')}</p>
          <MenuRetro
            itens={[
              { rotulo: 'Bora tocar!', escolher: () => jogar() },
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

      {tela === 'fim' && resultado && musica && (
        <div className="jogo__tela">
          <LogoPequeno />
          <span className="jogo__subtitulo">
            {px(`${musica.titulo} · ${NIVEIS.find((x) => x.id === nivel)!.nome}`)}
          </span>
          <div className="jogo__conceito">{resultado.conceito}</div>
          <p className="jogo__pontos">
            {pontosNaTela.toLocaleString('pt-BR')}
            {novoRecorde && <span className="jogo__recorde">Novo recorde!</span>}
          </p>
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
          {!dialogo && (
            <MenuRetro
              itens={[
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
                  Compartilhar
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
