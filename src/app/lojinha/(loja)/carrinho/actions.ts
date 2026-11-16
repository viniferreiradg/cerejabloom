"use server";

import { createClient } from "@/lib/lojinha/supabase/server";

export async function criarPedido(
  nome: string,
  whatsapp: string,
  itens: { variacao_id: string; quantidade: number }[],
  cupom: string | null = null,
): Promise<{ id: string } | { erro: string }> {
  const supabase = await createClient();
  const { data, error } = await supabase
    // Sem cupom, o p_cupom fica de fora: assim o pedido funciona mesmo antes da atualização 05 do banco
    .rpc("criar_pedido", { p_nome: nome, p_whatsapp: whatsapp, p_itens: itens, ...(cupom ? { p_cupom: cupom } : {}) })
    .single<{ id: string }>();

  if (error || !data) {
    // Mensagens de validação vêm do próprio banco (raise exception)
    return { erro: error?.code === "P0001" ? error.message : "Não foi possível criar o pedido. Tente de novo." };
  }
  return { id: data.id };
}

export async function validarCupom(codigo: string): Promise<{ codigo: string; desconto: number } | { erro: string }> {
  const limpo = codigo.trim().toUpperCase();
  if (!limpo) return { erro: "Digite o código do cupom." };
  const supabase = await createClient();
  const { data, error } = await supabase
    .rpc("validar_cupom", { p_codigo: limpo })
    .maybeSingle<{ codigo: string; desconto: number }>();
  if (error) return { erro: "Não foi possível conferir o cupom. Tente de novo." };
  if (!data) return { erro: `O cupom ${limpo} não é válido.` };
  return { codigo: data.codigo, desconto: Number(data.desconto) };
}
