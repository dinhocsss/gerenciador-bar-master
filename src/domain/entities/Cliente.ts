import { PagamentoParcial } from './PagamentoParcial';
import { Pedido } from './Pedido';

export class Cliente {
  private id: number;
  private nome: string;
  private pedido: Pedido;

  constructor(id: number, nome: string, pedido: Pedido) {
    if (!nome || nome.trim().length === 0) {
      throw new Error('O nome do cliente não pode ser vazio.');
    }
    this.id = id;
    this.nome = nome.trim();
    this.pedido = pedido;
  }

  public getId(): number {
    return this.id;
  }

  public getNome(): string {
    return this.nome;
  }

  public getPedido(): Pedido {
    return this.pedido;
  }

  public getTotalConsumo(): number {
    return this.pedido.calcularSaldoRestante();
  }

  public getSaldoRestante(): number {
    return this.pedido.calcularSaldoRestante();
  }

  public getTotalBruto(): number {
    return this.pedido.calcularTotalBruto();
  }

  public getTotalPagoParcial(): number {
    return this.pedido.calcularTotalPagoParcial();
  }

  public getPagamentosParciais(): PagamentoParcial[] {
    return this.pedido.getPagamentosParciais();
  }

  public isPendurado(): boolean {
    return this.pedido.isPendurado();
  }

  public getDataPendurado(): Date | null {
    return this.pedido.getDataPendurado();
  }

  public getDiasEmAtraso(dataReferencia?: Date): number {
    return this.pedido.getDiasEmAtraso(dataReferencia);
  }

  public getTotalItens(): number {
    return this.pedido.calcularTotalItens();
  }

  public getDerrotasPurrinha(): number {
    return this.pedido.getDerrotasPurrinha();
  }

  public getDerrotasPurrinhaPendentes(): number {
    return this.pedido.getDerrotasPurrinhaPendentes();
  }

  public getTotalPurrinha(): number {
    return this.pedido.getTotalPurrinha();
  }

  public getTotalPurrinhaPendente(): number {
    return this.pedido.calcularTotalPurrinhaPendente();
  }
}
