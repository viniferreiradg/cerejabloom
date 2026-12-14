"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/lojinha/supabase/server";
import type { Categoria, ModoVenda, StatusPedido } from "@/lib/lojinha/types";

// a mensagem crua do banco pode contar demais (nome de tabela, regra de acesso): mostra só as
// escritas por nós nas funções do banco (raise exception) e guarda o resto no log do servidor
function mensagem(error: { code?: string; message: string }) {
  if (error.code === "P0001") return error.message;
  console.error("lojinha admin:", error);
  return "Não deu para salvar agora. Tente de novo.";
}

export async function sair() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/lojinha/admin/login");
}

export async function definirStatus(pedidoId: string, status: StatusPedido) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("definir_status_pedido", { p_id: pedidoId, p_status: status });
  if (error) return { erro: mensagem(error) };
  revalidatePath("/lojinha/admin", "layout");
  return { ok: true };
}

export type VariacaoForm = { id?: string; tamanho: string; estoque: number; venda_fisica: number; integrantes: number };
export type ProdutoForm = {
  id?: string;
  nome: string;
  cor: string;
  estampa: string;
  descricao: string;
  foto_url: string | null;
  preco: number;
  modo: ModoVenda;
  categoria_id: string | null;
  ativo: boolean;
  ordem: number;
  variacoes: VariacaoForm[];
};

export async function salvarProduto(form: ProdutoForm): Promise<{ erro: string } | { id: string }> {
  const supabase = await createClient();
  // A ordem só muda arrastando na lista de produtos
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { variacoes, id, ordem: _ordem, ...dados } = form;

  if (!dados.nome.trim()) return { erro: "Dê um nome para o produto." };
  const tamanhos = variacoes.map((v) => v.tamanho.trim().toUpperCase());
  if (tamanhos.some((t) => !t)) return { erro: "Preencha todos os tamanhos." };
  if (new Set(tamanhos).size !== tamanhos.length) return { erro: "Há tamanhos repetidos." };

  let produtoId = id;
  if (produtoId) {
    const { error } = await supabase.from("produtos").update(dados).eq("id", produtoId);
    if (error) return { erro: mensagem(error) };
  } else {
    // Produto novo entra no fim da vitrine
    const { data: ultima } = await supabase
      .from("produtos")
      .select("ordem")
      .order("ordem", { ascending: false })
      .limit(1)
      .maybeSingle();
    const { data, error } = await supabase
      .from("produtos")
      .insert({ ...dados, ordem: (ultima?.ordem ?? -1) + 1 })
      .select("id")
      .single();
    if (error) return { erro: mensagem(error) };
    produtoId = data.id as string;
  }

  // Remove tamanhos apagados no formulário
  const { data: existentes } = await supabase.from("variacoes").select("id").eq("produto_id", produtoId);
  const manter = new Set(variacoes.filter((v) => v.id).map((v) => v.id));
  const remover = (existentes ?? []).map((v) => v.id as string).filter((vid) => !manter.has(vid));
  if (remover.length) {
    const { error } = await supabase.from("variacoes").delete().in("id", remover);
    if (error) {
      return {
        erro:
          error.code === "23503"
            ? "Não dá para apagar um tamanho que já tem pedidos. Zere o estoque dele em vez de apagar."
            : mensagem(error),
      };
    }
  }

  // Temporariamente renomeia para permitir trocar tamanhos entre linhas sem violar o "unique"
  const atualizar = variacoes.filter((v) => v.id);
  for (const v of atualizar) {
    await supabase.from("variacoes").update({ tamanho: `__${v.id}` }).eq("id", v.id!);
  }
  for (const [ordem, v] of variacoes.entries()) {
    const linha = {
      produto_id: produtoId,
      tamanho: v.tamanho.trim().toUpperCase(),
      estoque: Math.trunc(v.estoque) || 0,
      venda_fisica: Math.max(Math.trunc(v.venda_fisica) || 0, 0),
      integrantes: Math.max(Math.trunc(v.integrantes) || 0, 0),
      ordem,
    };
    const { error } = v.id
      ? await supabase.from("variacoes").update(linha).eq("id", v.id)
      : await supabase.from("variacoes").insert(linha);
    if (error) return { erro: mensagem(error) };
  }

  revalidatePath("/", "layout");
  return { id: produtoId };
}

