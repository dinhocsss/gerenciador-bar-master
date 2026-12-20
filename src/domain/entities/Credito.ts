import { normalizarChaveCliente } from '../utils/clienteChave';
import { arredondarMoeda } from '../utils/moeda';

export type TipoCredito = 'DINHEIRO' | 'ITEM';

export type TipoMovimentacaoCredito =
  | 'ADICAO_DINHEIRO'
  | 'USO_DINHEIRO'
  | 'ADICAO_ITEM'
  | 'CONVERSAO_ITEM_COMANDA'
  | 'RESGATE_ITEM';

export class MovimentacaoCredito {
  constructor(
    private readonly id: number,
    private readonly creditoId: number,
    private readonly tipoMovimentacao: TipoMovimentacaoCredito,
    private readonly valor: number,
    private readonly quantidade: number,
    private readonly estoqueMovimentado: number,
    private readonly pedidoId: number | null,
    private readonly itemPedidoId: number | null,
    private readonly pagamentoParcialId: number | null,
    private readonly observacao: string | null,
    private readonly estornada: boolean,
    private readonly data: Date,
    private readonly produtoNomeSnapshot: string | null = null
  ) {}

  public getId(): number {
    return this.id;
  }

  public getCreditoId(): number {
    return this.creditoId;
  }

  public getTipoMovimentacao(): TipoMovimentacaoCredito {
    return this.tipoMovimentacao;
  }

  public getValor(): number {
    return arredondarMoeda(this.valor);
  }

  public getQuantidade(): number {
    return this.quantidade;
  }

  public getEstoqueMovimentado(): number {
    return this.estoqueMovimentado;
  }

  public getPedidoId(): number | null {
    return this.pedidoId;
  }

  public getItemPedidoId(): number | null {
    return this.itemPedidoId;
  }

  public getPagamentoParcialId(): number | null {
    return this.pagamentoParcialId;
  }

  public getObservacao(): string | null {
    return this.observacao;
  }

  public isEstornada(): boolean {
    return this.estornada;
  }

  public getData(): Date {
    return this.data;
  }

  public getProdutoNomeSnapshot(): string | null {
    return this.produtoNomeSnapshot;
  }
}

export class Credito {
  private readonly saldoValor: number;
  private readonly quantidadeDisponivel: number;

  constructor(
    private readonly id: number,
    private readonly chaveCliente: string,
    private readonly clienteNome: string,
    private readonly tipo: TipoCredito,
    saldoValor: number,
    private readonly produtoId: number | null,
    private readonly produtoNome: string | null,
    quantidadeDisponivel: number,
    private readonly atualizadoEm: Date,
    private readonly movimentacoes: MovimentacaoCredito[] = []
  ) {
    this.saldoValor = Math.max(0, arredondarMoeda(saldoValor));
    this.quantidadeDisponivel = Math.max(0, Math.trunc(quantidadeDisponivel));
  }

  public getId(): number {
    return this.id;
  }

  public getChaveCliente(): string {
    return this.chaveCliente;
  }

  public getClienteNome(): string {
    return this.clienteNome;
  }

  public getTipo(): TipoCredito {
    return this.tipo;
  }

  public isDinheiro(): boolean {
    return this.tipo === 'DINHEIRO';
  }

  public isItem(): boolean {
    return this.tipo === 'ITEM';
  }

  public getSaldoValor(): number {
    return this.saldoValor;
  }

  public getProdutoId(): number | null {
    return this.produtoId;
  }

  public getProdutoNome(): string {
    return this.produtoNome ?? 'Item';
  }

  public getQuantidadeDisponivel(): number {
    return this.quantidadeDisponivel;
  }

  public getAtualizadoEm(): Date {
    return this.atualizadoEm;
  }

  public getMovimentacoes(): MovimentacaoCredito[] {
    return this.movimentacoes;
  }

