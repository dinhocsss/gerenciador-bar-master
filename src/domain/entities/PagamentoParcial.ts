import { arredondarMoeda } from '../utils/moeda';

export class PagamentoParcial {
  private id: number;
  private pedidoId: number;
  private valor: number;
  private data: Date;

  constructor(id: number, pedidoId: number, valor: number, data: Date = new Date()) {
    const valorArredondado = arredondarMoeda(valor);
    if (!Number.isFinite(valor) || valorArredondado <= 0) {
      throw new Error('O valor do pagamento parcial deve ser maior que zero.');
    }

    this.id = id;
    this.pedidoId = pedidoId;
    this.valor = valorArredondado;
    this.data = data;
  }

  public getId(): number {
    return this.id;
  }

  public getPedidoId(): number {
    return this.pedidoId;
  }

  public getValor(): number {
    return this.valor;
  }

  public getData(): Date {
    return this.data;
  }
}
