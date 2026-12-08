import type { Metadata } from "next";
import Link from "next/link";
import ReverCookies from "@/components/analise/ReverCookies";
import { formatarWhatsapp, linkWhatsapp } from "@/lib/lojinha/format";
import { carregarConfig } from "@/lib/lojinha/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Política de privacidade",
  description: "Quais dados a Lojinha da Cereja Bloom coleta, para quê e como mudar a sua escolha de cookies.",
  alternates: { canonical: "/privacidade" },
};

const ATUALIZADA = "8 de dezembro de 2026";

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-bold">{titulo}</h2>
      {children}
    </section>
  );
}

export default async function PrivacidadeLoja() {
  const config = await carregarConfig().catch(() => null);
  const whatsapp = config?.whatsapp_banda;

  return (
    <article className="mx-auto max-w-2xl space-y-8 leading-relaxed text-grafite">
      <div className="space-y-3">
        <Link href="/lojinha" className="text-sm underline hover:text-cereja">
          ← Voltar para a lojinha
        </Link>
        <p className="rotulo text-cereja">Atualizada em {ATUALIZADA}</p>
        <h1 className="titulo text-4xl text-tinta">Política de privacidade</h1>
        <p>
          Esta página explica, sem juridiquês, quais dados a Lojinha da Cereja Bloom coleta, para que usamos e como você
          pode mudar de ideia. Seguimos a Lei Geral de Proteção de Dados (LGPD, Lei 13.709/2018).
        </p>
      </div>

      <Secao titulo="Cookies e ferramentas de análise">
        <p>
          Quando você clica em <strong className="text-tinta">Aceitar</strong> no aviso de cookies, usamos:
        </p>
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong className="text-tinta">Google Analytics</strong> (Google): conta visitas, de onde as pessoas vêm e
            quais produtos e botões são mais usados.
          </li>
          <li>
            <strong className="text-tinta">Microsoft Clarity</strong> (Microsoft): mostra mapas de calor e gravações
            anônimas de como a página é usada (cliques, rolagem, toques), para achar o que está confuso ou quebrado.
          </li>
          <li>
            <strong className="text-tinta">Pixel da Meta</strong> (Facebook e Instagram): mede o resultado dos nossos
            anúncios e permite mostrar anúncios da banda para quem já visitou a lojinha.
          </li>
        </ul>
        <p>
          Se você clicar em <strong className="text-tinta">Recusar</strong>, ou enquanto não escolher, o Clarity e o
          Pixel não são carregados e o Google Analytics funciona sem cookies, só com contagens anônimas. A escolha vale
          também para o site da banda (cerejabloom.com.br).
        </p>
        <ReverCookies className="btn btn-contorno btn-pequeno" />
      </Secao>

      <Secao titulo="Dados do seu pedido">
        <p>
          Para fazer um pedido pedimos <strong className="text-tinta">nome e WhatsApp</strong>, para confirmar o
          pagamento e combinar a entrega. O pagamento é feito por Pix, direto no seu banco; não recebemos nem guardamos
          dados bancários ou de cartão. O carrinho fica salvo só no seu aparelho.
        </p>
      </Secao>

      <Secao titulo="Com quem os dados são compartilhados">
        <p>
          Não vendemos dados. Eles passam apenas pelos serviços que fazem a lojinha funcionar: Google, Microsoft e Meta
          (ferramentas acima), a hospedagem do site e o banco de dados dos pedidos. Esses serviços podem guardar dados
          fora do Brasil.
        </p>
      </Secao>

      <Secao titulo="Por quanto tempo">
        <p>
          Os dados de análise ficam pelo prazo de cada ferramenta. Os pedidos ficam guardados enquanto forem necessários
          para a entrega, trocas e as obrigações legais.
        </p>
      </Secao>

      <Secao titulo="Seus direitos">
        <p>
          Você pode pedir para saber quais dados seus temos, corrigir ou apagar esses dados, ou retirar o seu
          consentimento a qualquer momento. Fale com a gente
          {whatsapp ? (
            <>
              {" "}
              pelo WhatsApp{" "}
              <a href={linkWhatsapp(whatsapp)} target="_blank" rel="noopener noreferrer" className="underline hover:text-cereja">
                {formatarWhatsapp(whatsapp)}
              </a>
            </>
          ) : (
            " pelas nossas redes sociais"
          )}
          .
        </p>
      </Secao>

      <Secao titulo="Mudanças nesta política">
        <p>Se a gente mudar o que coleta, esta página é atualizada e a data lá em cima muda junto.</p>
      </Secao>
    </article>
  );
}
