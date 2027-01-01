import type { SupabaseClient } from '@supabase/supabase-js';
import { Cliente } from '../../domain/entities/Cliente';
import { ItemPedido } from '../../domain/entities/ItemPedido';
import { PagamentoParcial } from '../../domain/entities/PagamentoParcial';
import { Pedido } from '../../domain/entities/Pedido';
import { Produto } from '../../domain/entities/Produto';
import { RodadaPurrinha } from '../../domain/entities/RodadaPurrinha';
import {
  IClienteRepository,
  ResultadoMovimentacaoEstoque,
} from '../../domain/repositories/IClienteRepository';
import {
  OpcoesFechamentoComExcedente,
  ResultadoFechamentoConta,
} from '../../domain/utils/fechamentoConta';
import { getSupabaseClient } from './supabaseClient';
import { lancarErroSupabase } from './supabaseError';

interface PedidoAninhadoRow {
  id: number | string;
  data: string;
  status_pagamento: boolean;
  pendurado: boolean;
  data_pendurado: string | null;
  itens_pedido?: ItemPedidoSupabaseRow[] | null;
  rodadas_purrinha?: RodadaPurrinhaSupabaseRow[] | null;
  pagamentos_parciais?: PagamentoParcialSupabaseRow[] | null;
}

const SELECT_CLIENTE_COM_DETALHES =
  'id, nome, pedido_id, pedidos!inner(id, data, status_pagamento, pendurado, data_pendurado, itens_pedido(id, pedido_id, quantidade, produtos!inner(id, nome, preco, quantidade_estoque, qtd_promocao, preco_promocao, estoque_minimo)), rodadas_purrinha(id, pedido_id, cliente_nome, produto_id, produto_nome, quantidade, valor_registrado, pago, data, estoque_baixado, produtos(id, nome, preco, quantidade_estoque, qtd_promocao, preco_promocao, estoque_minimo)), pagamentos_parciais(id, pedido_id, valor, data))';

interface ClienteComPedidoRow {
  id: number | string;
  nome: string;
  pedido_id: number | string;
  pedidos: PedidoAninhadoRow | PedidoAninhadoRow[] | null;
}

interface ProdutoAninhadoRow {
  id: number | string;
  nome: string;
  preco: number | string;
  quantidade_estoque: number | string;
  qtd_promocao: number | string | null;
  preco_promocao: number | string | null;
  estoque_minimo?: number | string | null;
}

interface ItemPedidoSupabaseRow {
  id: number | string;
  pedido_id: number | string;
  quantidade: number | string;
  produtos: ProdutoAninhadoRow | ProdutoAninhadoRow[] | null;
}

interface RodadaPurrinhaSupabaseRow {
  id: number | string;
  pedido_id: number | string | null;
  cliente_nome: string;
  produto_id: number | string | null;
  produto_nome: string;
  quantidade: number | string;
  valor_registrado: number | string;
  pago: boolean;
  data: string;
  estoque_baixado: number | string | null;
  produtos: ProdutoAninhadoRow | ProdutoAninhadoRow[] | null;
}

interface PagamentoParcialSupabaseRow {
  id: number | string;
  pedido_id: number | string;
  valor: number | string;
  data: string;
}

interface RpcCriarClienteRow {
  cliente_id: number | string;
  cliente_nome: string;
  pedido_id: number | string;
  pedido_data: string;
  pedido_status_pagamento: boolean;
  pedido_pendurado: boolean;
  pedido_data_pendurado: string | null;
}

interface RpcMovimentacaoEstoqueRow {
  produto_nome: string;
  estoque_anterior: number | string;
  estoque_atual: number | string;
}

interface RpcFecharContaComExcedenteRow {
  pedido_id: number | string;
  saldo_quitado: number | string;
  excedente: number | string;
  credito_dinheiro_valor: number | string;
  credito_item_quantidade: number | string;
  credito_item_produto_nome: string | null;
  troco_fisico: number | string;
  movimentacao_ids: (number | string)[] | null;
}

