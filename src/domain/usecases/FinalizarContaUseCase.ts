import { ClienteRepository } from '../../data/repositories/ClienteRepository';
import { PagamentoParcial } from '../entities/PagamentoParcial';
import { arredondarMoeda } from '../utils/moeda';

export class FinalizarContaUseCase {
  constructor(private clienteRepo: ClienteRepository) {}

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

  // Chamado automaticamente após os segundos do botão "Desfazer" expirarem
  public async arquivarDefinitivamente(pedidoId: number): Promise<void> {
    await this.clienteRepo.removerPedidoDefinitivamente(pedidoId);
  }
}
