import { Cliente } from '../entities/Cliente';
import { ItemPedido } from '../entities/ItemPedido';
import { PagamentoParcial } from '../entities/PagamentoParcial';
import { Pedido } from '../entities/Pedido';
import { Produto } from '../entities/Produto';
import { RodadaPurrinha } from '../entities/RodadaPurrinha';
import { montarPlacarPurrinha } from '../utils/placarPurrinha';

describe('Pedido (conta única), pagamentos parciais, atraso e Placar da Purrinha', () => {
  const cervejaPromo12 = new Produto(1, 'Cracudinha', 5, 48, 3, 12);
  const cervejaPromo15 = new Produto(1, 'Cracudinha', 5, 48, 3, 15);
  const porcao = new Produto(2, 'Torresmo', 20, 10, 0, 0);

  test('soma consumo e Purrinha na conta única e abate múltiplos pagamentos parciais', () => {
    const rodada1 = new RodadaPurrinha(
      1,
      10,
      'João',
      1,
      'Cracudinha',
      3,
      12,
      false,
      new Date(2026, 11, 5, 20, 0, 0),
      cervejaPromo12
    );
    const rodada2 = new RodadaPurrinha(
      2,
      10,
      'João',
      1,
      'Cracudinha',
      3,
      12,
      false,
      new Date(2026, 11, 5, 21, 0, 0),
      cervejaPromo12
    );

    const pag1 = new PagamentoParcial(1, 10, 20, new Date(2026, 11, 5, 22, 0, 0));
    const pag2 = new PagamentoParcial(2, 10, 15.5, new Date(2026, 11, 6, 14, 0, 0));

    const pedido = new Pedido(
      10,
      new Date(2026, 11, 5, 19, 0, 0),
      false,
      [new ItemPedido(1, 1, porcao), new ItemPedido(2, 2, cervejaPromo12)],
      [rodada2, rodada1],
      [pag2, pag1]
    );

    // Itens: 20 + 10 = 30; Purrinha: 24 -> Total bruto = 54
    expect(pedido.calcularTotalItens()).toBe(30);
    expect(pedido.calcularTotalPurrinhaPendente()).toBe(24);
    expect(pedido.calcularTotalBruto()).toBe(54);
    // Pagamentos parciais: 20 + 15.50 = 35.50 -> Restante = 18.50
    expect(pedido.calcularTotalPagoParcial()).toBe(35.5);
    expect(pedido.calcularSaldoRestante()).toBe(18.5);
    expect(pedido.calcularTotal()).toBe(18.5);

    // Em 07/12, conta aberta em 05/12 com saldo em aberto -> 2 dias em atraso (não reinicia com parcial!)
    expect(pedido.getDiasEmAtraso(new Date(2026, 11, 7, 10, 0, 0))).toBe(2);
  });

  test('trava saldo restante em 0 e zera atraso quando pagamentos parciais cobrem ou excedem consumo', () => {
    const pag = new PagamentoParcial(1, 10, 30, new Date(2026, 11, 5, 22, 0, 0));
    const pedido = new Pedido(
      10,
      new Date(2026, 11, 5, 19, 0, 0),
      false,
      [new ItemPedido(1, 1, porcao)], // R$ 20,00
      [],
      [pag], // R$ 30,00
      true,
      new Date(2026, 11, 5, 23, 0, 0)
    );

    expect(pedido.calcularSaldoRestante()).toBe(0);
    expect(pedido.isPendurado()).toBe(false);
    expect(pedido.getDiasEmAtraso(new Date(2026, 11, 7, 10, 0, 0))).toBe(0);
  });

  test('conta "Pagar depois" conta dias em atraso a partir de dataPendurado e mantém etiqueta após parcial', () => {
    const abertura = new Date(2026, 11, 4, 18, 0, 0);
    const dataPendurado = new Date(2026, 11, 6, 22, 30, 0);
    const pagParcial = new PagamentoParcial(1, 15, 10, new Date(2026, 11, 7, 11, 0, 0));

    const pedido = new Pedido(
      15,
      abertura,
      false,
      [new ItemPedido(1, 1, porcao)], // R$ 20,00
      [
        new RodadaPurrinha(
          1,
          15,
          'Carlos',
          1,
          'Cracudinha',
          3,
          12,
          false,
          abertura,
          cervejaPromo12
        ),
      ], // + R$ 12,00 = R$ 32,00 bruto
      [pagParcial], // - R$ 10,00 = R$ 22,00 restante
      true,
      dataPendurado
    );

    const cliente = new Cliente(3, 'Carlos', pedido);

    expect(cliente.getSaldoRestante()).toBe(22);
    expect(cliente.isPendurado()).toBe(true);
    // Mesmo dia em que pendurou (06/12): 0 dias em atraso ("Hoje")
    expect(cliente.getDiasEmAtraso(new Date(2026, 11, 6, 23, 55, 0))).toBe(0);
    // Dia seguinte ao pendurado (07/12): 1 dia em atraso (e não 3 dias desde abertura em 04/12)
    expect(cliente.getDiasEmAtraso(new Date(2026, 11, 7, 12, 0, 0))).toBe(1);
    // Três dias depois de pendurar (09/12): 3 dias em atraso
    expect(cliente.getDiasEmAtraso(new Date(2026, 11, 9, 9, 0, 0))).toBe(3);
  });

  test('ao alterar promoção da cerveja, atualiza rodadas em aberto mas preserva valor de contas já fechadas', () => {
    const rodadaFechada = new RodadaPurrinha(
      1,
      null,
      'Maria',
      1,
      'Cracudinha',
      3,
      12,
      true,
      new Date(),
      cervejaPromo15
    );
    const rodadaAberta = new RodadaPurrinha(
      2,
      10,
      'João',
      1,
      'Cracudinha',
      3,
      12,
      false,
      new Date(),
      cervejaPromo15
    );

    expect(rodadaFechada.calcularValorAtual()).toBe(12);
    expect(rodadaAberta.calcularValorAtual()).toBe(15);
  });

  test('placar distingue CONTA ABERTA (com saldo restante) de CONTA FECHADA (removível)', () => {
    const rodadaMariaFechada = new RodadaPurrinha(
      1,
      null,
      'Maria',
      1,
      'Cracudinha',
      3,
      12,
      true,
      new Date(),
      cervejaPromo12
    );

    const rodadaJoao1 = new RodadaPurrinha(
      2,
      20,
      'João',
      1,
      'Cracudinha',
      3,
      12,
      false,
      new Date(),
      cervejaPromo12
    );
    const rodadaJoao2 = new RodadaPurrinha(
      3,
      20,
      'João',
      1,
      'Cracudinha',
      3,
      12,
      false,
      new Date(),
      cervejaPromo12
    );

    const pagJoao = new PagamentoParcial(1, 20, 10, new Date());
    const pedidoJoao = new Pedido(
      20,
      new Date(),
      false,
      [new ItemPedido(1, 1, porcao)], // 20
      [rodadaJoao2, rodadaJoao1], // 24
      [pagJoao] // -10
    );
    const clienteJoao = new Cliente(2, 'João', pedidoJoao);

    const placar = montarPlacarPurrinha(
      [rodadaJoao2, rodadaJoao1, rodadaMariaFechada],
      [clienteJoao]
    );

    expect(placar).toHaveLength(2);

    // 1º lugar: João (conta aberta, não removível, saldo restante = 20 + 24 - 10 = 34)
    expect(placar[0].clienteNome).toBe('João');
    expect(placar[0].contaAtiva).toBe(true);
    expect(placar[0].podeRemoverDoPlacar).toBe(false);
    expect(placar[0].totalDerrotas).toBe(2);
    expect(placar[0].valorTotalPurrinha).toBe(24);
    expect(placar[0].totalContaBar).toBe(34);

    // 2º lugar: Maria (conta fechada, removível do placar)
    expect(placar[1].clienteNome).toBe('Maria');
    expect(placar[1].contaAtiva).toBe(false);
    expect(placar[1].podeRemoverDoPlacar).toBe(true);
    expect(placar[1].totalDerrotas).toBe(1);
    expect(placar[1].valorTotalPurrinha).toBe(12);
    expect(placar[1].totalContaBar).toBeNull();
  });
});
