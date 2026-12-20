import {
  agruparCreditosPorCliente,
  ResumoCreditoCliente,
} from '../entities/Credito';
import {
  ICreditoRepository,
  ResultadoConversaoItemCredito,
  ResultadoUsoCreditoDinheiro,
} from '../repositories/ICreditoRepository';
import { normalizarChaveCliente } from '../utils/clienteChave';
import { arredondarMoeda } from '../utils/moeda';
import { ResultadoAdicaoItem } from './AdicionarProdutoClienteUseCase';

export interface ResultadoResgateItemUseCase extends ResultadoAdicaoItem {
  quantidadeRestante: number;
}

export class GerenciarCreditosUseCase {
  constructor(private readonly creditoRepo: ICreditoRepository) {}

  public async listarCreditosPorCliente(): Promise<ResumoCreditoCliente[]> {
    const creditos = await this.creditoRepo.listarTodos();
    return agruparCreditosPorCliente(creditos);
  }

  public async adicionarCreditoDinheiro(
    clienteNome: string,
    valor: number,
    observacao?: string
  ): Promise<void> {
    const nomeLimpo = clienteNome.trim();
    if (!normalizarChaveCliente(nomeLimpo)) {
      throw new Error('Informe o nome do cliente para registrar o crédito.');
    }

    const valorArredondado = arredondarMoeda(valor);
    if (!Number.isFinite(valor) || valorArredondado <= 0) {
      throw new Error('Informe um valor válido maior que zero para o crédito.');
    }

    await this.creditoRepo.adicionarCreditoDinheiro(nomeLimpo, valorArredondado, observacao);
  }

  public async usarCreditoDinheiroNaComanda(
    pedidoId: number,
    creditoId: number,
    valor: number
  ): Promise<ResultadoUsoCreditoDinheiro> {
    const valorArredondado = arredondarMoeda(valor);
    if (!Number.isFinite(valor) || valorArredondado <= 0) {
      throw new Error('Informe um valor válido maior que zero para abater com o crédito.');
    }

    return await this.creditoRepo.usarCreditoDinheiroNaComanda(
      pedidoId,
      creditoId,
      valorArredondado
    );
  }

  public async adicionarCreditoItem(
    clienteNome: string,
    produtoId: number,
    quantidade: number,
    observacao?: string
  ): Promise<void> {
    const nomeLimpo = clienteNome.trim();
    if (!normalizarChaveCliente(nomeLimpo)) {
      throw new Error('Informe o nome do cliente para registrar o crédito.');
    }

    if (!Number.isInteger(quantidade) || quantidade <= 0) {
      throw new Error('A quantidade do crédito de item deve ser um número inteiro maior que zero.');
    }

    await this.creditoRepo.adicionarCreditoItem(nomeLimpo, produtoId, quantidade, observacao);
  }

  public async converterItemComandaEmCredito(
    pedidoId: number,
    itemId: number,
    quantidade: number
  ): Promise<ResultadoConversaoItemCredito> {
    if (!Number.isInteger(quantidade) || quantidade <= 0) {
      throw new Error('Informe uma quantidade inteira maior que zero para deixar como crédito.');
    }

    return await this.creditoRepo.converterItemComandaEmCredito(pedidoId, itemId, quantidade);
  }

  public async resgatarCreditoItem(
    creditoId: number,
    quantidade: number = 1,
    pedidoId?: number | null
  ): Promise<ResultadoResgateItemUseCase> {
    if (!Number.isInteger(quantidade) || quantidade <= 0) {
      throw new Error('A quantidade para resgate deve ser um número inteiro maior que zero.');
    }

    const res = await this.creditoRepo.resgatarCreditoItem(creditoId, quantidade, pedidoId);
    const acabouDeZerar = res.estoqueAnterior > 0 && res.estoqueAtual === 0;

    return {
      quantidadeRestante: res.quantidadeRestante,
      emitirAlertaEstoqueZerado: acabouDeZerar,
      mensagemAlerta: acabouDeZerar
        ? `Atenção: O estoque de "${res.produtoNome}" chegou a 0!`
        : undefined,
    };
  }

  public async estornarMovimentacao(movimentacaoId: number): Promise<void> {
    await this.creditoRepo.estornarMovimentacao(movimentacaoId);
  }
}
