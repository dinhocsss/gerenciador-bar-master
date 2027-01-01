-- ============================================================================
-- AMARELO — Migração 004: Fechamento de Conta com Crédito Excedente (Atômico)
-- Aditiva, idempotente e 100% retrocompatível com os APKs já em produção.
-- ============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.rpc_fechar_conta_com_excedente(
  p_pedido_id BIGINT,
  p_valor_recebido NUMERIC,
  p_modo_excedente TEXT DEFAULT 'NENHUM',
  p_produto_id BIGINT DEFAULT NULL,
  p_quantidade_item INTEGER DEFAULT 0,
  p_destino_resto TEXT DEFAULT 'TROCO_FISICO'
)
RETURNS TABLE (
  pedido_id BIGINT,
  saldo_quitado NUMERIC(10, 2),
  excedente NUMERIC(10, 2),
  credito_dinheiro_valor NUMERIC(10, 2),
  credito_item_quantidade INTEGER,
  credito_item_produto_nome TEXT,
  troco_fisico NUMERIC(10, 2),
  movimentacao_ids BIGINT[]
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_cliente_nome TEXT;
  v_status_pagamento BOOLEAN;
  v_chave TEXT;
  v_saldo_comanda NUMERIC(10, 2);
  v_valor_recebido NUMERIC(10, 2);
  v_excedente NUMERIC(10, 2);
  v_modo TEXT;
  v_destino_resto TEXT;
  v_produto public.produtos%ROWTYPE;
  v_valor_itens NUMERIC(10, 2) := 0;
  v_resto NUMERIC(10, 2) := 0;
  v_credito_dinheiro_valor NUMERIC(10, 2) := 0;
  v_credito_item_qtd INTEGER := 0;
  v_credito_item_nome TEXT := NULL;
  v_troco_fisico NUMERIC(10, 2) := 0;
  v_credito public.creditos%ROWTYPE;
  v_mov_id BIGINT;
  v_mov_ids BIGINT[] := ARRAY[]::BIGINT[];
  v_lotes INTEGER;
  v_avulsos INTEGER;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sessão não autenticada.';
  END IF;

  SELECT c.nome, p.status_pagamento
  INTO v_cliente_nome, v_status_pagamento
  FROM public.clientes c
  INNER JOIN public.pedidos p ON p.id = c.pedido_id
  WHERE c.pedido_id = p_pedido_id
  FOR UPDATE OF p;

  IF NOT FOUND OR v_status_pagamento THEN
    RAISE EXCEPTION 'Comanda não encontrada ou já finalizada.';
  END IF;

  v_saldo_comanda := public.fn_calcular_saldo_restante(p_pedido_id);
  v_valor_recebido := ROUND(COALESCE(p_valor_recebido, 0), 2);

  IF v_valor_recebido < v_saldo_comanda THEN
    RAISE EXCEPTION 'O valor recebido é menor que o saldo restante da comanda. Use pagamento parcial.';
  END IF;

  v_excedente := ROUND(v_valor_recebido - v_saldo_comanda, 2);
  v_modo := UPPER(TRIM(COALESCE(p_modo_excedente, 'NENHUM')));
  v_destino_resto := UPPER(TRIM(COALESCE(p_destino_resto, 'TROCO_FISICO')));

  IF v_modo NOT IN ('NENHUM', 'TROCO_FISICO', 'CREDITO_DINHEIRO', 'CREDITO_ITEM') THEN
    RAISE EXCEPTION 'Modo de excedente inválido.';
  END IF;

  IF v_destino_resto NOT IN ('TROCO_FISICO', 'CREDITO_DINHEIRO') THEN
    RAISE EXCEPTION 'Destino do resto inválido.';
  END IF;

  UPDATE public.pedidos
  SET status_pagamento = true
  WHERE id = p_pedido_id;

  IF v_excedente <= 0 OR v_modo IN ('NENHUM', 'TROCO_FISICO') THEN
    v_troco_fisico := v_excedente;
    RETURN QUERY SELECT
      p_pedido_id,
      v_saldo_comanda,
      v_excedente,
      v_credito_dinheiro_valor,
      v_credito_item_qtd,
      v_credito_item_nome,
      v_troco_fisico,
      v_mov_ids;
    RETURN;
  END IF;

  v_chave := public.fn_normalizar_chave_cliente(v_cliente_nome);

  IF v_modo = 'CREDITO_DINHEIRO' THEN
    SELECT *
    INTO v_credito
    FROM public.creditos c
    WHERE c.chave_cliente = v_chave
      AND c.tipo = 'DINHEIRO'
    FOR UPDATE;

    IF FOUND THEN
      UPDATE public.creditos
      SET saldo_valor = ROUND(public.creditos.saldo_valor + v_excedente, 2),
          cliente_nome = v_cliente_nome,
          atualizado_em = now()
      WHERE id = v_credito.id
      RETURNING * INTO v_credito;
    ELSE
      INSERT INTO public.creditos (
        chave_cliente,
        cliente_nome,
        tipo,
        saldo_valor,
        produto_id,
        produto_nome,
        quantidade_disponivel
      )
      VALUES (v_chave, v_cliente_nome, 'DINHEIRO', v_excedente, NULL, NULL, 0)
      RETURNING * INTO v_credito;
    END IF;

    INSERT INTO public.movimentacoes_credito (
      credito_id,
      tipo_movimentacao,
      valor,
      quantidade,
      estoque_movimentado,
      pedido_id,
      observacao
    )
    VALUES (
      v_credito.id,
      'ADICAO_DINHEIRO',
      v_excedente,
      0,
      0,
      p_pedido_id,
      'Troco do fechamento da comanda'
    )
    RETURNING id INTO v_mov_id;

    v_mov_ids := array_append(v_mov_ids, v_mov_id);
    v_credito_dinheiro_valor := v_excedente;
    v_troco_fisico := 0;

  ELSIF v_modo = 'CREDITO_ITEM' THEN
    IF p_produto_id IS NULL THEN
      RAISE EXCEPTION 'Selecione o produto para converter o excedente em crédito de item.';
    END IF;

    IF p_quantidade_item IS NULL OR p_quantidade_item <= 0 THEN
      RAISE EXCEPTION 'Informe uma quantidade válida maior que zero para o crédito de item.';
    END IF;

    SELECT *
    INTO v_produto
    FROM public.produtos
    WHERE id = p_produto_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Produto selecionado não foi encontrado no cardápio.';
    END IF;

    IF v_produto.qtd_promocao > 1 AND v_produto.preco_promocao > 0 THEN
      v_lotes := p_quantidade_item / v_produto.qtd_promocao;
      v_avulsos := p_quantidade_item % v_produto.qtd_promocao;
      v_valor_itens := ROUND((v_lotes * v_produto.preco_promocao) + (v_avulsos * v_produto.preco), 2);
    ELSE
      v_valor_itens := ROUND(p_quantidade_item * v_produto.preco, 2);
    END IF;

    IF v_valor_itens <= 0 THEN
      RAISE EXCEPTION 'O produto selecionado precisa ter preço maior que zero para conversão de crédito.';
    END IF;

    IF v_valor_itens > v_excedente THEN
      RAISE EXCEPTION 'O valor das unidades selecionadas ultrapassa o excedente disponível.';
    END IF;

    v_resto := ROUND(v_excedente - v_valor_itens, 2);

    -- Geladeira intacta: estoque físico só baixa quando o cliente resgatar o item.
    SELECT *
    INTO v_credito
    FROM public.creditos c
    WHERE c.chave_cliente = v_chave
      AND c.tipo = 'ITEM'
      AND c.produto_id = v_produto.id
    FOR UPDATE;

    IF FOUND THEN
      UPDATE public.creditos
      SET quantidade_disponivel = public.creditos.quantidade_disponivel + p_quantidade_item,
          cliente_nome = v_cliente_nome,
          produto_nome = v_produto.nome,
          atualizado_em = now()
      WHERE id = v_credito.id
      RETURNING * INTO v_credito;
    ELSE
      INSERT INTO public.creditos (
        chave_cliente,
        cliente_nome,
        tipo,
        saldo_valor,
        produto_id,
        produto_nome,
        quantidade_disponivel
      )
      VALUES (v_chave, v_cliente_nome, 'ITEM', 0, v_produto.id, v_produto.nome, p_quantidade_item)
      RETURNING * INTO v_credito;
    END IF;

    INSERT INTO public.movimentacoes_credito (
      credito_id,
      tipo_movimentacao,
      valor,
      quantidade,
      estoque_movimentado,
      pedido_id,
      observacao
    )
    VALUES (
      v_credito.id,
      'ADICAO_ITEM',
      0,
      p_quantidade_item,
      0,
      p_pedido_id,
      'Troco do fechamento da comanda'
    )
    RETURNING id INTO v_mov_id;

    v_mov_ids := array_append(v_mov_ids, v_mov_id);
    v_credito_item_qtd := p_quantidade_item;
    v_credito_item_nome := v_produto.nome;

    IF v_resto > 0 AND v_destino_resto = 'CREDITO_DINHEIRO' THEN
      SELECT *
      INTO v_credito
      FROM public.creditos c
      WHERE c.chave_cliente = v_chave
        AND c.tipo = 'DINHEIRO'
      FOR UPDATE;

      IF FOUND THEN
        UPDATE public.creditos
        SET saldo_valor = ROUND(public.creditos.saldo_valor + v_resto, 2),
            cliente_nome = v_cliente_nome,
            atualizado_em = now()
        WHERE id = v_credito.id
        RETURNING * INTO v_credito;
      ELSE
        INSERT INTO public.creditos (
          chave_cliente,
          cliente_nome,
          tipo,
          saldo_valor,
          produto_id,
          produto_nome,
          quantidade_disponivel
        )
        VALUES (v_chave, v_cliente_nome, 'DINHEIRO', v_resto, NULL, NULL, 0)
        RETURNING * INTO v_credito;
      END IF;

      INSERT INTO public.movimentacoes_credito (
        credito_id,
        tipo_movimentacao,
        valor,
        quantidade,
        estoque_movimentado,
        pedido_id,
        observacao
      )
      VALUES (
        v_credito.id,
        'ADICAO_DINHEIRO',
        v_resto,
        0,
        0,
        p_pedido_id,
        'Resto do troco do fechamento da comanda'
      )
      RETURNING id INTO v_mov_id;

      v_mov_ids := array_append(v_mov_ids, v_mov_id);
      v_credito_dinheiro_valor := v_resto;
      v_troco_fisico := 0;
    ELSE
      v_troco_fisico := v_resto;
    END IF;
  END IF;

  RETURN QUERY SELECT
    p_pedido_id,
    v_saldo_comanda,
    v_excedente,
    v_credito_dinheiro_valor,
    v_credito_item_qtd,
    v_credito_item_nome,
    v_troco_fisico,
    v_mov_ids;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_desfazer_fechamento_conta(
  p_pedido_id BIGINT,
  p_movimentacao_ids BIGINT[] DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_pedido public.pedidos%ROWTYPE;
  v_mov_id BIGINT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sessão não autenticada.';
  END IF;

  SELECT *
  INTO v_pedido
  FROM public.pedidos
  WHERE id = p_pedido_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Esta comanda já foi arquivada e não pode mais ser desfeita.';
  END IF;

  IF p_movimentacao_ids IS NOT NULL AND array_length(p_movimentacao_ids, 1) > 0 THEN
    FOR v_mov_id IN
      SELECT mc.id
      FROM public.movimentacoes_credito mc
      WHERE mc.id = ANY(p_movimentacao_ids)
        AND mc.pedido_id = p_pedido_id
        AND mc.tipo_movimentacao IN ('ADICAO_DINHEIRO', 'ADICAO_ITEM')
        AND mc.estornada = false
      ORDER BY mc.id DESC
    LOOP
      PERFORM public.rpc_estornar_movimentacao_credito(v_mov_id);
    END LOOP;
  ELSE
    FOR v_mov_id IN
      SELECT mc.id
      FROM public.movimentacoes_credito mc
      WHERE mc.pedido_id = p_pedido_id
        AND mc.tipo_movimentacao IN ('ADICAO_DINHEIRO', 'ADICAO_ITEM')
        AND mc.estornada = false
      ORDER BY mc.id DESC
    LOOP
      PERFORM public.rpc_estornar_movimentacao_credito(v_mov_id);
    END LOOP;
  END IF;

  UPDATE public.pedidos
  SET status_pagamento = false
  WHERE id = p_pedido_id;
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_fechar_conta_com_excedente(BIGINT, NUMERIC, TEXT, BIGINT, INTEGER, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rpc_desfazer_fechamento_conta(BIGINT, BIGINT[]) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.rpc_fechar_conta_com_excedente(BIGINT, NUMERIC, TEXT, BIGINT, INTEGER, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_desfazer_fechamento_conta(BIGINT, BIGINT[]) TO authenticated;

COMMIT;