function desembrulharRelacao<T>(valor: T | T[] | null | undefined): T | null {
  if (!valor) return null;
  return Array.isArray(valor) ? (valor[0] ?? null) : valor;
}

function extrairPrimeiroRegistroRpc<T>(data: T | T[] | null | undefined): T | null {
  if (!data) return null;
  return Array.isArray(data) ? (data[0] ?? null) : data;
}

export class SupabaseClienteRepository implements IClienteRepository {
  constructor(private readonly obterCliente: () => SupabaseClient = getSupabaseClient) {}

  private mapProduto(row: ProdutoAninhadoRow): Produto {
    return new Produto(
      Number(row.id),
      row.nome,
      Number(row.preco),
      Number(row.quantidade_estoque),
      Number(row.qtd_promocao ?? 0),
      Number(row.preco_promocao ?? 0),
      Number(row.estoque_minimo ?? 0)
    );
  }

  private mapItemPedido(row: ItemPedidoSupabaseRow): ItemPedido | null {
    const prodRow = desembrulharRelacao(row.produtos);
    if (!prodRow) return null;

    return new ItemPedido(Number(row.id), Number(row.quantidade), this.mapProduto(prodRow));
  }

  private mapRodadaPurrinha(row: RodadaPurrinhaSupabaseRow): RodadaPurrinha {
    const prodRow = desembrulharRelacao(row.produtos);
    const produtoAtual = prodRow ? this.mapProduto(prodRow) : null;

    return new RodadaPurrinha(
      Number(row.id),
      row.pedido_id === null ? null : Number(row.pedido_id),
      row.cliente_nome,
      row.produto_id === null ? null : Number(row.produto_id),
      row.produto_nome,
      Number(row.quantidade),
      Number(row.valor_registrado),
      Boolean(row.pago),
      new Date(row.data),
      produtoAtual,
      row.estoque_baixado === null || row.estoque_baixado === undefined
        ? null
        : Number(row.estoque_baixado)
    );
  }

  private mapPagamentoParcial(row: PagamentoParcialSupabaseRow): PagamentoParcial {
    return new PagamentoParcial(
      Number(row.id),
      Number(row.pedido_id),
      Number(row.valor),
      new Date(row.data)
    );
  }

  private mapMovimentacaoEstoque(row: RpcMovimentacaoEstoqueRow): ResultadoMovimentacaoEstoque {
    return {
      produtoNome: row.produto_nome,
      estoqueAnterior: Number(row.estoque_anterior),
      estoqueAtual: Number(row.estoque_atual),
    };
  }

  public async criarClienteComPedido(nomeCliente: string): Promise<Cliente> {
    const supabase = this.obterCliente();
    const { data, error } = await supabase.rpc('rpc_criar_cliente_com_pedido', {
      p_nome: nomeCliente.trim(),
    });

    if (error) {
      await lancarErroSupabase(supabase, error, 'Não foi possível abrir o atendimento.');
    }

    const row = extrairPrimeiroRegistroRpc<RpcCriarClienteRow>(
      data as RpcCriarClienteRow | RpcCriarClienteRow[] | null
    );
    if (!row) {
      throw new Error('Não foi possível confirmar a criação da comanda.');
    }

    const pedido = new Pedido(
      Number(row.pedido_id),
      new Date(row.pedido_data),
      Boolean(row.pedido_status_pagamento),
      [],
      [],
      [],
      Boolean(row.pedido_pendurado),
      row.pedido_data_pendurado ? new Date(row.pedido_data_pendurado) : null
    );

    return new Cliente(Number(row.cliente_id), row.cliente_nome, pedido);
  }

