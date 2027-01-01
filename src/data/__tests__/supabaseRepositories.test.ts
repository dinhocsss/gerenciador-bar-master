import type { SupabaseClient } from '@supabase/supabase-js';
import { Produto } from '../../domain/entities/Produto';
import { SupabaseClienteRepository } from '../supabase/SupabaseClienteRepository';
import { SupabaseCreditoRepository } from '../supabase/SupabaseCreditoRepository';
import { SupabaseProdutoRepository } from '../supabase/SupabaseProdutoRepository';

interface RespostaSupabaseMock {
  data?: unknown;
  error?: { message: string; code?: string; status?: number } | null;
}

function criarQueryBuilderMock(resposta: RespostaSupabaseMock) {
  const promessa = Promise.resolve({
    data: resposta.data ?? null,
    error: resposta.error ?? null,
  });

  const builder: Record<string, jest.Mock> = {
    select: jest.fn(),
    insert: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
    eq: jest.fn(),
    in: jest.fn(),
    ilike: jest.fn(),
    order: jest.fn(),
    single: jest.fn(() => promessa),
    maybeSingle: jest.fn(() => promessa),
  };

  for (const metodo of ['select', 'insert', 'update', 'delete', 'eq', 'in', 'ilike', 'order']) {
    builder[metodo].mockReturnValue(builder);
  }

  // Permite `await builder` diretamente
  (builder as unknown as PromiseLike<unknown>).then = promessa.then.bind(promessa);
  return builder;
}

function criarSupabaseMock() {
  const signOut = jest.fn().mockResolvedValue({ error: null });
  const rpc = jest.fn();
  const from = jest.fn();

  const client = {
    from,
    rpc,
    auth: {
      signOut,
    },
  } as unknown as SupabaseClient;

  return { client, from, rpc, signOut };
}

describe('SupabaseProdutoRepository', () => {
  test('lista produtos convertendo campos numéricos e ordenando sem diferenciar maiúsculas', async () => {
    const { client, from } = criarSupabaseMock();
    from.mockReturnValueOnce(
      criarQueryBuilderMock({
        data: [
          {
            id: '2',
            nome: 'skol 300ml',
            preco: '5.50',
            quantidade_estoque: '12',
            qtd_promocao: '3',
            preco_promocao: '14.00',
          },
          {
            id: '1',
            nome: 'Água Mineral',
            preco: '3.00',
            quantidade_estoque: '20',
            qtd_promocao: '0',
            preco_promocao: '0',
          },
        ],
      })
    );

    const repo = new SupabaseProdutoRepository(() => client);
    const produtos = await repo.listarTodos();

    expect(produtos).toHaveLength(2);
    expect(produtos[0].getNome()).toBe('Água Mineral');
    expect(produtos[1].getId()).toBe(2);
    expect(produtos[1].getPreco()).toBe(5.5);
    expect(produtos[1].getQtdPromocao()).toBe(3);
    expect(produtos[1].getPrecoPromocao()).toBe(14);
  });

  test('escapa coringas em buscarPorNome com ilike', async () => {
    const { client, from } = criarSupabaseMock();
    const builder = criarQueryBuilderMock({ data: [] });
    from.mockReturnValueOnce(builder);

    const repo = new SupabaseProdutoRepository(() => client);
    await repo.buscarPorNome('100%_puro');

    expect(builder.ilike).toHaveBeenCalledWith('nome', '%100\\%\\_puro%');
  });

  test('traduz erro 23503 ao tentar remover produto vinculado a comanda ativa', async () => {
    const { client, from } = criarSupabaseMock();
    from.mockReturnValueOnce(
      criarQueryBuilderMock({
        error: { message: 'violates foreign key constraint', code: '23503' },
      })
    );

    const repo = new SupabaseProdutoRepository(() => client);
    await expect(repo.remover(10)).rejects.toThrow(/vinculado a uma comanda ativa/i);
  });

  test('salva e atualiza produto corretamente incluindo estoque_minimo', async () => {
    const { client, from } = criarSupabaseMock();
    const insertBuilder = criarQueryBuilderMock({
      data: {
        id: 7,
        nome: 'Cracudinha',
        preco: 5,
        quantidade_estoque: 10,
        qtd_promocao: 3,
        preco_promocao: 12,
        estoque_minimo: 10,
      },
    });
    const updateBuilder = criarQueryBuilderMock({ data: null });
    from.mockReturnValueOnce(insertBuilder).mockReturnValueOnce(updateBuilder);

    const repo = new SupabaseProdutoRepository(() => client);
    const criado = await repo.salvar('Cracudinha', 5, 10, 3, 12, 10);
    expect(criado.getId()).toBe(7);
    expect(criado.temPromocaoAtiva()).toBe(true);
    expect(criado.getEstoqueMinimo()).toBe(10);
    expect(criado.precisaReposicao()).toBe(true);
    expect(insertBuilder.insert).toHaveBeenCalledWith(
      expect.objectContaining({ estoque_minimo: 10 })
    );

    await repo.atualizar(new Produto(7, 'Cracudinha', 5.5, 30, 3, 13, 12));
    expect(updateBuilder.update).toHaveBeenCalledWith(
      expect.objectContaining({ estoque_minimo: 12 })
    );
    expect(from).toHaveBeenCalledTimes(2);
  });
});

