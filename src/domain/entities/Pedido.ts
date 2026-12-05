import { ItemPedido } from './ItemPedido';
import { Produto } from './Produto';
import { RodadaPurrinha } from './RodadaPurrinha';
import { arredondarMoeda } from '../utils/moeda';

export class Pedido {
  private id: number;
  private data: Date;
  private statusPagamento: boolean;
  private itens: ItemPedido[];
  private rodadasPurrinha: RodadaPurrinha[];

  constructor(
    id: number,
    data: Date = new Date(),
    statusPagamento: boolean = false,
    itens: ItemPedido[] = [],
    rodadasPurrinha: RodadaPurrinha[] = []
  ) {
    this.id = id;
    this.data = data;
    this.statusPagamento = statusPagamento;
    this.itens = itens;
    this.rodadasPurrinha = rodadasPurrinha;
  }

  public getId(): number {
    return this.id;
  }

  public getData(): Date {
    return this.data;
  }

  public isPago(): boolean {
    return this.statusPagamento;
  }

  public getItens(): ItemPedido[] {
    return this.itens;
  }

  public getRodadasPurrinha(): RodadaPurrinha[] {
    return this.rodadasPurrinha;
  }

  public getRodadasPurrinhaPendentes(): RodadaPurrinha[] {
    return this.rodadasPurrinha.filter((r) => !r.isPago());
  }

  public getDerrotasPurrinha(): number {
    return this.rodadasPurrinha.length;
  }

  public getDerrotasPurrinhaPendentes(): number {
    return this.rodadasPurrinha.filter((r) => !r.isPago()).length;
  }

  public getDerrotasPurrinhaPagas(): number {
    return this.rodadasPurrinha.filter((r) => r.isPago()).length;
  }

  public calcularTotalItens(): number {
    const soma = this.itens.reduce((acc, item) => acc + item.calculaSubtotal(), 0);
    return arredondarMoeda(soma);
  }

  public calcularTotalPurrinhaPendente(): number {
    const soma = this.rodadasPurrinha
      .filter((r) => !r.isPago())
      .reduce((acc, rodada) => acc + rodada.calcularValorAtual(), 0);
    return arredondarMoeda(soma);
  }

  public calcularTotalPurrinhaPago(): number {
    const soma = this.rodadasPurrinha
      .filter((r) => r.isPago())
      .reduce((acc, rodada) => acc + rodada.calcularValorAtual(), 0);
    return arredondarMoeda(soma);
  }

  public getTotalPurrinha(): number {
    const soma = this.rodadasPurrinha.reduce(
      (acc, rodada) => acc + rodada.calcularValorAtual(),
      0
    );
    return arredondarMoeda(soma);
  }

  public getTotalUnidadesItens(): number {
    return this.itens.reduce((acc, item) => acc + item.getQuantidade(), 0);
  }

  public adicionarProduto(produto: Produto, quantidade: number, novoItemId: number = 0): void {
    const itemExistente = this.itens.find(
      (item) => item.getProduto().getId() === produto.getId()
    );

    if (itemExistente) {
      itemExistente.adicionarQuantidade(quantidade);
    } else {
      const novoItem = new ItemPedido(novoItemId, quantidade, produto);
      this.itens.push(novoItem);
    }
  }

  /**
   * Valor total atualmente em aberto na comanda:
   * consumo pessoal + rodadas de Purrinha ainda não pagas.
   */
  public calcularTotal(): number {
    return arredondarMoeda(this.calcularTotalItens() + this.calcularTotalPurrinhaPendente());
  }

  public marcarComoPago(): void {
    this.statusPagamento = true;
  }

  public desmarcarPagamento(): void {
    this.statusPagamento = false;
  }
}
