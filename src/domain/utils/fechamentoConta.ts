import { Produto } from '../entities/Produto';
import { arredondarMoeda, formatarMoeda } from './moeda';

export type ModoExcedenteFechamento =
  | 'NENHUM'
  | 'TROCO_FISICO'
  | 'CREDITO_DINHEIRO'
  | 'CREDITO_ITEM';

export type DestinoRestoFechamento = 'TROCO_FISICO' | 'CREDITO_DINHEIRO';

export interface OpcoesFechamentoComExcedente {
  valorRecebido: number;
  modoExcedente: ModoExcedenteFechamento;
  produtoId?: number | null;
  quantidadeItem?: number;
  destinoResto?: DestinoRestoFechamento;
}

export interface ResultadoFechamentoConta {
  pedidoId: number;
  saldoQuitado: number;
  excedente: number;
  creditoDinheiroValor: number;
  creditoItemQuantidade: number;
  creditoItemProdutoNome: string | null;
  trocoFisico: number;
  movimentacaoIds: number[];
}

export interface SimulacaoFechamento {
  saldoRestante: number;
  valorRecebido: number;
  excedente: number;
  maxUnidadesProduto: number;
  valorConvertidoEmItens: number;
  resto: number;
  creditoDinheiroGerado: number;
  creditoItemQuantidade: number;
  trocoFisico: number;
  valido: boolean;
  erroValidacao: string | null;
}

/**
 * Calcula o valor de `quantidade` unidades de um produto usando exatamente a
 * mesma regra de promoção por lote aplicada na comanda (`ItemPedido`).
 */
export function calcularPrecoParaQuantidade(produto: Produto, quantidade: number): number {
  if (!Number.isInteger(quantidade) || quantidade <= 0) {
    return 0;
  }

  if (produto.temPromocaoAtiva()) {
    const qtdPromo = produto.getQtdPromocao();
    const lotes = Math.floor(quantidade / qtdPromo);
    const avulsos = quantidade % qtdPromo;
    return arredondarMoeda(lotes * produto.getPrecoPromocao() + avulsos * produto.getPreco());
  }

  return arredondarMoeda(quantidade * produto.getPreco());
}

/**
 * Retorna o número máximo inteiro de unidades do produto que cabem dentro de `excedente`,
 * aproveitando a promoção por lote do cardápio quando ativa.
 */
export function calcularMaximoUnidadesComExcedente(produto: Produto, excedente: number): number {
  const excedenteArredondado = arredondarMoeda(excedente);
  if (!Number.isFinite(excedenteArredondado) || excedenteArredondado <= 0) {
    return 0;
  }

  const precoUnitario = produto.getPreco();
  if (produto.temPromocaoAtiva()) {
    const qtdPromo = produto.getQtdPromocao();
    const precoPromo = produto.getPrecoPromocao();
    if (precoPromo <= 0) return 0;

    const lotesCompletos = Math.floor((excedenteArredondado + 0.00001) / precoPromo);
    const restanteAposLotes = arredondarMoeda(excedenteArredondado - lotesCompletos * precoPromo);
    const avulsosExtras =
      precoUnitario > 0
        ? Math.min(qtdPromo - 1, Math.floor((restanteAposLotes + 0.00001) / precoUnitario))
        : 0;

    let total = lotesCompletos * qtdPromo + avulsosExtras;
    while (total > 0 && calcularPrecoParaQuantidade(produto, total) > excedenteArredondado) {
      total -= 1;
    }
    while (
      total >= 0 &&
      calcularPrecoParaQuantidade(produto, total + 1) > 0 &&
      calcularPrecoParaQuantidade(produto, total + 1) <= excedenteArredondado
    ) {
      total += 1;
    }
    return total;
  }

  if (precoUnitario <= 0) {
    return 0;
  }

  let total = Math.floor((excedenteArredondado + 0.00001) / precoUnitario);
  while (total > 0 && calcularPrecoParaQuantidade(produto, total) > excedenteArredondado) {
    total -= 1;
  }
  return total;
}