  private mapClienteComPedido(row: ClienteComPedidoRow): Cliente | null {
    const pedidoRow = desembrulharRelacao(row.pedidos);
    if (!pedidoRow) return null;

    const itens = [...(pedidoRow.itens_pedido ?? [])]
      .sort((a, b) => Number(a.id) - Number(b.id))
      .map((r) => this.mapItemPedido(r))
      .filter((item): item is ItemPedido => item !== null);

    const rodadas = [...(pedidoRow.rodadas_purrinha ?? [])]
      .sort((a, b) => Number(b.id) - Number(a.id))
      .map((r) => this.mapRodadaPurrinha(r));

    const pagamentos = [...(pedidoRow.pagamentos_parciais ?? [])]
      .sort((a, b) => Number(b.id) - Number(a.id))
      .map((r) => this.mapPagamentoParcial(r));

    const pedido = new Pedido(
      Number(pedidoRow.id),
      new Date(pedidoRow.data),
      Boolean(pedidoRow.status_pagamento),
      itens,
      rodadas,
      pagamentos,
      Boolean(pedidoRow.pendurado),
      pedidoRow.data_pendurado ? new Date(pedidoRow.data_pendurado) : null
    );

    return new Cliente(Number(row.id), row.nome, pedido);
  }

  public async listarClientesAtivos(): Promise<Cliente[]> {
    const supabase = this.obterCliente();

    const { data, error } = await supabase
      .from('clientes')
      .select(SELECT_CLIENTE_COM_DETALHES)
      .eq('pedidos.status_pagamento', false)
      .order('id', { ascending: true });

    if (error) {
      await lancarErroSupabase(supabase, error, 'Falha ao carregar atendimentos.');
    }

    const clientesRows = (data ?? []) as ClienteComPedidoRow[];
    return clientesRows
      .map((row) => this.mapClienteComPedido(row))
      .filter((cliente): cliente is Cliente => cliente !== null);
  }

  public async buscarPorId(clienteId: number): Promise<Cliente | null> {
    const supabase = this.obterCliente();

    const { data, error } = await supabase
      .from('clientes')
      .select(SELECT_CLIENTE_COM_DETALHES)
      .eq('id', clienteId)
      .maybeSingle();

    if (error) {
      await lancarErroSupabase(supabase, error, 'Falha ao consultar detalhes da comanda.');
    }

    if (!data) return null;
    return this.mapClienteComPedido(data as ClienteComPedidoRow);
  }

  public async adicionarItemEAbaixarEstoque(
    pedidoId: number,
    produtoId: number,
    quantidade: number
  ): Promise<ResultadoMovimentacaoEstoque> {
    const supabase = this.obterCliente();
    const { data, error } = await supabase.rpc('rpc_adicionar_item_e_baixar_estoque', {
      p_pedido_id: pedidoId,
      p_produto_id: produtoId,
      p_quantidade: quantidade,
    });

    if (error) {
      await lancarErroSupabase(supabase, error, 'Erro ao adicionar item na comanda.');
    }

    const row = extrairPrimeiroRegistroRpc<RpcMovimentacaoEstoqueRow>(
      data as RpcMovimentacaoEstoqueRow | RpcMovimentacaoEstoqueRow[] | null
    );
    if (!row) {
      throw new Error('Não foi possível confirmar a movimentação de estoque.');
    }

    return this.mapMovimentacaoEstoque(row);
  }

  public async ajustarQuantidadeItem(
    pedidoId: number,
    itemId: number,
    delta: number
  ): Promise<ResultadoMovimentacaoEstoque | null> {
    if (delta === 0) return null;

    const supabase = this.obterCliente();
    const { data, error } = await supabase.rpc('rpc_ajustar_quantidade_item', {
      p_pedido_id: pedidoId,
      p_item_id: itemId,
      p_delta: delta,
    });

    if (error) {
      await lancarErroSupabase(supabase, error, 'Erro ao atualizar quantidade do item.');
    }

    const row = extrairPrimeiroRegistroRpc<RpcMovimentacaoEstoqueRow>(
      data as RpcMovimentacaoEstoqueRow | RpcMovimentacaoEstoqueRow[] | null
    );
    return row ? this.mapMovimentacaoEstoque(row) : null;
  }

