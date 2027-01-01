import { IClienteRepository } from '../repositories/IClienteRepository';
import { PagamentoParcial } from '../entities/PagamentoParcial';
import {
  OpcoesFechamentoComExcedente,
  ResultadoFechamentoConta,
} from '../utils/fechamentoConta';
import { arredondarMoeda } from '../utils/moeda';

export class FinalizarContaUseCase {
  constructor(private clienteRepo: IClienteRepository) {}

  // Marca explicitamente a conta como "Pagar depois" (pendurada/fiado)
  public async marcarPagarDepois(pedidoId: number): Promise<void> {
    await this.clienteRepo.atualizarStatusPagarDepois(pedidoId, true);
  }

  // Remove a marcação de "Pagar depois" (ex.: toque acidental)
  public async desmarcarPagarDepois(pedidoId: number): Promise<void> {
    await this.clienteRepo.atualizarStatusPagarDepois(pedidoId, false);
  }

  // Registra um abatimento parcial na conta única do cliente
  public async registrarPagamentoParcial(
    pedidoId: number,
    valor: number
  ): Promise<PagamentoParcial> {
    const valorArredondado = arredondarMoeda(valor);
    if (!Number.isFinite(valor) || valorArredondado <= 0) {
      throw new Error('Informe um valor válido maior que zero para o pagamento parcial.');
    }

    return await this.clienteRepo.registrarPagamentoParcial(pedidoId, valorArredondado);
  }

  // Estorna um pagamento parcial lançado incorretamente
  public async estornarPagamentoParcial(pagamentoId: number): Promise<void> {
    await this.clienteRepo.estornarPagamentoParcial(pagamentoId);
  }

  // Marca como pago e oculta o card da tela principal (UC04 - Passo 2)
  public async concluirPagamento(pedidoId: number): Promise<void> {
    await this.clienteRepo.atualizarStatusPagamento(pedidoId, true);
  }

  // Restaura o card na tela principal se o dono clicar em "Desfazer" (UC04 - Fluxo 3a)
  public async desfazerPagamento(pedidoId: number): Promise<void> {
    await this.clienteRepo.atualizarStatusPagamento(pedidoId, false);
  }

  // Fecha a comanda atomicamente e, se houver excedente, grava crédito em dinheiro/item ou registra troco
  public async fecharContaComExcedente(
    pedidoId: number,
    opcoes: OpcoesFechamentoComExcedente
  ): Promise<ResultadoFechamentoConta> {
    const valorRecebido = arredondarMoeda(opcoes.valorRecebido);
    if (!Number.isFinite(valorRecebido) || valorRecebido < 0) {
      throw new Error('Informe um valor recebido válido.');
    }

    if (opcoes.modoExcedente === 'CREDITO_ITEM') {
      if (!opcoes.produtoId) {
        throw new Error('Selecione o produto para converter o excedente em crédito de item.');
      }
      if (
        !opcoes.quantidadeItem ||
        !Number.isInteger(opcoes.quantidadeItem) ||
        opcoes.quantidadeItem <= 0
      ) {
        throw new Error('Informe uma quantidade válida maior que zero para o crédito de item.');
      }
    }

    return await this.clienteRepo.fecharContaComExcedente(pedidoId, {
      ...opcoes,
      valorRecebido,
    });
  }

  // Desfaz fechamento dentro da janela de 5s reabrindo a comanda e estornando créditos criados naquele fechamento
  public async desfazerFechamento(
    pedidoId: number,
    movimentacaoIds?: number[]
  ): Promise<void> {
    await this.clienteRepo.desfazerFechamentoConta(pedidoId, movimentacaoIds);
  }

  // Chamado automaticamente após os segundos do botão "Desfazer" expirarem
  public async arquivarDefinitivamente(pedidoId: number): Promise<void> {
    await this.clienteRepo.removerPedidoDefinitivamente(pedidoId);
  }
}
