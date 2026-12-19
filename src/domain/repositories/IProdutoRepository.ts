import { Produto } from '../entities/Produto';

export interface IProdutoRepository {
  salvar(
    nome: string,
    preco: number,
    quantidadeEstoque: number,
    qtdPromocao?: number,
    precoPromocao?: number,
    estoqueMinimo?: number
  ): Promise<Produto>;
  listarTodos(): Promise<Produto[]>;
  buscarPorNome(termo: string): Promise<Produto[]>;
  buscarPorId(id: number): Promise<Produto | null>;
  atualizar(produto: Produto): Promise<void>;
  remover(id: number): Promise<void>;
}