  public async atualizarStatusPagarDepois(pedidoId: number, pendurado: boolean): Promise<void> {
    const supabase = this.obterCliente();
    const { error } = await supabase.rpc('rpc_atualizar_status_pagar_depois', {
      p_pedido_id: pedidoId,
      p_pendurado: pendurado,
    });

    if (error) {
      await lancarErroSupabase(supabase, error, 'Erro ao atualizar status "Pagar depois".');
    }
  }

  public async registrarPagamentoParcial(
    pedidoId: number,
    valor: number
  ): Promise<PagamentoParcial> {
    const supabase = this.obterCliente();
    const { data, error } = await supabase.rpc('rpc_registrar_pagamento_parcial', {
      p_pedido_id: pedidoId,
      p_valor: valor,
    });

    if (error) {
      await lancarErroSupabase(supabase, error, 'Erro ao registrar pagamento parcial.');
    }

    const row = extrairPrimeiroRegistroRpc<PagamentoParcialSupabaseRow>(
      data as PagamentoParcialSupabaseRow | PagamentoParcialSupabaseRow[] | null
    );
    if (!row) {
      throw new Error('Não foi possível confirmar o registro do pagamento parcial.');
    }

    return this.mapPagamentoParcial(row);
  }

  public async estornarPagamentoParcial(pagamentoId: number): Promise<void> {
    const supabase = this.obterCliente();
    const { error } = await supabase.rpc('rpc_estornar_pagamento_parcial_seguro', {
      p_pagamento_id: pagamentoId,
    });

    if (error) {
      await lancarErroSupabase(supabase, error, 'Erro ao estornar pagamento parcial.');
    }
  }

  public async registrarRodadaPurrinha(
    pedidoId: number,
    produtoId: number
  ): Promise<ResultadoMovimentacaoEstoque> {
    const supabase = this.obterCliente();
    const { data, error } = await supabase.rpc('rpc_registrar_rodada_purrinha', {
      p_pedido_id: pedidoId,
      p_produto_id: produtoId,
    });

    if (error) {
      await lancarErroSupabase(supabase, error, 'Falha ao registrar rodada de Purrinha.');
    }

    const row = extrairPrimeiroRegistroRpc<RpcMovimentacaoEstoqueRow>(
      data as RpcMovimentacaoEstoqueRow | RpcMovimentacaoEstoqueRow[] | null
    );
    if (!row) {
      throw new Error('Não foi possível confirmar o registro da Purrinha.');
    }

    return this.mapMovimentacaoEstoque(row);
  }

  public async estornarRodadaPurrinha(rodadaId: number): Promise<void> {
    const supabase = this.obterCliente();
    const { error } = await supabase.rpc('rpc_estornar_rodada_purrinha', {
      p_rodada_id: rodadaId,
    });

    if (error) {
      await lancarErroSupabase(supabase, error, 'Erro ao estornar rodada de Purrinha.');
    }
  }

  public async listarTodasRodadasPurrinha(): Promise<RodadaPurrinha[]> {
    const supabase = this.obterCliente();
    const { data, error } = await supabase
      .from('rodadas_purrinha')
      .select(
        'id, pedido_id, cliente_nome, produto_id, produto_nome, quantidade, valor_registrado, pago, data, estoque_baixado, produtos(id, nome, preco, quantidade_estoque, qtd_promocao, preco_promocao)'
      )
      .order('id', { ascending: false });

    if (error) {
      await lancarErroSupabase(supabase, error, 'Não foi possível carregar o placar da Purrinha.');
    }

    return ((data ?? []) as RodadaPurrinhaSupabaseRow[]).map((row) =>
      this.mapRodadaPurrinha(row)
    );
  }

  public async removerJogadorDoPlacar(chaveClienteNormalizada: string): Promise<void> {
    const supabase = this.obterCliente();
    const { error } = await supabase.rpc('rpc_remover_jogador_placar', {
      p_chave_cliente_normalizada: chaveClienteNormalizada,
    });

    if (error) {
      await lancarErroSupabase(supabase, error, 'Não foi possível remover o jogador do placar.');
    }
  }