  public temSaldoAtivo(): boolean {
    return this.isDinheiro() ? this.saldoValor > 0 : this.quantidadeDisponivel > 0;
  }
}

export interface ResumoCreditoCliente {
  chaveCliente: string;
  clienteNome: string;
  creditoDinheiro: Credito | null;
  saldoDinheiro: number;
  creditosItens: Credito[];
  totalUnidadesItens: number;
  movimentacoes: MovimentacaoCredito[];
  temSaldoAtivo: boolean;
}

export function agruparCreditosPorCliente(creditos: Credito[]): ResumoCreditoCliente[] {
  const grupos = new Map<
    string,
    {
      chaveCliente: string;
      clienteNome: string;
      maisRecente: number;
      creditoDinheiro: Credito | null;
      creditosItens: Credito[];
      movimentacoes: MovimentacaoCredito[];
    }
  >();

  for (const credito of creditos) {
    const chave = normalizarChaveCliente(credito.getChaveCliente() || credito.getClienteNome());
    const ts = credito.getAtualizadoEm().getTime();

    const existente = grupos.get(chave);
    if (!existente) {
      grupos.set(chave, {
        chaveCliente: chave,
        clienteNome: credito.getClienteNome(),
        maisRecente: ts,
        creditoDinheiro: credito.isDinheiro() ? credito : null,
        creditosItens: credito.isItem() ? [credito] : [],
        movimentacoes: [...credito.getMovimentacoes()],
      });
    } else {
      if (ts >= existente.maisRecente) {
        existente.maisRecente = ts;
        existente.clienteNome = credito.getClienteNome();
      }
      if (credito.isDinheiro()) {
        existente.creditoDinheiro = credito;
      } else {
        existente.creditosItens.push(credito);
      }
      existente.movimentacoes.push(...credito.getMovimentacoes());
    }
  }

  const resumos: ResumoCreditoCliente[] = [];
  for (const g of grupos.values()) {
    const itensOrdenados = [...g.creditosItens].sort((a, b) =>
      a.getProdutoNome().localeCompare(b.getProdutoNome(), 'pt-BR', { sensitivity: 'base' })
    );
    const movsOrdenadas = [...g.movimentacoes].sort(
      (a, b) => b.getData().getTime() - a.getData().getTime() || b.getId() - a.getId()
    );
    const saldoDinheiro = g.creditoDinheiro ? g.creditoDinheiro.getSaldoValor() : 0;
    const totalUnidadesItens = itensOrdenados.reduce(
      (acc, item) => acc + item.getQuantidadeDisponivel(),
      0
    );

    resumos.push({
      chaveCliente: g.chaveCliente,
      clienteNome: g.clienteNome,
      creditoDinheiro: g.creditoDinheiro,
      saldoDinheiro: arredondarMoeda(saldoDinheiro),
      creditosItens: itensOrdenados,
      totalUnidadesItens,
      movimentacoes: movsOrdenadas,
      temSaldoAtivo: saldoDinheiro > 0 || totalUnidadesItens > 0,
    });
  }

  return resumos.sort((a, b) => {
    if (a.temSaldoAtivo !== b.temSaldoAtivo) {
      return a.temSaldoAtivo ? -1 : 1;
    }
    return a.clienteNome.localeCompare(b.clienteNome, 'pt-BR', { sensitivity: 'base' });
  });
}

export function buscarResumoCreditoPorNome(
  resumos: ResumoCreditoCliente[],
  nomeCliente: string
): ResumoCreditoCliente | null {
  const chave = normalizarChaveCliente(nomeCliente);
  if (!chave) return null;
  return resumos.find((r) => r.chaveCliente === chave) ?? null;
}

export function calcularValorAbatimentoSugerido(
  saldoCreditoDinheiro: number,
  saldoComanda: number
): number {
  if (saldoCreditoDinheiro <= 0 || saldoComanda <= 0) return 0;
  return arredondarMoeda(Math.min(saldoCreditoDinheiro, saldoComanda));
}
