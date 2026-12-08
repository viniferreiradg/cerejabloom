import Link from "next/link";
import Analise from "@/components/analise/Analise";
import BannerCookies from "@/components/analise/BannerCookies";
import { CabecalhoLoja } from "@/components/lojinha/cabecalho-loja";
import { CarrinhoProvider } from "@/components/lojinha/carrinho";
import { carregarSeo } from "@/lib/lojinha/seo";

// Clarity (projeto próprio da lojinha), GA4 e Pixel, com o mesmo aviso de cookies do site.
// A escolha vale para os dois (mesmo domínio). O admin fica fora deste layout, sem análise.
export default async function LojaLayout({ children }: { children: React.ReactNode }) {
  const { googleAnalytics } = await carregarSeo();

  return (
    <CarrinhoProvider>
      <CabecalhoLoja />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:py-12">{children}</main>
      <footer className="border-t border-linha py-6 text-center text-sm text-grafite">
        Cereja Bloom · indie rock de Laguna, SC ·{" "}
        <a href="https://www.cerejabloom.com.br" className="underline hover:text-cereja">
          cerejabloom.com.br
        </a>{" "}
        ·{" "}
        <Link href="/lojinha/privacidade" className="underline hover:text-cereja">
          Política de privacidade
        </Link>
      </footer>
      <Analise
        gaId={googleAnalytics}
        clarityId={process.env.NEXT_PUBLIC_CLARITY_LOJINHA_ID}
        pixelId={process.env.NEXT_PUBLIC_META_PIXEL_ID}
      />
      <BannerCookies politica="/lojinha/privacidade" />
    </CarrinhoProvider>
  );
}
