import { formatarPreco } from "@/lib/lojinha/format";
import { createClient } from "@/lib/lojinha/supabase/server";
import type { Cupom } from "@/lib/lojinha/types";
import { alternarCupom, criarCupom } from "../../actions";
import { BotaoExcluirCupom } from "./botao-excluir";

export const dynamic = "force-dynamic";

export default async function Cupons({ searchParams }: PageProps<"/lojinha/admin/cupons">) {
  const supabase = await createClient();
  const [params, { data: cupons, error }, { data: pedidos }] = await Promise.all([
    searchParams,
    supabase.from("cupons").select("*").order("criado_em"),
    supabase.from("pedidos").select("cupom_codigo, desconto").not("cupom_codigo", "is", null).neq("status", "cancelado"),
  ]);

  // Quantas vezes cada cupom foi usado (pedidos cancelados não contam)
  const usos = new Map<string, { vezes: number; total: number }>();
  for (const p of pedidos ?? []) {
    const atual = usos.get(p.cupom_codigo) ?? { vezes: 0, total: 0 };
    usos.set(p.cupom_codigo, { vezes: atual.vezes + 1, total: atual.total + Number(p.desconto) });
  }
  const lista = (cupons ?? []) as Cupom[];

  return (
    <div className="max-w-2xl space-y-5">
      <h1 className="text-2xl font-bold">Cupons</h1>

      {typeof params.salvo === "string" && (
        <p className="rounded-xl bg-musgo-claro p-3 text-sm font-medium text-musgo">✓ Cupom {params.salvo} criado</p>
      )}
      {typeof params.erro === "string" && (
        <p className="rounded-xl bg-cereja-clara p-3 text-sm font-medium text-cereja-escura">{params.erro}</p>
      )}
      {error && (
        <p className="rounded-xl bg-cereja-clara p-3 text-sm font-medium text-cereja-escura">
          Não foi possível carregar os cupons. Rode a atualização <code>supabase/atualizacoes/05-cupons.sql</code> no
          SQL Editor do Supabase.
        </p>
      )}

      <form action={criarCupom} className="cartao flex flex-col gap-3 p-5 sm:flex-row sm:items-end">
        <label className="block flex-1">
          <span className="mb-1 block text-sm font-medium">Código</span>
          <input
            name="codigo"
            className="campo uppercase"
            required
            maxLength={30}
            placeholder="BLOOMERS10"
            autoComplete="off"
          />
        </label>
        <label className="block sm:w-40">
          <span className="mb-1 block text-sm font-medium">Desconto (R$)</span>
          <input name="desconto" className="campo" required inputMode="decimal" placeholder="10,00" />
        </label>
        <button className="btn btn-primario">+ Criar cupom</button>
      </form>

      {lista.length === 0 ? (
        !error && <p className="cartao p-8 text-center text-grafite">Nenhum cupom cadastrado ainda.</p>
      ) : (
        <ul className="space-y-2">
          {lista.map((c) => {
            const uso = usos.get(c.codigo);
            return (
              <li
                key={c.id}
                className={`cartao flex flex-wrap items-center gap-x-4 gap-y-2 p-4 ${c.ativo ? "" : "opacity-60"}`}
              >
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-baseline gap-x-3">
                    <span className="font-mono font-bold text-cereja">{c.codigo}</span>
                    <span className="font-bold">− {formatarPreco(Number(c.desconto))}</span>
                    {!c.ativo && <span className="rotulo text-[0.65rem] text-grafite">desativado</span>}
                  </p>
                  <p className="text-sm text-grafite">
                    {uso
                      ? `Usado em ${uso.vezes} ${uso.vezes === 1 ? "pedido" : "pedidos"} · ${formatarPreco(uso.total)} em descontos`
                      : "Ainda não foi usado"}
                  </p>
                </div>
                <form action={alternarCupom.bind(null, c.id, !c.ativo)}>
                  <button className="btn btn-contorno btn-pequeno">{c.ativo ? "Desativar" : "Ativar"}</button>
                </form>
                <BotaoExcluirCupom id={c.id} codigo={c.codigo} />
              </li>
            );
          })}
        </ul>
      )}

      <p className="text-xs text-grafite">
        O desconto é em reais e sai do total do pedido. Cupom desativado para de funcionar no carrinho, mas continua
        aparecendo nos pedidos que já usaram.
      </p>
    </div>
  );
}