  public async limparPlacarContasFechadas(): Promise<number> {
    const supabase = this.obterCliente();
    const { data, error } = await supabase.rpc('rpc_limpar_placar_contas_fechadas');

    if (error) {
      await lancarErroSupabase(supabase, error, 'Não foi possível limpar o placar.');
    }

    return Number(data ?? 0);
  }

  public async atualizarStatusPagamento(pedidoId: number, pago: boolean): Promise<void> {
    const supabase = this.obterCliente();
    const { error } = await supabase
      .from('pedidos')
      .update({ status_pagamento: pago })
      .eq('id', pedidoId);

    if (error) {
      await lancarErroSupabase(supabase, error, 'Erro ao atualizar status da comanda.');
    }
  }

  public async fecharContaComExcedente(
    pedidoId: number,
    opcoes: OpcoesFechamentoComExcedente
  ): Promise<ResultadoFechamentoConta> {
    const supabase = this.obterCliente();
    const { data, error } = await supabase.rpc('rpc_fechar_conta_com_excedente', {
      p_pedido_id: pedidoId,
      p_valor_recebido: opcoes.valorRecebido,
      p_modo_excedente: opcoes.modoExcedente,
      p_produto_id: opcoes.produtoId ?? null,
      p_quantidade_item: opcoes.quantidadeItem ?? 0,
      p_destino_resto: opcoes.destinoResto ?? 'TROCO_FISICO',
    });

    if (error) {
      await lancarErroSupabase(supabase, error, 'Erro ao fechar conta e registrar crédito.');
    }

    const row = extrairPrimeiroRegistroRpc<RpcFecharContaComExcedenteRow>(
      data as RpcFecharContaComExcedenteRow | RpcFecharContaComExcedenteRow[] | null
    );
    if (!row) {
      throw new Error('Não foi possível confirmar o fechamento da conta.');
    }

    return {
      pedidoId: Number(row.pedido_id),
      saldoQuitado: Number(row.saldo_quitado),
      excedente: Number(row.excedente),
      creditoDinheiroValor: Number(row.credito_dinheiro_valor),
      creditoItemQuantidade: Number(row.credito_item_quantidade),
      creditoItemProdutoNome: row.credito_item_produto_nome ?? null,
      trocoFisico: Number(row.troco_fisico),
      movimentacaoIds: (row.movimentacao_ids ?? []).map((id) => Number(id)),
    };
  }

  public async desfazerFechamentoConta(
    pedidoId: number,
    movimentacaoIds?: number[]
  ): Promise<void> {
    const supabase = this.obterCliente();
    const { error } = await supabase.rpc('rpc_desfazer_fechamento_conta', {
      p_pedido_id: pedidoId,
      p_movimentacao_ids:
        movimentacaoIds && movimentacaoIds.length > 0 ? movimentacaoIds : null,
    });

    if (error) {
      await lancarErroSupabase(supabase, error, 'Erro ao desfazer fechamento da conta.');
    }
  }

  public async removerPedidoDefinitivamente(pedidoId: number): Promise<void> {
    const supabase = this.obterCliente();
    const { error } = await supabase.rpc('rpc_arquivar_pedido_definitivamente', {
      p_pedido_id: pedidoId,
    });

    if (error) {
      await lancarErroSupabase(supabase, error, 'Erro ao arquivar comanda finalizada.');
    }
  }

  public async limparPedidosPendentesArquivamento(): Promise<number> {
    const supabase = this.obterCliente();
    const { data, error } = await supabase.rpc('rpc_limpar_pedidos_pendentes_arquivamento');

    if (error) {
      await lancarErroSupabase(
        supabase,
        error,
        'Falha ao limpar comandas pendentes de arquivamento.'
      );
    }

    return Number(data ?? 0);
  }
}
