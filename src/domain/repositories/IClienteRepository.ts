import { Cliente } from '../entities/Cliente';
import { PagamentoParcial } from '../entities/PagamentoParcial';
import { RodadaPurrinha } from '../entities/RodadaPurrinha';
import {
  OpcoesFechamentoComExcedente,
  ResultadoFechamentoConta,
} from '../utils/fechamentoConta';

export interface ResultadoMovimentacaoEstoque {
  produtoNome: string;
  estoqueAnterior: number;
  estoqueAtual: number;
}

export interface IClienteRepository {
  criarClienteComPedido(nomeCliente: string): Promise<Cliente>;
  listarClientesAtivos(): Promise<Cliente[]>;
  buscarPorId(clienteId: number): Promise<Cliente | null>;
  adicionarItemEAbaixarEstoque(
    pedidoId: number,
    produtoId: number,
    quantidade: number
  ): Promise<ResultadoMovimentacaoEstoque>;
  ajustarQuantidadeItem(
    pedidoId: number,
    itemId: number,
    delta: number
  ): Promise<ResultadoMovimentacaoEstoque | null>;
  atualizarStatusPagarDepois(pedidoId: number, pendurado: boolean): Promise<void>;
  registrarPagamentoParcial(pedidoId: number, valor: number): Promise<PagamentoParcial>;
  estornarPagamentoParcial(pagamentoId: number): Promise<void>;
  registrarRodadaPurrinha(
    pedidoId: number,
    produtoId: number
  ): Promise<ResultadoMovimentacaoEstoque>;
  estornarRodadaPurrinha(rodadaId: number): Promise<void>;
  listarTodasRodadasPurrinha(): Promise<RodadaPurrinha[]>;
  removerJogadorDoPlacar(chaveClienteNormalizada: string): Promise<void>;
  limparPlacarContasFechadas(): Promise<number>;
  atualizarStatusPagamento(pedidoId: number, pago: boolean): Promise<void>;
  fecharContaComExcedente(
    pedidoId: number,
    opcoes: OpcoesFechamentoComExcedente
  ): Promise<ResultadoFechamentoConta>;
  desfazerFechamentoConta(pedidoId: number, movimentacaoIds?: number[]): Promise<void>;
  removerPedidoDefinitivamente(pedidoId: number): Promise<void>;
  limparPedidosPendentesArquivamento?(): Promise<number>;
}
