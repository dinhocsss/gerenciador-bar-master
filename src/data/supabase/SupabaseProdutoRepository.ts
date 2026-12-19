import type { SupabaseClient } from '@supabase/supabase-js';
import { Produto } from '../../domain/entities/Produto';
import { IProdutoRepository } from '../../domain/repositories/IProdutoRepository';
import { getSupabaseClient } from './supabaseClient';
import { lancarErroSupabase } from './supabaseError';

interface ProdutoSupabaseRow {
  id: number | string;
  nome: string;
  preco: number | string;
  quantidade_estoque: number | string;
  qtd_promocao: number | string | null;
  preco_promocao: number | string | null;
  estoque_minimo?: number | string | null;
}

const COLUNAS_PRODUTO =
  'id, nome, preco, quantidade_estoque, qtd_promocao, preco_promocao, estoque_minimo';

function ordenarProdutosPorNome(produtos: Produto[]): Produto[] {
  return [...produtos].sort((a, b) =>
    a.getNome().localeCompare(b.getNome(), 'pt-BR', { sensitivity: 'base' })
  );
}

export class SupabaseProdutoRepository implements IProdutoRepository {
  constructor(private readonly obterCliente: () => SupabaseClient = getSupabaseClient) {}

  private mapRowToEntity(row: ProdutoSupabaseRow): Produto {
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

  public async salvar(
    nome: string,
    preco: number,
    quantidadeEstoque: number,
    qtdPromocao: number = 0,
    precoPromocao: number = 0,
    estoqueMinimo: number = 0
  ): Promise<Produto> {
    const supabase = this.obterCliente();
    const { data, error } = await supabase
      .from('produtos')
      .insert({
        nome,
        preco,
        quantidade_estoque: quantidadeEstoque,
        qtd_promocao: qtdPromocao,
        preco_promocao: precoPromocao,
        estoque_minimo: estoqueMinimo,
      })
      .select(COLUNAS_PRODUTO)
      .single();

    if (error || !data) {
      await lancarErroSupabase(supabase, error, 'Não foi possível cadastrar o produto.');
    }

    return this.mapRowToEntity(data as ProdutoSupabaseRow);
  }

  public async listarTodos(): Promise<Produto[]> {
    const supabase = this.obterCliente();
    const { data, error } = await supabase
      .from('produtos')
      .select(COLUNAS_PRODUTO)
      .order('nome', { ascending: true });

    if (error) {
      await lancarErroSupabase(supabase, error, 'Não foi possível carregar o cardápio.');
    }

    const linhas = (data ?? []) as ProdutoSupabaseRow[];
    return ordenarProdutosPorNome(linhas.map((linha) => this.mapRowToEntity(linha)));
  }

  public async buscarPorNome(termo: string): Promise<Produto[]> {
    const supabase = this.obterCliente();
    const termoSeguro = termo.replace(/[%_]/g, (char) => `\\${char}`);

    const { data, error } = await supabase
      .from('produtos')
      .select(COLUNAS_PRODUTO)
      .ilike('nome', `%${termoSeguro}%`)
      .order('nome', { ascending: true });

    if (error) {
      await lancarErroSupabase(supabase, error, 'Não foi possível buscar produtos.');
    }

    const linhas = (data ?? []) as ProdutoSupabaseRow[];
    return ordenarProdutosPorNome(linhas.map((linha) => this.mapRowToEntity(linha)));
  }

  public async buscarPorId(id: number): Promise<Produto | null> {
    const supabase = this.obterCliente();
    const { data, error } = await supabase
      .from('produtos')
      .select(COLUNAS_PRODUTO)
      .eq('id', id)
      .maybeSingle();

    if (error) {
      await lancarErroSupabase(supabase, error, 'Não foi possível consultar o produto.');
    }

    return data ? this.mapRowToEntity(data as ProdutoSupabaseRow) : null;
  }

  public async atualizar(produto: Produto): Promise<void> {
    const supabase = this.obterCliente();
    const { error } = await supabase
      .from('produtos')
      .update({
        nome: produto.getNome(),
        preco: produto.getPreco(),
        quantidade_estoque: produto.getQuantidadeEstoque(),
        qtd_promocao: produto.getQtdPromocao(),
        preco_promocao: produto.getPrecoPromocao(),
        estoque_minimo: produto.getEstoqueMinimo(),
      })
      .eq('id', produto.getId());

    if (error) {
      await lancarErroSupabase(supabase, error, 'Não foi possível atualizar o produto.');
    }
  }

  public async remover(id: number): Promise<void> {
    const supabase = this.obterCliente();
    const { error } = await supabase.from('produtos').delete().eq('id', id);

    if (error) {
      await lancarErroSupabase(supabase, error, 'Não foi possível remover o produto.');
    }
  }
}
