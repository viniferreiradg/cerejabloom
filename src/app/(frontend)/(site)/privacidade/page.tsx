import type { Metadata } from 'next'
import Link from 'next/link'
import { getSettings } from '@/lib/data'
import IconSprite from '@/components/IconSprite'
import Footer from '@/components/sections/Footer'
import ReverCookies from '@/components/analise/ReverCookies'

export const revalidate = 60

export const metadata: Metadata = {
  title: 'Política de privacidade · Cereja Bloom',
  description: 'Quais dados o site, a lojinha e o jogo da Cereja Bloom coletam, para quê e como mudar a sua escolha de cookies.',
  alternates: { canonical: '/privacidade' },
}

const ATUALIZADA = '7 de dezembro de 2026'

export default async function Privacidade() {
  const settings = await getSettings()

  return (
    <>
      <IconSprite />
      <main className="privacidade">
        <div className="container privacidade__conteudo">
          <Link href="/" className="privacidade__voltar">
            ← Voltar para o site
          </Link>
          <p className="eyebrow">Atualizada em {ATUALIZADA}</p>
          <h1>Política de privacidade</h1>
          <p>
            Esta página explica, sem juridiquês, quais dados a Cereja Bloom coleta no site (cerejabloom.com.br), na
            lojinha (/lojinha) e no jogo (/game), para que usamos e como você pode mudar de ideia. Seguimos a Lei Geral
            de Proteção de Dados (LGPD, Lei 13.709/2018).
          </p>

          <h2>Cookies e ferramentas de análise</h2>
          <p>
            No site e na lojinha, quando você clica em <strong>Aceitar</strong> no aviso de cookies, usamos:
          </p>
          <ul>
            <li>
              <strong>Google Analytics</strong> (Google): conta visitas, de onde as pessoas vêm e quais páginas e
              botões são mais usados.
            </li>
            <li>
              <strong>Microsoft Clarity</strong> (Microsoft): mostra mapas de calor e gravações anônimas de como a
              página é usada (cliques, rolagem, toques), para achar o que está confuso ou quebrado.
            </li>
            <li>
              <strong>Pixel da Meta</strong> (Facebook e Instagram): mede o resultado dos nossos anúncios e permite
              mostrar anúncios da banda para quem já visitou o site.
            </li>
          </ul>
          <p>
            Se você clicar em <strong>Recusar</strong>, ou enquanto não escolher, o Clarity e o Pixel não são
            carregados e o Google Analytics funciona sem cookies, só com contagens anônimas.
          </p>
          <p>
            No <strong>jogo</strong> não aparece o aviso, para não atrapalhar a partida. Lá usamos só o Microsoft
            Clarity, para entender onde as pessoas travam ou desistem. Se você já recusou os cookies no site ou na
            lojinha, o Clarity também não é carregado no jogo.
          </p>
          <ReverCookies />

          <h2>Dados que você nos passa</h2>
          <ul>
            <li>
              <strong>Pedidos na lojinha:</strong> nome e WhatsApp, para confirmar o pagamento e combinar a entrega.
              O pagamento é feito por Pix, direto no seu banco; não recebemos nem guardamos dados bancários ou de
              cartão.
            </li>
            <li>
              <strong>Recordes do jogo:</strong> o nome (ou apelido) que você digita ao salvar um recorde aparece na
              tabela pública de recordes, junto com a pontuação.
            </li>
            <li>
              <strong>Progresso do jogo:</strong> fases liberadas e configurações ficam salvas só no seu aparelho e não
              são enviadas para nós.
            </li>
          </ul>

          <h2>Conteúdo de outros sites</h2>
          <p>
            Os vídeos do site são do YouTube e só carregam quando você clica para assistir. A partir daí, o YouTube
            pode usar os próprios cookies, conforme a política de privacidade do Google. Os links para Spotify,
            Instagram e outras redes levam para esses serviços, que têm as próprias regras.
          </p>

          <h2>Com quem os dados são compartilhados</h2>
          <p>
            Não vendemos dados. Eles passam apenas pelos serviços que fazem o site funcionar: Google, Microsoft e Meta
            (ferramentas acima), a hospedagem do site e o banco de dados da lojinha e dos recordes. Esses serviços
            podem guardar dados fora do Brasil.
          </p>

          <h2>Por quanto tempo</h2>
          <p>
            Os dados de análise ficam pelo prazo de cada ferramenta. Os pedidos ficam guardados enquanto forem
            necessários para a entrega, trocas e as obrigações legais. Os recordes ficam enquanto a tabela existir, e
            você pode pedir para tirar o seu.
          </p>

          <h2>Seus direitos</h2>
          <p>
            Você pode pedir para saber quais dados seus temos, corrigir ou apagar esses dados, ou retirar o seu
            consentimento a qualquer momento. Fale com a gente
            {settings.email ? (
              <>
                {' '}
                pelo e-mail <a href={`mailto:${settings.email}`}>{settings.email}</a>
                {settings.whatsappUrl ? (
                  <>
                    {' '}
                    ou pelo{' '}
                    <a href={settings.whatsappUrl} target="_blank" rel="noopener noreferrer">
                      WhatsApp
                    </a>
                  </>
                ) : null}
              </>
            ) : settings.whatsappUrl ? (
              <>
                {' '}
                pelo{' '}
                <a href={settings.whatsappUrl} target="_blank" rel="noopener noreferrer">
                  WhatsApp
                </a>
              </>
            ) : (
              ' pelas nossas redes sociais'
            )}
            .
          </p>

          <h2>Mudanças nesta política</h2>
          <p>
            Se a gente mudar o que coleta, esta página é atualizada e a data lá em cima muda junto.
          </p>
        </div>
      </main>
      <Footer settings={settings} />
    </>
  )
}
