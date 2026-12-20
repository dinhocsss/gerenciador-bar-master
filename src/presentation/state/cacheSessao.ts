import { Cliente } from '../../domain/entities/Cliente';
import { ResumoCreditoCliente } from '../../domain/entities/Credito';
import { Produto } from '../../domain/entities/Produto';
import { ResumoPlacarPurrinha } from '../../domain/entities/RodadaPurrinha';

interface EstadoCacheSessao {
  clientesAtivos: Cliente[] | null;
  produtos: Produto[] | null;
  placarPurrinha: ResumoPlacarPurrinha[] | null;
  creditos: ResumoCreditoCliente[] | null;
}

const cache: EstadoCacheSessao = {
  clientesAtivos: null,
  produtos: null,
  placarPurrinha: null,
  creditos: null,
};

export function obterClientesEmCache(): Cliente[] | null {
  return cache.clientesAtivos;
}

export function salvarClientesEmCache(clientes: Cliente[]): void {
  cache.clientesAtivos = clientes;
}

export function obterProdutosEmCache(): Produto[] | null {
  return cache.produtos;
}

export function salvarProdutosEmCache(produtos: Produto[]): void {
  cache.produtos = produtos;
}

export function obterPlacarEmCache(): ResumoPlacarPurrinha[] | null {
  return cache.placarPurrinha;
}

export function salvarPlacarEmCache(placar: ResumoPlacarPurrinha[]): void {
  cache.placarPurrinha = placar;
}

export function obterCreditosEmCache(): ResumoCreditoCliente[] | null {
  return cache.creditos;
}

export function salvarCreditosEmCache(creditos: ResumoCreditoCliente[]): void {
  cache.creditos = creditos;
}

export function limparCacheSessao(): void {
  cache.clientesAtivos = null;
  cache.produtos = null;
  cache.placarPurrinha = null;
  cache.creditos = null;
}
