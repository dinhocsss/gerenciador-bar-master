import { ItemPedido } from './ItemPedido';
import { PagamentoParcial } from './PagamentoParcial';
import { Produto } from './Produto';
import { RodadaPurrinha } from './RodadaPurrinha';
import { calcularDiasEmAtraso } from '../utils/datas';
import { arredondarMoeda } from '../utils/moeda';

export class Pedido {
  private id: number;
  private data: Date;
  private statusPagamento: boolean;
  private itens: ItemPedido[];
  private rodadasPurrinha: RodadaPurrinha[];
  private pagamentosParciais: PagamentoParcial[];
  private pendurado: boolean;
  private dataPendurado: Date | null;

  constructor(
    id: number,
    data: Date = new Date(),
    statusPagamento: boolean = false,
    itens: ItemPedido[] = [],
    rodadasPurrinha: RodadaPurrinha[] = [],
    pagamentosParciais: PagamentoParcial[] = [],
    pendurado: boolean = false,
    dataPendurado: Date | null = null
  ) {
    this.id = id;
    this.data = data;
    this.statusPagamento = statusPagamento;
    this.itens = itens;
    this.rodadasPurrinha = rodadasPurrinha;
    this.pagamentosParciais = pagamentosParciais;
    this.pendurado = pendurado;
    this.dataPendurado = pendurado ? dataPendurado ?? data : null;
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

  public isPendurado(): boolean {
    return this.pendurado && this.calcularSaldoRestante() > 0;
  }

  public getDataPendurado(): Date | null {
    return this.isPendurado() ? this.dataPendurado : null;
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

  public getPagamentosParciais(): PagamentoParcial[] {
    return this.pagamentosParciais;
  }

  public getDerrotasPurrinha(): number {
    return this.rodadasPurrinha.length;
  }

  public getDerrotasPurrinhaPendentes(): number {
    return this.rodadasPurrinha.filter((r) => !r.isPago()).length;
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

  public getTotalPurrinha(): number {
    const soma = this.rodadasPurrinha.reduce(
      (acc, rodada) => acc + rodada.calcularValorAtual(),
      0
    );
    return arredondarMoeda(soma);
  }

  /**
   * Valor bruto da conta única (consumo de itens + rodadas de Purrinha vinculadas em aberto).
   */
  public calcularTotalBruto(): number {
    return arredondarMoeda(this.calcularTotalItens() + this.calcularTotalPurrinhaPendente());
  }

  public calcularTotalPagoParcial(): number {
    const soma = this.pagamentosParciais.reduce((acc, pag) => acc + pag.getValor(), 0);
    return arredondarMoeda(soma);
  }

  /**
   * Saldo restante a pagar após descontar os pagamentos parciais registrados.
   * Nunca retorna valor negativo.
   */
  public calcularSaldoRestante(): number {
    return arredondarMoeda(Math.max(0, this.calcularTotalBruto() - this.calcularTotalPagoParcial()));
  }

  public calcularTotal(): number {
    return this.calcularSaldoRestante();
  }

  /**
   * Conta dias de calendário locais em atraso:
   * - Se saldo restante == 0: 0 dias.
   * - Se marcada como "Pagar depois": conta a partir de dataPendurado.
   * - Caso contrário: conta a partir da data de abertura da comanda.
   */
  public getDiasEmAtraso(dataReferencia: Date = new Date()): number {
    if (this.calcularSaldoRestante() <= 0) {
      return 0;
    }

    const dataBase = this.pendurado && this.dataPendurado ? this.dataPendurado : this.data;
    return calcularDiasEmAtraso(dataBase, dataReferencia);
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

  public marcarComoPago(): void {
    this.statusPagamento = true;
  }

  public desmarcarPagamento(): void {
    this.statusPagamento = false;
  }
}