export function simularFechamentoComExcedente(params: {
  saldoRestante: number;
  valorRecebido: number;
  modoExcedente: ModoExcedenteFechamento;
  produto?: Produto | null;
  quantidadeItem?: number;
  destinoResto?: DestinoRestoFechamento;
}): SimulacaoFechamento {
  const saldoRestante = arredondarMoeda(Math.max(0, params.saldoRestante));
  const valorRecebido = Number.isFinite(params.valorRecebido)
    ? arredondarMoeda(params.valorRecebido)
    : Number.NaN;

  if (Number.isNaN(valorRecebido) || valorRecebido < 0) {
    return {
      saldoRestante,
      valorRecebido: 0,
      excedente: 0,
      maxUnidadesProduto: 0,
      valorConvertidoEmItens: 0,
      resto: 0,
      creditoDinheiroGerado: 0,
      creditoItemQuantidade: 0,
      trocoFisico: 0,
      valido: false,
      erroValidacao: 'Informe um valor recebido válido.',
    };
  }

  if (valorRecebido < saldoRestante) {
    return {
      saldoRestante,
      valorRecebido,
      excedente: 0,
      maxUnidadesProduto: 0,
      valorConvertidoEmItens: 0,
      resto: 0,
      creditoDinheiroGerado: 0,
      creditoItemQuantidade: 0,
      trocoFisico: 0,
      valido: false,
      erroValidacao: 'O valor recebido é menor que o saldo restante da comanda. Use pagamento parcial.',
    };
  }

  const excedente = arredondarMoeda(valorRecebido - saldoRestante);
  if (excedente <= 0 || params.modoExcedente === 'NENHUM' || params.modoExcedente === 'TROCO_FISICO') {
    return {
      saldoRestante,
      valorRecebido,
      excedente,
      maxUnidadesProduto: 0,
      valorConvertidoEmItens: 0,
      resto: 0,
      creditoDinheiroGerado: 0,
      creditoItemQuantidade: 0,
      trocoFisico: excedente,
      valido: true,
      erroValidacao: null,
    };
  }

  if (params.modoExcedente === 'CREDITO_DINHEIRO') {
    return {
      saldoRestante,
      valorRecebido,
      excedente,
      maxUnidadesProduto: 0,
      valorConvertidoEmItens: 0,
      resto: 0,
      creditoDinheiroGerado: excedente,
      creditoItemQuantidade: 0,
      trocoFisico: 0,
      valido: true,
      erroValidacao: null,
    };
  }

  // CREDITO_ITEM
  const produto = params.produto ?? null;
  if (!produto) {
    return {
      saldoRestante,
      valorRecebido,
      excedente,
      maxUnidadesProduto: 0,
      valorConvertidoEmItens: 0,
      resto: excedente,
      creditoDinheiroGerado: 0,
      creditoItemQuantidade: 0,
      trocoFisico: 0,
      valido: false,
      erroValidacao: 'Selecione um produto do cardápio para converter em crédito de item.',
    };
  }

  const maxUnidadesProduto = calcularMaximoUnidadesComExcedente(produto, excedente);
  if (maxUnidadesProduto <= 0) {
    return {
      saldoRestante,
      valorRecebido,
      excedente,
      maxUnidadesProduto: 0,
      valorConvertidoEmItens: 0,
      resto: excedente,
      creditoDinheiroGerado: 0,
      creditoItemQuantidade: 0,
      trocoFisico: 0,
      valido: false,
      erroValidacao: `O excedente (${formatarMoeda(excedente)}) não é suficiente para 1 unidade de ${produto.getNome()}.`,
    };
  }

  const qtdSolicitada = params.quantidadeItem ?? 0;
  if (!Number.isInteger(qtdSolicitada) || qtdSolicitada <= 0) {
    return {
      saldoRestante,
      valorRecebido,
      excedente,
      maxUnidadesProduto,
      valorConvertidoEmItens: 0,
      resto: excedente,
      creditoDinheiroGerado: 0,
      creditoItemQuantidade: 0,
      trocoFisico: 0,
      valido: false,
      erroValidacao: 'Informe uma quantidade válida de unidades para o crédito de item.',
    };
  }

  const valorConvertidoEmItens = calcularPrecoParaQuantidade(produto, qtdSolicitada);
  if (valorConvertidoEmItens <= 0 || valorConvertidoEmItens > excedente) {
    return {
      saldoRestante,
      valorRecebido,
      excedente,
      maxUnidadesProduto,
      valorConvertidoEmItens,
      resto: 0,
      creditoDinheiroGerado: 0,
      creditoItemQuantidade: 0,
      trocoFisico: 0,
      valido: false,
      erroValidacao: 'O valor das unidades selecionadas ultrapassa o excedente disponível.',
    };
  }

  const resto = arredondarMoeda(excedente - valorConvertidoEmItens);
  const destinoResto = params.destinoResto ?? 'TROCO_FISICO';
  const creditoDinheiroGerado =
    resto > 0 && destinoResto === 'CREDITO_DINHEIRO' ? resto : 0;
  const trocoFisico = resto > 0 && destinoResto === 'TROCO_FISICO' ? resto : 0;

  return {
    saldoRestante,
    valorRecebido,
    excedente,
    maxUnidadesProduto,
    valorConvertidoEmItens,
    resto,
    creditoDinheiroGerado,
    creditoItemQuantidade: qtdSolicitada,
    trocoFisico,
    valido: true,
    erroValidacao: null,
  };
}

export function formatarResumoToastFechamento(
  nomeCliente: string,
  resultado: ResultadoFechamentoConta
): string {
  const partes: string[] = [];
  if (resultado.creditoItemQuantidade > 0 && resultado.creditoItemProdutoNome) {
    partes.push(`+${resultado.creditoItemQuantidade}x ${resultado.creditoItemProdutoNome}`);
  }
  if (resultado.creditoDinheiroValor > 0) {
    partes.push(`+${formatarMoeda(resultado.creditoDinheiroValor)} crédito`);
  }
  if (resultado.trocoFisico > 0) {
    partes.push(`troco ${formatarMoeda(resultado.trocoFisico)}`);
  }

  if (partes.length === 0) {
    return `Conta de "${nomeCliente}" finalizada.`;
  }
  return `Conta de "${nomeCliente}" fechada (${partes.join(' • ')}).`;
}
