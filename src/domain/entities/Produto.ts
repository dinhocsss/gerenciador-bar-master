import { arredondarMoeda } from '../utils/moeda';

export interface DadosProduto {
  nome: string;
  preco: number;
  quantidadeEstoque: number;
  qtdPromocao?: number;
  precoPromocao?: number;
  estoqueMinimo?: number;
}

export class Produto {
  private id: number;
  private nome: string;
  private preco: number;
  private quantidadeEstoque: number;
  private qtdPromocao: number;
  private precoPromocao: number;
  private estoqueMinimo: number;

  public static validarDados(dados: DadosProduto): {
    nome: string;
    preco: number;
    quantidadeEstoque: number;
    qtdPromocao: number;
    precoPromocao: number;
    estoqueMinimo: number;
  } {
    const nomeLimpo = dados.nome?.trim() ?? '';
    if (nomeLimpo.length === 0) {
      throw new Error('O nome do produto é obrigatório.');
    }

    if (!Number.isFinite(dados.preco) || dados.preco < 0) {
      throw new Error('O preço do produto deve ser um valor válido maior ou igual a zero.');
    }

    if (
      !Number.isFinite(dados.quantidadeEstoque) ||
      !Number.isInteger(dados.quantidadeEstoque) ||
      dados.quantidadeEstoque < 0
    ) {
      throw new Error('A quantidade em estoque deve ser um número inteiro maior ou igual a zero.');
    }

    const qtdPromocao = dados.qtdPromocao ?? 0;
    const precoPromocao = dados.precoPromocao ?? 0;
    const estoqueMinimo = dados.estoqueMinimo ?? 0;

    if (
      !Number.isFinite(estoqueMinimo) ||
      !Number.isInteger(estoqueMinimo) ||
      estoqueMinimo < 0
    ) {
      throw new Error('O estoque mínimo deve ser um número inteiro maior ou igual a zero.');
    }

    if (
      !Number.isFinite(qtdPromocao) ||
      !Number.isInteger(qtdPromocao) ||
      qtdPromocao < 0
    ) {
      throw new Error('A quantidade da promoção deve ser um número inteiro não negativo.');
    }

    if (!Number.isFinite(precoPromocao) || precoPromocao < 0) {
      throw new Error('O preço da promoção não pode ser negativo.');
    }

    const algumCampoPromoPreenchido = qtdPromocao > 0 || precoPromocao > 0;
    if (algumCampoPromoPreenchido && (qtdPromocao < 2 || precoPromocao <= 0)) {
      throw new Error(
        'Para ativar uma promoção por lote, informe pelo menos 2 unidades e um preço promocional maior que zero.'
      );
    }

    return {
      nome: nomeLimpo,
      preco: arredondarMoeda(dados.preco),
      quantidadeEstoque: dados.quantidadeEstoque,
      qtdPromocao,
      precoPromocao: arredondarMoeda(precoPromocao),
      estoqueMinimo,
    };
  }

  constructor(
    id: number,
    nome: string,
    preco: number,
    quantidadeEstoque: number,
    qtdPromocao: number = 0,
    precoPromocao: number = 0,
    estoqueMinimo: number = 0
  ) {
    this.id = id;
    this.nome = nome.trim();
    this.preco = arredondarMoeda(preco);
    this.quantidadeEstoque = Math.max(0, Math.trunc(quantidadeEstoque));
    this.qtdPromocao = Math.max(0, Math.trunc(qtdPromocao));
    this.precoPromocao = arredondarMoeda(precoPromocao);
    this.estoqueMinimo = Math.max(0, Math.trunc(estoqueMinimo));
  }

  public getId(): number {
    return this.id;
  }

  public getNome(): string {
    return this.nome;
  }

  public getPreco(): number {
    return this.preco;
  }

  public getQuantidadeEstoque(): number {
    return this.quantidadeEstoque;
  }

  public getQtdPromocao(): number {
    return this.qtdPromocao;
  }

  public getPrecoPromocao(): number {
    return this.precoPromocao;
  }

  public getEstoqueMinimo(): number {
    return this.estoqueMinimo;
  }

  public temEstoqueMinimoConfigurado(): boolean {
    return this.estoqueMinimo > 0;
  }

  public precisaReposicao(): boolean {
    return this.estoqueMinimo > 0 && this.quantidadeEstoque <= this.estoqueMinimo;
  }

  public temPromocaoAtiva(): boolean {
    return this.qtdPromocao > 1 && this.precoPromocao > 0;
  }

  public getQuantidadeCombo(): number {
    return this.temPromocaoAtiva() ? this.qtdPromocao : 3;
  }

  public calcularValorCombo(): number {
    if (this.temPromocaoAtiva()) {
      return arredondarMoeda(this.precoPromocao);
    }
    return arredondarMoeda(this.getQuantidadeCombo() * this.preco);
  }

  public decrementarEstoque(quantidadeConsumida: number): void {
    if (quantidadeConsumida <= 0) return;
    this.quantidadeEstoque = Math.max(0, this.quantidadeEstoque - quantidadeConsumida);
  }

  public incrementarEstoque(quantidadeDevolvida: number): void {
    if (quantidadeDevolvida <= 0) return;
    this.quantidadeEstoque += quantidadeDevolvida;
  }

  public atualizarEstoqueManual(novaQuantidade: number): void {
    if (!Number.isInteger(novaQuantidade) || novaQuantidade < 0) {
      throw new Error('A quantidade em estoque deve ser um inteiro maior ou igual a zero.');
    }
    this.quantidadeEstoque = novaQuantidade;
  }
}