describe('SupabaseClienteRepository', () => {
  test('cria cliente com pedido via RPC atômica', async () => {
    const { client, rpc } = criarSupabaseMock();
    rpc.mockResolvedValueOnce({
      data: [
        {
          cliente_id: 1,
          cliente_nome: 'João',
          pedido_id: 10,
          pedido_data: '2026-12-08T20:00:00.000Z',
          pedido_status_pagamento: false,
          pedido_pendurado: false,
          pedido_data_pendurado: null,
        },
      ],
      error: null,
    });

    const repo = new SupabaseClienteRepository(() => client);
    const cliente = await repo.criarClienteComPedido('  João  ');

    expect(rpc).toHaveBeenCalledWith('rpc_criar_cliente_com_pedido', { p_nome: 'João' });
    expect(cliente.getId()).toBe(1);
    expect(cliente.getNome()).toBe('João');
    expect(cliente.getPedido().getId()).toBe(10);
  });

  test('lista clientes ativos em consulta única aninhada montando itens, purrinha com estoque_baixado, pagamentos e pendurado', async () => {
    const { client, from } = criarSupabaseMock();

    from.mockReturnValueOnce(
      criarQueryBuilderMock({
        data: [
          {
            id: 1,
            nome: 'Carlos',
            pedido_id: 100,
            pedidos: {
              id: 100,
              data: '2026-12-06T20:00:00.000Z',
              status_pagamento: false,
              pendurado: true,
              data_pendurado: '2026-12-06T21:00:00.000Z',
              itens_pedido: [
                {
                  id: 50,
                  pedido_id: 100,
                  quantidade: 3,
                  produtos: {
                    id: 10,
                    nome: 'Skol',
                    preco: '5.00',
                    quantidade_estoque: 15,
                    qtd_promocao: 3,
                    preco_promocao: '12.00',
                  },
                },
              ],
              rodadas_purrinha: [
                {
                  id: 60,
                  pedido_id: 100,
                  cliente_nome: 'Carlos',
                  produto_id: 10,
                  produto_nome: 'Skol',
                  quantidade: 3,
                  valor_registrado: '12.00',
                  pago: false,
                  data: '2026-12-06T20:30:00.000Z',
                  estoque_baixado: 0,
                  produtos: {
                    id: 10,
                    nome: 'Skol',
                    preco: '5.00',
                    quantidade_estoque: 15,
                    qtd_promocao: 3,
                    preco_promocao: '12.00',
                  },
                },
              ],
              pagamentos_parciais: [
                {
                  id: 70,
                  pedido_id: 100,
                  valor: '10.00',
                  data: '2026-12-07T18:00:00.000Z',
                },
              ],
            },
          },
        ],
      })
    );

    const repo = new SupabaseClienteRepository(() => client);
    const clientes = await repo.listarClientesAtivos();

    expect(from).toHaveBeenCalledTimes(1);
    expect(clientes).toHaveLength(1);
    const pedido = clientes[0].getPedido();
    expect(pedido.calcularTotalItens()).toBe(12);
    expect(pedido.calcularTotalPurrinhaPendente()).toBe(12);
    expect(pedido.calcularTotalPagoParcial()).toBe(10);
    expect(pedido.calcularSaldoRestante()).toBe(14);
    expect(pedido.isPendurado()).toBe(true);
    expect(pedido.getRodadasPurrinha()[0].getEstoqueBaixado()).toBe(0);
  });

  test('chama RPCs atômicas para itens, purrinha, pagamento parcial, pagar depois e arquivamento', async () => {
    const { client, rpc } = criarSupabaseMock();
    rpc
      .mockResolvedValueOnce({
        data: [{ produto_nome: 'Skol', estoque_anterior: 1, estoque_atual: 0 }],
        error: null,
      })
      .mockResolvedValueOnce({
        data: [{ produto_nome: 'Skol', estoque_anterior: 0, estoque_atual: 0 }],
        error: null,
      })
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({
        data: [
          {
            id: 99,
            pedido_id: 10,
            valor: '20.00',
            data: '2026-12-08T22:00:00.000Z',
          },
        ],
        error: null,
      })
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: 2, error: null });

    const repo = new SupabaseClienteRepository(() => client);

    const movItem = await repo.adicionarItemEAbaixarEstoque(10, 5, 1);
    expect(movItem).toEqual({ produtoNome: 'Skol', estoqueAnterior: 1, estoqueAtual: 0 });
    expect(rpc).toHaveBeenNthCalledWith(1, 'rpc_adicionar_item_e_baixar_estoque', {
      p_pedido_id: 10,
      p_produto_id: 5,
      p_quantidade: 1,
    });

    const movPurrinha = await repo.registrarRodadaPurrinha(10, 5);
    expect(movPurrinha.estoqueAtual).toBe(0);
    expect(rpc).toHaveBeenNthCalledWith(2, 'rpc_registrar_rodada_purrinha', {
      p_pedido_id: 10,
      p_produto_id: 5,
    });

    await repo.estornarRodadaPurrinha(55);
    expect(rpc).toHaveBeenNthCalledWith(3, 'rpc_estornar_rodada_purrinha', { p_rodada_id: 55 });

    const pag = await repo.registrarPagamentoParcial(10, 20);
    expect(pag.getId()).toBe(99);
    expect(pag.getValor()).toBe(20);

    await repo.atualizarStatusPagarDepois(10, true);
    expect(rpc).toHaveBeenNthCalledWith(5, 'rpc_atualizar_status_pagar_depois', {
      p_pedido_id: 10,
      p_pendurado: true,
    });

    await repo.removerPedidoDefinitivamente(10);
    expect(rpc).toHaveBeenNthCalledWith(6, 'rpc_arquivar_pedido_definitivamente', {
      p_pedido_id: 10,
    });

    const limpos = await repo.limparPedidosPendentesArquivamento();
    expect(limpos).toBe(2);
    expect(rpc).toHaveBeenNthCalledWith(7, 'rpc_limpar_pedidos_pendentes_arquivamento');
  });

  test('força logout local e informa sessão expirada ao receber erro PGRST301 / JWT expired', async () => {
    const { client, rpc, signOut } = criarSupabaseMock();
    rpc.mockResolvedValueOnce({
      data: null,
      error: { message: 'JWT expired', code: 'PGRST301', status: 401 },
    });

    const repo = new SupabaseClienteRepository(() => client);
    await expect(repo.atualizarStatusPagarDepois(10, true)).rejects.toThrow(
      'Sua sessão expirou. Faça login novamente.'
    );
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  test('retorna mensagem amigável quando não há conexão de rede', async () => {
    const { client, from } = criarSupabaseMock();
    from.mockReturnValueOnce(
      criarQueryBuilderMock({
        error: { message: 'TypeError: Network request failed' },
      })
    );

    const repo = new SupabaseClienteRepository(() => client);
    await expect(repo.listarClientesAtivos()).rejects.toThrow(/sem conexão com a internet/i);
  });

  test('estornarPagamentoParcial chama rpc_estornar_pagamento_parcial_seguro e repassa erro', async () => {
    const { client, rpc } = criarSupabaseMock();
    rpc.mockResolvedValueOnce({
      data: null,
      error: { message: 'Pagamento parcial não encontrado.' },
    });

    const repo = new SupabaseClienteRepository(() => client);
    await expect(repo.estornarPagamentoParcial(999)).rejects.toThrow(
      'Pagamento parcial não encontrado.'
    );
    expect(rpc).toHaveBeenCalledWith('rpc_estornar_pagamento_parcial_seguro', {
      p_pagamento_id: 999,
    });
  });
});

