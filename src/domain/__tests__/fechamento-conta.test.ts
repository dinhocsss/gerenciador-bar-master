import { Produto } from '../entities/Produto';
import {
  calcularMaximoUnidadesComExcedente,
  calcularPrecoParaQuantidade,
  formatarResumoToastFechamento,
  simularFechamentoComExcedente,
} from '../utils/fechamentoConta';

describe('Fechamento de conta com excedente — cálculos e validações puras', () => {
  const skolPromo = new Produto(1, 'Skol 300ml', 5, 20, 3, 12, 5);
  const aguaSimples = new Produto(2, 'Água Mineral', 3.5, 10, 0, 0, 0);
  const brindeZero = new Produto(3, 'Gelo', 0, 10, 0, 0, 0);

  test('calcularPrecoParaQuantidade aplica promoção por lote + unidades avulsas', () => {
    expect(calcularPrecoParaQuantidade(skolPromo, 1)).toBe(5);
    expect(calcularPrecoParaQuantidade(skolPromo, 2)).toBe(10);
    expect(calcularPrecoParaQuantidade(skolPromo, 3)).toBe(12);
    expect(calcularPrecoParaQuantidade(skolPromo, 6)).toBe(24);
    expect(calcularPrecoParaQuantidade(skolPromo, 7)).toBe(29);
    expect(calcularPrecoParaQuantidade(aguaSimples, 4)).toBe(14);
  });

  test('calcularMaximoUnidadesComExcedente encontra o máximo respeitando promoção por lote', () => {
    // R$ 30 com Skol R$ 5 un / 3 por R$ 12 -> 2 lotes (6 un = R$ 24) + 1 avulsa (R$ 5) = 7 un (R$ 29)
    expect(calcularMaximoUnidadesComExcedente(skolPromo, 30)).toBe(7);
    expect(calcularMaximoUnidadesComExcedente(skolPromo, 24)).toBe(6);
    expect(calcularMaximoUnidadesComExcedente(skolPromo, 12)).toBe(3);
    expect(calcularMaximoUnidadesComExcedente(skolPromo, 4.99)).toBe(0);
    expect(calcularMaximoUnidadesComExcedente(aguaSimples, 10)).toBe(2);
    expect(calcularMaximoUnidadesComExcedente(brindeZero, 30)).toBe(0);
  });

  test('simularFechamentoComExcedente cobre pagamento exato, valor menor e crédito em dinheiro', () => {
    const exato = simularFechamentoComExcedente({
      saldoRestante: 20,
      valorRecebido: 20,
      modoExcedente: 'CREDITO_DINHEIRO',
    });
    expect(exato.valido).toBe(true);
    expect(exato.excedente).toBe(0);
    expect(exato.creditoDinheiroGerado).toBe(0);
    expect(exato.trocoFisico).toBe(0);

    const menor = simularFechamentoComExcedente({
      saldoRestante: 20,
      valorRecebido: 15,
      modoExcedente: 'CREDITO_DINHEIRO',
    });
    expect(menor.valido).toBe(false);
    expect(menor.erroValidacao).toMatch(/menor que o saldo/i);

    const creditoDinheiro = simularFechamentoComExcedente({
      saldoRestante: 20,
      valorRecebido: 50,
      modoExcedente: 'CREDITO_DINHEIRO',
    });
    expect(creditoDinheiro.valido).toBe(true);
    expect(creditoDinheiro.excedente).toBe(30);
    expect(creditoDinheiro.creditoDinheiroGerado).toBe(30);
    expect(creditoDinheiro.trocoFisico).toBe(0);

    const trocoHora = simularFechamentoComExcedente({
      saldoRestante: 20,
      valorRecebido: 50,
      modoExcedente: 'TROCO_FISICO',
    });
    expect(trocoHora.valido).toBe(true);
    expect(trocoHora.creditoDinheiroGerado).toBe(0);
    expect(trocoHora.trocoFisico).toBe(30);
  });

  test('simularFechamentoComExcedente converte excedente em item com resto em dinheiro ou troco físico', () => {
    // Excedente R$ 30 -> 6x Skol (R$ 24) + resto R$ 6 como crédito em dinheiro
    const itemMaisDinheiro = simularFechamentoComExcedente({
      saldoRestante: 20,
      valorRecebido: 50,
      modoExcedente: 'CREDITO_ITEM',
      produto: skolPromo,
      quantidadeItem: 6,
      destinoResto: 'CREDITO_DINHEIRO',
    });
    expect(itemMaisDinheiro.valido).toBe(true);
    expect(itemMaisDinheiro.valorConvertidoEmItens).toBe(24);
    expect(itemMaisDinheiro.resto).toBe(6);
    expect(itemMaisDinheiro.creditoItemQuantidade).toBe(6);
    expect(itemMaisDinheiro.creditoDinheiroGerado).toBe(6);
    expect(itemMaisDinheiro.trocoFisico).toBe(0);

    // Mesmo cenário com resto devolvido como troco físico
    const itemMaisTroco = simularFechamentoComExcedente({
      saldoRestante: 20,
      valorRecebido: 50,
      modoExcedente: 'CREDITO_ITEM',
      produto: skolPromo,
      quantidadeItem: 6,
      destinoResto: 'TROCO_FISICO',
    });
    expect(itemMaisTroco.valido).toBe(true);
    expect(itemMaisTroco.creditoItemQuantidade).toBe(6);
    expect(itemMaisTroco.creditoDinheiroGerado).toBe(0);
    expect(itemMaisTroco.trocoFisico).toBe(6);

    // Quantidade que ultrapassa o excedente deve falhar
    const excedeu = simularFechamentoComExcedente({
      saldoRestante: 20,
      valorRecebido: 50,
      modoExcedente: 'CREDITO_ITEM',
      produto: skolPromo,
      quantidadeItem: 8,
      destinoResto: 'TROCO_FISICO',
    });
    expect(excedeu.valido).toBe(false);
    expect(excedeu.erroValidacao).toMatch(/ultrapassa o excedente/i);
  });

  test('formatarResumoToastFechamento gera resumo legível para a barra de Desfazer', () => {
    expect(
      formatarResumoToastFechamento('Gustavo', {
        pedidoId: 1,
        saldoQuitado: 20,
        excedente: 0,
        creditoDinheiroValor: 0,
        creditoItemQuantidade: 0,
        creditoItemProdutoNome: null,
        trocoFisico: 0,
        movimentacaoIds: [],
      })
    ).toBe('Conta de "Gustavo" finalizada.');

    const resumoMisto = formatarResumoToastFechamento('Gustavo', {
      pedidoId: 1,
      saldoQuitado: 20,
      excedente: 30,
      creditoDinheiroValor: 6,
      creditoItemQuantidade: 6,
      creditoItemProdutoNome: 'Skol 300ml',
      trocoFisico: 0,
      movimentacaoIds: [10, 11],
    });
    expect(resumoMisto).toContain('+6x Skol 300ml');
    expect(resumoMisto).toContain('6,00');
  });
});
