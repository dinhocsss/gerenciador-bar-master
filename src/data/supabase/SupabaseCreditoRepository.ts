import type { SupabaseClient } from '@supabase/supabase-js';
import {
  Credito,
  MovimentacaoCredito,
  TipoCredito,
  TipoMovimentacaoCredito,
} from '../../domain/entities/Credito';
import {
  ICreditoRepository,
  ResultadoConversaoItemCredito,
  ResultadoResgateCreditoItem,
  ResultadoUsoCreditoDinheiro,
} from '../../domain/repositories/ICreditoRepository';
import { getSupabaseClient } from './supabaseClient';
import { lancarErroSupabase } from './supabaseError';

interface MovimentacaoCreditoSupabaseRow {
  id: number | string;
  credito_id: number | string;
  tipo_movimentacao: TipoMovimentacaoCredito;
  valor: number | string;
  quantidade: number | string;
  estoque_movimentado: number | string;
  pedido_id: number | string | null;
  item_pedido_id: number | string | null;
  pagamento_parcial_id: number | string | null;
  observacao: string | null;
  estornada: boolean;
  data: string;
}

interface ProdutoNomeRow {
  nome: string;
}

interface CreditoSupabaseRow {
  id: number | string;
  chave_cliente: string;
  cliente_nome: string;
  tipo: TipoCredito;
  saldo_valor: number | string;
  produto_id: number | string | null;
  produto_nome: string | null;
  quantidade_disponivel: number | string;
  atualizado_em: string;
  produtos?: ProdutoNomeRow | ProdutoNomeRow[] | null;
  movimentacoes_credito?: MovimentacaoCreditoSupabaseRow[] | null;
}

interface RpcUsoCreditoDinheiroRow {
  pagamento_parcial_id: number | string;
  valor_usado: number | string;
  saldo_credito_restante: number | string;
}

interface RpcConversaoItemRow {
  credito_id: number | string;
  produto_nome: string;
  quantidade_disponivel: number | string;
  estoque_devolvido: number | string;
}

interface RpcResgateItemRow {
  produto_nome: string;
  estoque_anterior: number | string;
  estoque_atual: number | string;
  quantidade_restante: number | string;
}

const SELECT_CREDITOS_COMPLETO =
  'id, chave_cliente, cliente_nome, tipo, saldo_valor, produto_id, produto_nome, quantidade_disponivel, atualizado_em, produtos(nome), movimentacoes_credito(id, credito_id, tipo_movimentacao, valor, quantidade, estoque_movimentado, pedido_id, item_pedido_id, pagamento_parcial_id, observacao, estornada, data)';

function desembrulharRelacao<T>(valor: T | T[] | null | undefined): T | null {
  if (!valor) return null;
  return Array.isArray(valor) ? (valor[0] ?? null) : valor;
}

function extrairPrimeiroRegistroRpc<T>(data: T | T[] | null | undefined): T | null {
  if (!data) return null;
  return Array.isArray(data) ? (data[0] ?? null) : data;
}

export class SupabaseCreditoRepository implements ICreditoRepository {
  constructor(private readonly obterCliente: () => SupabaseClient = getSupabaseClient) {}

  private mapRowToEntity(row: CreditoSupabaseRow): Credito {
    const prodRel = desembrulharRelacao(row.produtos);
    const produtoNomeFinal = prodRel?.nome ?? row.produto_nome ?? null;

    const movimentacoes = [...(row.movimentacoes_credito ?? [])]
      .sort((a, b) => Number(b.id) - Number(a.id))
      .map(
        (m) =>
          new MovimentacaoCredito(
            Number(m.id),
            Number(m.credito_id),
            m.tipo_movimentacao,
            Number(m.valor),
            Number(m.quantidade),
            Number(m.estoque_movimentado),
            m.pedido_id === null ? null : Number(m.pedido_id),
            m.item_pedido_id === null ? null : Number(m.item_pedido_id),
            m.pagamento_parcial_id === null ? null : Number(m.pagamento_parcial_id),
            m.observacao ?? null,
            Boolean(m.estornada),
            new Date(m.data),
            produtoNomeFinal
          )
      );

    return new Credito(
      Number(row.id),
      row.chave_cliente,
      row.cliente_nome,
      row.tipo,
      Number(row.saldo_valor),
      row.produto_id === null ? null : Number(row.produto_id),
      produtoNomeFinal,
      Number(row.quantidade_disponivel),
      new Date(row.atualizado_em),
      movimentacoes
    );
  }

  public async listarTodos(): Promise<Credito[]> {
    const supabase = this.obterCliente();
    const { data, error } = await supabase
      .from('creditos')
      .select(SELECT_CREDITOS_COMPLETO)
      .order('atualizado_em', { ascending: false });

    if (error) {
      await lancarErroSupabase(supabase, error, 'Não foi possível carregar os créditos.');
    }

    return ((data ?? []) as CreditoSupabaseRow[]).map((row) => this.mapRowToEntity(row));
  }