describe('SupabaseCreditoRepository', () => {
  test('lista créditos com movimentações aninhadas em consulta única', async () => {
    const { client, from } = criarSupabaseMock();
    from.mockReturnValueOnce(
      criarQueryBuilderMock({
        data: [
          {
            id: 1,
            chave_cliente: 'gustavo',
            cliente_nome: 'Gustavo',
            tipo: 'DINHEIRO',
            saldo_valor: '50.00',
            produto_id: null,
            produto_nome: null,
            quantidade_disponivel: 0,
            atualizado_em: '2026-12-19T18:00:00.000Z',
            produtos: null,
            movimentacoes_credito: [
              {
                id: 10,
                credito_id: 1,
                tipo_movimentacao: 'ADICAO_DINHEIRO',
                valor: '50.00',
                quantidade: 0,
                estoque_movimentado: 0,
                pedido_id: null,
                item_pedido_id: null,
                pagamento_parcial_id: null,
                observacao: 'Adiantou no PIX',
                estornada: false,
                data: '2026-12-19T18:00:00.000Z',
              },
            ],
          },
        ],
      })
    );

    const repo = new SupabaseCreditoRepository(() => client);
    const lista = await repo.listarTodos();

    expect(from).toHaveBeenCalledTimes(1);
    expect(lista).toHaveLength(1);
    expect(lista[0].getSaldoValor()).toBe(50);
    expect(lista[0].getMovimentacoes()).toHaveLength(1);
  });

  test('chama RPCs atômicas de dinheiro, item, conversão, resgate e estorno', async () => {
    const { client, rpc } = criarSupabaseMock();
    rpc
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({
        data: [{ pagamento_parcial_id: 5, valor_usado: '30.00', saldo_credito_restante: '20.00' }],
        error: null,
      })
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({
        data: [
          {
            credito_id: 2,
            produto_nome: 'Skol',
            quantidade_disponivel: 2,
            estoque_devolvido: 2,
          },
        ],
        error: null,
      })
      .mockResolvedValueOnce({
        data: [
          {
            produto_nome: 'Skol',
            estoque_anterior: 5,
            estoque_atual: 4,
            quantidade_restante: 1,
          },
        ],
        error: null,
      })
      .mockResolvedValueOnce({ data: null, error: null });

    const repo = new SupabaseCreditoRepository(() => client);

    await repo.adicionarCreditoDinheiro('Gustavo', 50, 'PIX');
    expect(rpc).toHaveBeenNthCalledWith(1, 'rpc_adicionar_credito_dinheiro', {
      p_cliente_nome: 'Gustavo',
      p_valor: 50,
      p_observacao: 'PIX',
    });

    const uso = await repo.usarCreditoDinheiroNaComanda(10, 1, 30);
    expect(uso).toEqual({ pagamentoParcialId: 5, valorUsado: 30, saldoCreditoRestante: 20 });

    await repo.adicionarCreditoItem('João', 7, 2);
    expect(rpc).toHaveBeenNthCalledWith(3, 'rpc_adicionar_credito_item', {
      p_cliente_nome: 'João',
      p_produto_id: 7,
      p_quantidade: 2,
      p_observacao: null,
    });

    const conv = await repo.converterItemComandaEmCredito(10, 4, 2);
    expect(conv.estoqueDevolvido).toBe(2);

    const resgate = await repo.resgatarCreditoItem(2, 1, 10);
    expect(resgate).toEqual({
      produtoNome: 'Skol',
      estoqueAnterior: 5,
      estoqueAtual: 4,
      quantidadeRestante: 1,
    });

    await repo.estornarMovimentacao(99);
    expect(rpc).toHaveBeenNthCalledWith(6, 'rpc_estornar_movimentacao_credito', {
      p_movimentacao_id: 99,
    });
  });

  test('SupabaseClienteRepository fecha conta com excedente e desfaz fechamento via RPCs atômicas', async () => {
    const { client, rpc } = criarSupabaseMock();
    rpc
      .mockResolvedValueOnce({
        data: [
          {
            pedido_id: 10,
            saldo_quitado: '20.00',
            excedente: '30.00',
            credito_dinheiro_valor: '6.00',
            credito_item_quantidade: 6,
            credito_item_produto_nome: 'Skol 300ml',
            troco_fisico: '0.00',
            movimentacao_ids: ['101', '102'],
          },
        ],
        error: null,
      })
      .mockResolvedValueOnce({ data: null, error: null });

    const repo = new SupabaseClienteRepository(() => client);

    const res = await repo.fecharContaComExcedente(10, {
      valorRecebido: 50,
      modoExcedente: 'CREDITO_ITEM',
      produtoId: 7,
      quantidadeItem: 6,
      destinoResto: 'CREDITO_DINHEIRO',
    });

    expect(rpc).toHaveBeenNthCalledWith(1, 'rpc_fechar_conta_com_excedente', {
      p_pedido_id: 10,
      p_valor_recebido: 50,
      p_modo_excedente: 'CREDITO_ITEM',
      p_produto_id: 7,
      p_quantidade_item: 6,
      p_destino_resto: 'CREDITO_DINHEIRO',
    });
    expect(res).toEqual({
      pedidoId: 10,
      saldoQuitado: 20,
      excedente: 30,
      creditoDinheiroValor: 6,
      creditoItemQuantidade: 6,
      creditoItemProdutoNome: 'Skol 300ml',
      trocoFisico: 0,
      movimentacaoIds: [101, 102],
    });

    await repo.desfazerFechamentoConta(10, [101, 102]);
    expect(rpc).toHaveBeenNthCalledWith(2, 'rpc_desfazer_fechamento_conta', {
      p_pedido_id: 10,
      p_movimentacao_ids: [101, 102],
    });
  });
});