// Cria a categoria na hora, pelo campo do produto; se já existir (mesmo nome), devolve a existente
export async function criarCategoria(nome: string): Promise<Categoria | { erro: string }> {
  const limpo = nome.trim().replace(/\s+/g, " ");
  if (!limpo) return { erro: "Digite um nome para a categoria." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("categorias").insert({ nome: limpo }).select("id, nome").single();
  if (!error) return data as Categoria;
  if (error.code === "23505") {
    const { data: existentes } = await supabase.from("categorias").select("id, nome");
    const igual = (existentes ?? []).find((c) => c.nome.trim().toLowerCase() === limpo.toLowerCase());
    if (igual) return igual as Categoria;
  }
  return { erro: mensagem(error) };
}

// Grava a ordem da vitrine a partir da lista arrastada no admin
export async function reordenarProdutos(ids: string[]): Promise<{ erro?: string }> {
  const supabase = await createClient();
  const resultados = await Promise.all(
    ids.map((id, ordem) => supabase.from("produtos").update({ ordem }).eq("id", id)),
  );
  const falha = resultados.find((r) => r.error);
  if (falha?.error) return { erro: mensagem(falha.error) };
  revalidatePath("/", "layout");
  return {};
}

export async function excluirProduto(produtoId: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("produtos").delete().eq("id", produtoId);
  if (error) {
    return {
      erro:
        error.code === "23503"
          ? "Esse produto já tem pedidos, então não pode ser excluído. Desmarque “Mostrar na loja” para ele sumir da vitrine."
          : mensagem(error),
    };
  }
  revalidatePath("/", "layout");
  redirect("/lojinha/admin/produtos");
}

const VOLTAR_CUPONS = "/lojinha/admin/cupons";

export async function criarCupom(formData: FormData) {
  const codigo = String(formData.get("codigo") ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");
  const desconto = Number(String(formData.get("desconto") ?? "").replace(",", "."));

  let erro: string | null = null;
  if (!/^[A-Z0-9_-]{2,30}$/.test(codigo)) erro = "Use de 2 a 30 letras, números, - ou _ no código (sem espaço nem acento).";
  else if (!(desconto > 0)) erro = "Informe um desconto maior que zero.";
  if (erro) redirect(`${VOLTAR_CUPONS}?erro=${encodeURIComponent(erro)}`);

  const supabase = await createClient();
  const { error } = await supabase.from("cupons").insert({ codigo, desconto: Math.round(desconto * 100) / 100 });
  if (error) {
    const msg = error.code === "23505" ? `Já existe um cupom ${codigo}.` : mensagem(error);
    redirect(`${VOLTAR_CUPONS}?erro=${encodeURIComponent(msg)}`);
  }
  revalidatePath(VOLTAR_CUPONS);
  redirect(`${VOLTAR_CUPONS}?salvo=${encodeURIComponent(codigo)}`);
}

export async function alternarCupom(id: string, ativo: boolean) {
  const supabase = await createClient();
  const { error } = await supabase.from("cupons").update({ ativo }).eq("id", id);
  if (error) redirect(`${VOLTAR_CUPONS}?erro=${encodeURIComponent(mensagem(error))}`);
  revalidatePath(VOLTAR_CUPONS);
}

export async function excluirCupom(id: string) {
  const supabase = await createClient();
  const { error } = await supabase.from("cupons").delete().eq("id", id);
  if (error) redirect(`${VOLTAR_CUPONS}?erro=${encodeURIComponent(mensagem(error))}`);
  revalidatePath(VOLTAR_CUPONS);
}

function normalizarUrl(url: string) {
  if (!url) return "";
  return (/^https?:\/\//.test(url) ? url : `https://${url}`).replace(/\/+$/, "");
}

export async function salvarConfig(formData: FormData) {
  const supabase = await createClient();
  const texto = (campo: string) => String(formData.get(campo) ?? "").trim();
  const { error } = await supabase
    .from("configuracoes")
    .update({
      chave_pix: texto("chave_pix"),
      nome_recebedor: texto("nome_recebedor"),
      cidade: texto("cidade"),
      whatsapp_banda: texto("whatsapp_banda").replace(/\D/g, ""),
      preco_padrao: Number(texto("preco_padrao").replace(",", ".")) || 0,
      loja_aberta: formData.get("loja_aberta") === "on",
      seo_titulo: texto("seo_titulo") || "Lojinha da Cereja Bloom",
      seo_descricao: texto("seo_descricao"),
      seo_palavras_chave: texto("seo_palavras_chave"),
      seo_imagem_url: texto("seo_imagem_url") || null,
      seo_url_site: normalizarUrl(texto("seo_url_site")),
      seo_indexar: formData.get("seo_indexar") === "on",
      // Aceita o código puro ou a tag <meta name="google-site-verification" content="..."> inteira
      seo_google_verificacao: texto("seo_google_verificacao").match(/content=["']([^"']+)["']/)?.[1] ?? texto("seo_google_verificacao"),
      seo_google_analytics: texto("seo_google_analytics").toUpperCase(),
      seo_instagram: texto("seo_instagram").replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/\/+$/, ""),
    })
    .eq("id", 1);
  if (error) redirect(`/lojinha/admin/config?erro=${encodeURIComponent(mensagem(error))}`);
  revalidatePath("/", "layout");
  redirect("/lojinha/admin/config?salvo=1");
}
