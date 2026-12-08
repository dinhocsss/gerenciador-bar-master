import { Cliente } from '../entities/Cliente';
import { ResumoPlacarPurrinha, RodadaPurrinha } from '../entities/RodadaPurrinha';
import { arredondarMoeda } from './moeda';

export function normalizarChaveCliente(nome: string): string {
  return nome.trim().toLocaleLowerCase();
}

/**
 * Consolida todas as rodadas de Purrinha (de contas abertas e de contas já fechadas)
 * em um placar ordenado por número total de derrotas.
 */
export function montarPlacarPurrinha(
  rodadas: RodadaPurrinha[],
  clientesAtivos: Cliente[]
): ResumoPlacarPurrinha[] {
  const clientesPorPedidoId = new Map<number, Cliente>();
  const clientesPorChave = new Map<string, Cliente>();

  for (const cliente of clientesAtivos) {
    clientesPorPedidoId.set(cliente.getPedido().getId(), cliente);
    clientesPorChave.set(normalizarChaveCliente(cliente.getNome()), cliente);
  }

  const grupos = new Map<
    string,
    {
      clienteNome: string;
      clienteAtivo: Cliente | null;
      rodadas: RodadaPurrinha[];
    }
  >();

  for (const rodada of rodadas) {
    const pedidoId = rodada.getPedidoId();
    const clientePorPedido = pedidoId !== null ? clientesPorPedidoId.get(pedidoId) ?? null : null;
    const nomeBase = clientePorPedido ? clientePorPedido.getNome() : rodada.getClienteNome();
    const chave = normalizarChaveCliente(nomeBase);
    const clienteAtivo = clientePorPedido ?? clientesPorChave.get(chave) ?? null;

    const existente = grupos.get(chave);
    if (existente) {
      existente.rodadas.push(rodada);
      if (!existente.clienteAtivo && clienteAtivo) {
        existente.clienteAtivo = clienteAtivo;
        existente.clienteNome = clienteAtivo.getNome();
      }
    } else {
      grupos.set(chave, {
        clienteNome: clienteAtivo ? clienteAtivo.getNome() : nomeBase,
        clienteAtivo,
        rodadas: [rodada],
      });
    }
  }

  const resumos: ResumoPlacarPurrinha[] = [];

  for (const [chaveCliente, grupo] of grupos.entries()) {
    const valorTotal = grupo.rodadas.reduce(
      (acc, rodada) => acc + rodada.calcularValorAtual(),
      0
    );
    const contaAtiva = grupo.clienteAtivo !== null;

    resumos.push({
      chaveCliente,
      clienteNome: grupo.clienteNome,
      clienteIdAtivo: grupo.clienteAtivo ? grupo.clienteAtivo.getId() : null,
      pedidoIdAtivo: grupo.clienteAtivo ? grupo.clienteAtivo.getPedido().getId() : null,
      contaAtiva,
      podeRemoverDoPlacar: !contaAtiva,
      totalDerrotas: grupo.rodadas.length,
      valorTotalPurrinha: arredondarMoeda(valorTotal),
      totalContaBar: grupo.clienteAtivo ? grupo.clienteAtivo.getSaldoRestante() : null,
      rodadas: grupo.rodadas,
    });
  }

  return resumos.sort((a, b) => {
    if (b.totalDerrotas !== a.totalDerrotas) {
      return b.totalDerrotas - a.totalDerrotas;
    }
    if (b.valorTotalPurrinha !== a.valorTotalPurrinha) {
      return b.valorTotalPurrinha - a.valorTotalPurrinha;
    }
    return a.clienteNome.localeCompare(b.clienteNome, 'pt-BR');
  });
}
