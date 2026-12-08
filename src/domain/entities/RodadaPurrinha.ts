import { Produto } from './Produto';
import { arredondarMoeda } from '../utils/moeda';

export class RodadaPurrinha {
  private id: number;
  private pedidoId: number | null;
  private clienteNome: string;
  private produtoId: number | null;
  private produtoNome: string;
  private quantidade: number;
  private valorRegistrado: number;
  private pago: boolean;
  private data: Date;
  private produtoAtual: Produto | null;
  private estoqueBaixado: number | null;

  constructor(
    id: number,
    pedidoId: number | null,
    clienteNome: string,
    produtoId: number | null,
    produtoNome: string,
    quantidade: number,
    valorRegistrado: number,
    pago: boolean = false,
    data: Date = new Date(),
    produtoAtual: Produto | null = null,
    estoqueBaixado: number | null = null
  ) {
    if (!clienteNome || clienteNome.trim().length === 0) {
      throw new Error('O nome do cliente na rodada de Purrinha não pode ser vazio.');
    }
    if (!Number.isInteger(quantidade) || quantidade <= 0) {
      throw new Error('A quantidade de unidades do combo deve ser maior que zero.');
    }
    this.id = id;
    this.pedidoId = pedidoId;
    this.clienteNome = clienteNome.trim();
    this.produtoId = produtoId;
    this.produtoNome = produtoNome.trim();
    this.quantidade = quantidade;
    this.valorRegistrado = arredondarMoeda(valorRegistrado);
    this.pago = pago;
    this.data = data;
    this.produtoAtual = produtoAtual;
    this.estoqueBaixado = estoqueBaixado;
  }

  public getId(): number {
    return this.id;
  }

  public getPedidoId(): number | null {
    return this.pedidoId;
  }

  public getClienteNome(): string {
    return this.clienteNome;
  }

  public getProdutoId(): number | null {
    return this.produtoId;
  }

  public getProdutoNome(): string {
    return this.produtoAtual ? this.produtoAtual.getNome() : this.produtoNome;
  }

  public getQuantidade(): number {
    return this.quantidade;
  }

  public getValorRegistrado(): number {
    return this.valorRegistrado;
  }

  public isPago(): boolean {
    return this.pago;
  }

  public getData(): Date {
    return this.data;
  }

  public getProdutoAtual(): Produto | null {
    return this.produtoAtual;
  }

  public getEstoqueBaixado(): number | null {
    return this.estoqueBaixado;
  }

  /**
   * Enquanto a rodada está em aberto na comanda, reflete a promoção/preço atual do cardápio.
   * Após o fechamento definitivo da conta, preserva o valor registrado no momento da quitação.
   */
  public calcularValorAtual(): number {
    if (this.pago) {
      return arredondarMoeda(this.valorRegistrado);
    }

    if (this.produtoAtual) {
      if (this.produtoAtual.temPromocaoAtiva()) {
        return arredondarMoeda(this.produtoAtual.getPrecoPromocao());
      }
      return arredondarMoeda(this.quantidade * this.produtoAtual.getPreco());
    }

    return arredondarMoeda(this.valorRegistrado);
  }
}

export interface ResumoPlacarPurrinha {
  chaveCliente: string;
  clienteNome: string;
  clienteIdAtivo: number | null;
  pedidoIdAtivo: number | null;
  contaAtiva: boolean;
  podeRemoverDoPlacar: boolean;
  totalDerrotas: number;
  valorTotalPurrinha: number;
  totalContaBar: number | null;
  rodadas: RodadaPurrinha[];
}
