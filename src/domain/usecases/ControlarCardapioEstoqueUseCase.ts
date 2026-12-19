import { IProdutoRepository } from '../repositories/IProdutoRepository';
import { Produto } from '../entities/Produto';

export class ControlarCardapioEstoqueUseCase {
  constructor(private produtoRepo: IProdutoRepository) {}

  public async listarCardapio(): Promise<Produto[]> {
    return await this.produtoRepo.listarTodos();
  }

  public async buscarProdutosPorNome(termo: string): Promise<Produto[]> {
    if (!termo || termo.trim().length === 0) {
      return await this.produtoRepo.listarTodos();
    }
    return await this.produtoRepo.buscarPorNome(termo.trim());
  }

  public async cadastrarProduto(
    nome: string,
    preco: number,
    quantidadeEstoque: number,
    qtdPromocao: number = 0,
    precoPromocao: number = 0,
    estoqueMinimo: number = 0
  ): Promise<Produto> {
    const validado = Produto.validarDados({
      nome,
      preco,
      quantidadeEstoque,
      qtdPromocao,
      precoPromocao,
      estoqueMinimo,
    });

    return await this.produtoRepo.salvar(
      validado.nome,
      validado.preco,
      validado.quantidadeEstoque,
      validado.qtdPromocao,
      validado.precoPromocao,
      validado.estoqueMinimo
    );
  }

  public async atualizarProduto(
    id: number,
    nome: string,
    preco: number,
    novaQuantidadeEstoque: number,
    qtdPromocao: number = 0,
    precoPromocao: number = 0,
    estoqueMinimo: number = 0
  ): Promise<void> {
    const validado = Produto.validarDados({
      nome,
      preco,
      quantidadeEstoque: novaQuantidadeEstoque,
      qtdPromocao,
      precoPromocao,
      estoqueMinimo,
    });

    const produto = new Produto(
      id,
      validado.nome,
      validado.preco,
      validado.quantidadeEstoque,
      validado.qtdPromocao,
      validado.precoPromocao,
      validado.estoqueMinimo
    );
    await this.produtoRepo.atualizar(produto);
  }

  public async removerProduto(id: number): Promise<void> {
    await this.produtoRepo.remover(id);
  }
}
