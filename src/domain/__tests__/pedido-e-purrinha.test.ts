import { Cliente } from '../entities/Cliente';
import { ItemPedido } from '../entities/ItemPedido';
import { Pedido } from '../entities/Pedido';
import { Produto } from '../entities/Produto';
import { RodadaPurrinha } from '../entities/RodadaPurrinha';
import { montarPlacarPurrinha } from '../utils/placarPurrinha';

describe('Pedido, Purrinha parcial e Placar', () => {
  const cervejaPromo12 = new Produto(1, 'Cracudinha', 5, 48, 3, 12);
  const cervejaPromo15 = new Produto(1, 'Cracudinha', 5, 48, 3, 15);
  const porcao = new Produto(2, 'Torresmo', 20, 10, 0, 0);

  test('separa consumo pessoal de rodadas de Purrinha e considera apenas Purrinha pendente no total a pagar', () => {
    const rodadaPaga = new RodadaPurrinha(
      1,
      10,
      'João',
      1,
      'Cracudinha',
      3,
      12,
      true,
      new Date(),
      cervejaPromo12
    );
    const rodadaPendente = new RodadaPurrinha(
      2,
      10,
      'João',
      1,
      'Cracudinha',
      3,
      12,
      false,
      new Date(),
      cervejaPromo12
    );

    const pedido = new Pedido(
      10,
      new Date(),
      false,
      [new ItemPedido(1, 1, porcao), new ItemPedido(2, 2, cervejaPromo12)],
      [rodadaPendente, rodadaPaga]
    );

    // Consumo pessoal: 20 + 2*5 = 30
    expect(pedido.calcularTotalItens()).toBe(30);
    // Purrinha pendente: 1 rodada de 12
    expect(pedido.calcularTotalPurrinhaPendente()).toBe(12);
    // Purrinha já paga: 12
    expect(pedido.calcularTotalPurrinhaPago()).toBe(12);
    // Total em aberto na comanda: 30 + 12 = 42 (não cobra novamente a purrinha já paga!)
    expect(pedido.calcularTotal()).toBe(42);
    expect(pedido.getDerrotasPurrinha()).toBe(2);
    expect(pedido.getDerrotasPurrinhaPagas()).toBe(1);
    expect(pedido.getDerrotasPurrinhaPendentes()).toBe(1);
  });

  test('ao alterar promoção da cerveja, atualiza rodadas em aberto mas preserva valor das já pagas', () => {
    const rodadaPaga = new RodadaPurrinha(
      1,
      10,
      'João',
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

    expect(rodadaPaga.calcularValorAtual()).toBe(12);
    expect(rodadaAberta.calcularValorAtual()).toBe(15);
  });

  test('placar mantém jogador que já fechou conta e consolida quem pagou Purrinha e continuou jogando', () => {
    // Maria já fechou a conta no bar (pedidoId = null, pago = true), mas continua no placar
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

    // João pagou 1 purrinha antes, continuou jogando e perdeu mais 1 (pendente)
    const rodadaJoaoPaga = new RodadaPurrinha(
      2,
      20,
      'João',
      1,
      'Cracudinha',
      3,
      12,
      true,
      new Date(),
      cervejaPromo12
    );
    const rodadaJoaoPendente = new RodadaPurrinha(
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

    const pedidoJoao = new Pedido(
      20,
      new Date(),
      false,
      [new ItemPedido(1, 1, porcao)],
      [rodadaJoaoPendente, rodadaJoaoPaga]
    );
    const clienteJoao = new Cliente(2, 'João', pedidoJoao);

    const placar = montarPlacarPurrinha(
      [rodadaJoaoPendente, rodadaJoaoPaga, rodadaMariaFechada],
      [clienteJoao]
    );

    expect(placar).toHaveLength(2);

    // 1º lugar: João (2 derrotas: 1 paga, 1 pendente)
    expect(placar[0].clienteNome).toBe('João');
    expect(placar[0].contaAtiva).toBe(true);
    expect(placar[0].totalDerrotas).toBe(2);
    expect(placar[0].derrotasPagas).toBe(1);
    expect(placar[0].derrotasPendentes).toBe(1);
    expect(placar[0].valorPagoPurrinha).toBe(12);
    expect(placar[0].valorPendentePurrinha).toBe(12);
    expect(placar[0].valorTotalPurrinha).toBe(24);
    expect(placar[0].totalContaBar).toBe(32); // 20 (torresmo) + 12 (purrinha pendente)

    // 2º lugar: Maria (conta fechada, mas preservada no placar)
    expect(placar[1].clienteNome).toBe('Maria');
    expect(placar[1].contaAtiva).toBe(false);
    expect(placar[1].totalDerrotas).toBe(1);
    expect(placar[1].derrotasPagas).toBe(1);
    expect(placar[1].derrotasPendentes).toBe(0);
    expect(placar[1].valorPendentePurrinha).toBe(0);
    expect(placar[1].totalContaBar).toBeNull();
  });
});