  public async adicionarCreditoDinheiro(
    clienteNome: string,
    valor: number,
    observacao?: string
  ): Promise<void> {
    const supabase = this.obterCliente();
    const { error } = await supabase.rpc('rpc_adicionar_credito_dinheiro', {
      p_cliente_nome: clienteNome,
      p_valor: valor,
      p_observacao: observacao ?? null,
    });

    if (error) {
      await lancarErroSupabase(supabase, error, 'Não foi possível registrar o crédito em dinheiro.');
    }
  }

  public async usarCreditoDinheiroNaComanda(
    pedidoId: number,
    creditoId: number,
    valor: number
  ): Promise<ResultadoUsoCreditoDinheiro> {
    const supabase = this.obterCliente();
    const { data, error } = await supabase.rpc('rpc_usar_credito_dinheiro_na_comanda', {
      p_pedido_id: pedidoId,
      p_credito_id: creditoId,
      p_valor: valor,
    });

    if (error) {
      await lancarErroSupabase(supabase, error, 'Não foi possível abater com o crédito.');
    }

    const row = extrairPrimeiroRegistroRpc<RpcUsoCreditoDinheiroRow>(
      data as RpcUsoCreditoDinheiroRow | RpcUsoCreditoDinheiroRow[] | null
    );
    if (!row) {
      throw new Error('Não foi possível confirmar o uso do crédito.');
    }

    return {
      pagamentoParcialId: Number(row.pagamento_parcial_id),
      valorUsado: Number(row.valor_usado),
      saldoCreditoRestante: Number(row.saldo_credito_restante),
    };
  }

  public async adicionarCreditoItem(
    clienteNome: string,
    produtoId: number,
    quantidade: number,
    observacao?: string
  ): Promise<void> {
    const supabase = this.obterCliente();
    const { error } = await supabase.rpc('rpc_adicionar_credito_item', {
      p_cliente_nome: clienteNome,
      p_produto_id: produtoId,
      p_quantidade: quantidade,
      p_observacao: observacao ?? null,
    });

    if (error) {
      await lancarErroSupabase(supabase, error, 'Não foi possível registrar o crédito de item.');
    }
  }

  public async converterItemComandaEmCredito(
    pedidoId: number,
    itemId: number,
    quantidade: number
  ): Promise<ResultadoConversaoItemCredito> {
    const supabase = this.obterCliente();
    const { data, error } = await supabase.rpc('rpc_converter_item_comanda_em_credito', {
      p_pedido_id: pedidoId,
      p_item_id: itemId,
      p_quantidade: quantidade,
    });

    if (error) {
      await lancarErroSupabase(
        supabase,
        error,
        'Não foi possível guardar o item como crédito.'
      );
    }

    const row = extrairPrimeiroRegistroRpc<RpcConversaoItemRow>(
      data as RpcConversaoItemRow | RpcConversaoItemRow[] | null
    );
    if (!row) {
      throw new Error('Não foi possível confirmar a conversão do item em crédito.');
    }

    return {
      creditoId: Number(row.credito_id),
      produtoNome: row.produto_nome,
      quantidadeDisponivel: Number(row.quantidade_disponivel),
      estoqueDevolvido: Number(row.estoque_devolvido),
    };
  }

  public async resgatarCreditoItem(
    creditoId: number,
    quantidade: number,
    pedidoId?: number | null
  ): Promise<ResultadoResgateCreditoItem> {
    const supabase = this.obterCliente();
    const { data, error } = await supabase.rpc('rpc_resgatar_credito_item', {
      p_credito_id: creditoId,
      p_quantidade: quantidade,
      p_pedido_id: pedidoId ?? null,
    });

    if (error) {
      await lancarErroSupabase(supabase, error, 'Não foi possível resgatar o item de crédito.');
    }

    const row = extrairPrimeiroRegistroRpc<RpcResgateItemRow>(
      data as RpcResgateItemRow | RpcResgateItemRow[] | null
    );
    if (!row) {
      throw new Error('Não foi possível confirmar o resgate do item.');
    }

    return {
      produtoNome: row.produto_nome,
      estoqueAnterior: Number(row.estoque_anterior),
      estoqueAtual: Number(row.estoque_atual),
      quantidadeRestante: Number(row.quantidade_restante),
    };
  }

  public async estornarMovimentacao(movimentacaoId: number): Promise<void> {
    const supabase = this.obterCliente();
    const { error } = await supabase.rpc('rpc_estornar_movimentacao_credito', {
      p_movimentacao_id: movimentacaoId,
    });

    if (error) {
      await lancarErroSupabase(supabase, error, 'Não foi possível estornar a movimentação.');
    }
  }
}
