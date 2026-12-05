import { ClienteRepository } from '../../data/repositories/ClienteRepository';
import { ProdutoRepository } from '../../data/repositories/ProdutoRepository';
import { Produto } from '../entities/Produto';

export interface ResultadoAdicaoItem {
  emitirAlertaEstoqueZerado: boolean;
  mensagemAlerta?: string;
}

export class AdicionarProdutoClienteUseCase {
  constructor(
    private clienteRepo: ClienteRepository,
    private produtoRepo: ProdutoRepository
  ) {}

  private montarResultadoEstoque(
    produtoNome: string,
    estoqueAnterior: number,
    estoqueAtual: number
  ): ResultadoAdicaoItem {
    const acabouDeZerar = estoqueAnterior > 0 && estoqueAtual === 0;
    return {
      emitirAlertaEstoqueZerado: acabouDeZerar,
      mensagemAlerta: acabouDeZerar
        ? `Atenção: O estoque de "${produtoNome}" chegou a 0!`
        : undefined,
    };
  }

  public async executar(
    pedidoId: number,
    produtoId: number,
    quantidade: number
  ): Promise<ResultadoAdicaoItem> {
    if (!Number.isInteger(quantidade) || quantidade <= 0) {
      throw new Error('A quantidade deve ser um número inteiro maior que zero.');
    }

    const movimentacao = await this.clienteRepo.adicionarItemEAbaixarEstoque(
      pedidoId,
      produtoId,
      quantidade
    );

    return this.montarResultadoEstoque(
      movimentacao.produtoNome,
      movimentacao.estoqueAnterior,
      movimentacao.estoqueAtual
    );
  }

  public async ajustarQuantidadeItem(
    pedidoId: number,
    itemId: number,
    delta: number
  ): Promise<ResultadoAdicaoItem> {
    if (!Number.isInteger(delta) || delta === 0) {
      return { emitirAlertaEstoqueZerado: false };
    }

    const movimentacao = await this.clienteRepo.ajustarQuantidadeItem(
      pedidoId,
      itemId,
      delta
    );

    if (!movimentacao) {
      return { emitirAlertaEstoqueZerado: false };
    }

    return this.montarResultadoEstoque(
      movimentacao.produtoNome,
      movimentacao.estoqueAnterior,
      movimentacao.estoqueAtual
    );
  }

  public async listarOpcoesPurrinha(): Promise<Produto[]> {
    const todosProdutos = await this.produtoRepo.listarTodos();
    return todosProdutos.filter((p) => p.temPromocaoAtiva());
  }

  public async registrarDerrotaPurrinha(
    pedidoId: number,
    produtoEscolhido: Produto
  ): Promise<ResultadoAdicaoItem> {
    const movimentacao = await this.clienteRepo.registrarRodadaPurrinha(
      pedidoId,
      produtoEscolhido.getId()
    );

    return this.montarResultadoEstoque(
      movimentacao.produtoNome,
      movimentacao.estoqueAnterior,
      movimentacao.estoqueAtual
    );
  }

  public async estornarRodadaPurrinha(rodadaId: number): Promise<void> {
    await this.clienteRepo.estornarRodadaPurrinha(rodadaId);
  }
}
