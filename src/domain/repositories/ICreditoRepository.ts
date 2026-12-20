import { Credito } from '../entities/Credito';
import { ResultadoMovimentacaoEstoque } from './IClienteRepository';

export interface ResultadoUsoCreditoDinheiro {
  pagamentoParcialId: number;
  valorUsado: number;
  saldoCreditoRestante: number;
}

export interface ResultadoConversaoItemCredito {
  creditoId: number;
  produtoNome: string;
  quantidadeDisponivel: number;
  estoqueDevolvido: number;
}

export interface ResultadoResgateCreditoItem extends ResultadoMovimentacaoEstoque {
  quantidadeRestante: number;
}

export interface ICreditoRepository {
  listarTodos(): Promise<Credito[]>;
  adicionarCreditoDinheiro(
    clienteNome: string,
    valor: number,
    observacao?: string
  ): Promise<void>;
  usarCreditoDinheiroNaComanda(
    pedidoId: number,
    creditoId: number,
    valor: number
  ): Promise<ResultadoUsoCreditoDinheiro>;
  adicionarCreditoItem(
    clienteNome: string,
    produtoId: number,
    quantidade: number,
    observacao?: string
  ): Promise<void>;
  converterItemComandaEmCredito(
    pedidoId: number,
    itemId: number,
    quantidade: number
  ): Promise<ResultadoConversaoItemCredito>;
  resgatarCreditoItem(
    creditoId: number,
    quantidade: number,
    pedidoId?: number | null
  ): Promise<ResultadoResgateCreditoItem>;
  estornarMovimentacao(movimentacaoId: number): Promise<void>;
}
