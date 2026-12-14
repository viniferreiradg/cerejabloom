-- =====================================================================
-- Atualização 07 — limites nos pedidos, contra pedidos falsos travando o estoque
-- (pedido pendente reserva as peças até ser pago ou cancelado):
--   * no máximo 3 pedidos pendentes por WhatsApp;
--   * no máximo 30 pedidos novos a cada 10 minutos na loja toda;
--   * nome com até 60 letras e carrinho com até 30 linhas.
-- O resto da função é igual ao da atualização 05.
-- Rode no SQL Editor do Supabase.
-- =====================================================================

create or replace function criar_pedido(p_nome text, p_whatsapp text, p_itens jsonb, p_cupom text default null)
returns table (id uuid, codigo text, total numeric)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_pedido pedidos%rowtype;
  v_total numeric(10,2) := 0;
  v_desconto numeric(10,2) := 0;
  v_cupom text;
  v_item record;
  v_disponivel int;
begin
  if not (select loja_aberta from configuracoes where configuracoes.id = 1) then
    raise exception 'A Lojinha está fechada no momento.';
  end if;

  p_nome := trim(coalesce(p_nome, ''));
  p_whatsapp := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');
  if length(p_nome) < 2 then
    raise exception 'Informe seu nome.';
  end if;
  if length(p_nome) > 60 then
    raise exception 'O nome pode ter no máximo 60 letras.';
  end if;
  if length(p_whatsapp) not between 10 and 13 then
    raise exception 'Informe um WhatsApp válido com DDD.';
  end if;
  if p_itens is null or jsonb_array_length(p_itens) = 0 then
    raise exception 'Seu carrinho está vazio.';
  end if;
  if jsonb_array_length(p_itens) > 30 then
    raise exception 'Carrinho grande demais.';
  end if;

  -- pedido pendente reserva as peças: limites contra pedidos falsos travando o estoque
  if (select count(*) from pedidos where pedidos.whatsapp = p_whatsapp and pedidos.status = 'pendente') >= 3 then
    raise exception 'Este WhatsApp já tem 3 pedidos esperando pagamento. Fale com a banda para liberar.';
  end if;
  if (select count(*) from pedidos where pedidos.criado_em > now() - interval '10 minutes') >= 30 then
    raise exception 'A Lojinha recebeu muitos pedidos agora. Tente de novo em alguns minutos.';
  end if;

  if nullif(trim(coalesce(p_cupom, '')), '') is not null then
    select c.codigo, c.desconto into v_cupom, v_desconto
    from cupons c
    where c.codigo = upper(trim(p_cupom)) and c.ativo;
    if v_cupom is null then
      raise exception 'O cupom % não é válido.', upper(trim(p_cupom));
    end if;
  end if;

  -- trava as variações envolvidas para evitar vender a mesma peça duas vezes
  perform 1 from variacoes
  where variacoes.id in (select (e ->> 'variacao_id')::uuid from jsonb_array_elements(p_itens) e)
  order by variacoes.id
  for update;

  insert into pedidos (nome, whatsapp, total)
  values (p_nome, p_whatsapp, 0)
  returning * into v_pedido;

  for v_item in
    select
      (e ->> 'variacao_id')::uuid as variacao_id,
      sum((e ->> 'quantidade')::int)::int as quantidade
    from jsonb_array_elements(p_itens) e
    group by 1
  loop
    if v_item.quantidade < 1 or v_item.quantidade > 20 then
      raise exception 'Quantidade inválida.';
    end if;

    select lv.disponivel into v_disponivel
    from loja_variacoes lv
    join produtos pr on pr.id = lv.produto_id
    where lv.id = v_item.variacao_id and pr.ativo;

    if v_disponivel is null then
      raise exception 'Um dos produtos do carrinho não está mais disponível.';
    end if;

    if v_disponivel < v_item.quantidade then
      raise exception 'Estoque insuficiente de % (%) — restam %.',
        (select pr.nome from variacoes v join produtos pr on pr.id = v.produto_id where v.id = v_item.variacao_id),
        (select v.tamanho from variacoes v where v.id = v_item.variacao_id),
        greatest(v_disponivel, 0);
    end if;

    insert into itens_pedido (pedido_id, variacao_id, produto_nome, cor, tamanho, quantidade, preco_unitario, modo)
    select v_pedido.id, v.id, pr.nome, pr.cor, v.tamanho, v_item.quantidade, pr.preco, pr.modo
    from variacoes v join produtos pr on pr.id = v.produto_id
    where v.id = v_item.variacao_id;
  end loop;

  select coalesce(sum(i.quantidade * i.preco_unitario), 0) into v_total
  from itens_pedido i where i.pedido_id = v_pedido.id;

  -- o desconto nunca deixa o pedido negativo
  v_desconto := least(v_desconto, v_total);
  v_total := v_total - v_desconto;

  update pedidos
  set total = v_total, desconto = v_desconto, cupom_codigo = v_cupom
  where pedidos.id = v_pedido.id;

  return query select v_pedido.id, v_pedido.codigo, v_total;
end;
$$;

grant execute on function criar_pedido(text, text, jsonb, text) to anon, authenticated;
