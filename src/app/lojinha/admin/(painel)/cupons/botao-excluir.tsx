"use client";

import { useTransition } from "react";
import { excluirCupom } from "../../actions";

export function BotaoExcluirCupom({ id, codigo }: { id: string; codigo: string }) {
  const [excluindo, iniciar] = useTransition();
  return (
    <button
      type="button"
      disabled={excluindo}
      className="text-sm text-grafite underline hover:text-cereja disabled:opacity-50"
      onClick={() => {
        if (!confirm(`Excluir o cupom ${codigo}? Os pedidos que já usaram continuam com o desconto.`)) return;
        iniciar(() => excluirCupom(id));
      }}
    >
      {excluindo ? "excluindo…" : "excluir"}
    </button>
  );
}
