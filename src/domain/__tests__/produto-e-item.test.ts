import { Produto } from '../entities/Produto';
import { ItemPedido } from '../entities/ItemPedido';

describe('Produto — validações e estoque', () => {
  test('valida corretamente produto sem promoção e produto com promoção', () => {
    const semPromo = Produto.validarDados({
      nome: '  Água Mineral  ',
      preco: 3.5,
      quantidadeEstoque: 20,
    });
    expect(semPromo).toEqual({
      nome: 'Água Mineral',
      preco: 3.5,
      quantidadeEstoque: 20,
      qtdPromocao: 0,
      precoPromocao: 0,
      estoqueMinimo: 0,
    });

    const comPromo = Produto.validarDados({
      nome: 'Cracudinha 300ml',
      preco: 5,
      quantidadeEstoque: 48,
      qtdPromocao: 3,
      precoPromocao: 12,
    });
    expect(comPromo.qtdPromocao).toBe(3);
    expect(comPromo.precoPromocao).toBe(12);
  });

  test('rejeita nome vazio, preço negativo, estoque inválido e promoção inconsistente', () => {
    expect(() =>
      Produto.validarDados({ nome: '   ', preco: 5, quantidadeEstoque: 10 })
    ).toThrow();

    expect(() =>
      Produto.validarDados({ nome: 'Skol', preco: -1, quantidadeEstoque: 10 })
    ).toThrow();

    expect(() =>
      Produto.validarDados({ nome: 'Skol', preco: 5, quantidadeEstoque: -2 })
    ).toThrow();

    expect(() =>
      Produto.validarDados({ nome: 'Skol', preco: 5, quantidadeEstoque: 1.5 })
    ).toThrow();

    // Promoção incompleta ou com quantidade < 2
    expect(() =>
      Produto.validarDados({
        nome: 'Skol',
        preco: 5,
        quantidadeEstoque: 10,
        qtdPromocao: 3,
        precoPromocao: 0,
      })
    ).toThrow();

    expect(() =>
      Produto.validarDados({
        nome: 'Skol',
        preco: 5,
        quantidadeEstoque: 10,
        qtdPromocao: 1,
        precoPromocao: 4,
      })
    ).toThrow();
  });

  test('decrementa estoque sem ficar negativo e permite devolução ao estoque', () => {
    const prod = new Produto(1, 'Cracudinha', 5, 2, 3, 12);
    prod.decrementarEstoque(3);
    expect(prod.getQuantidadeEstoque()).toBe(0);

    prod.incrementarEstoque(3);
    expect(prod.getQuantidadeEstoque()).toBe(3);
  });

  test('aviso de estoque mínimo: quantidade > minimo, === minimo, < minimo e minimo === 0', () => {
    // quantidade > minimo -> sem alerta
    const acimaDoMinimo = new Produto(1, 'Skol', 5, 11, 3, 12, 10);
    expect(acimaDoMinimo.temEstoqueMinimoConfigurado()).toBe(true);
    expect(acimaDoMinimo.getEstoqueMinimo()).toBe(10);
    expect(acimaDoMinimo.precisaReposicao()).toBe(false);

    // quantidade === minimo -> precisa reposição
    const igualAoMinimo = new Produto(2, 'Skol', 5, 10, 3, 12, 10);
    expect(igualAoMinimo.precisaReposicao()).toBe(true);

    // quantidade < minimo (inclusive zerado) -> precisa reposição
    const abaixoDoMinimo = new Produto(3, 'Skol', 5, 4, 3, 12, 10);
    expect(abaixoDoMinimo.precisaReposicao()).toBe(true);
    const zeradoComMinimo = new Produto(4, 'Skol', 5, 0, 3, 12, 10);
    expect(zeradoComMinimo.precisaReposicao()).toBe(true);

    // minimo === 0 -> alerta desativado mesmo com estoque baixo ou zerado
    const semMinimoComEstoqueBaixo = new Produto(5, 'Água', 3, 2, 0, 0, 0);
    expect(semMinimoComEstoqueBaixo.temEstoqueMinimoConfigurado()).toBe(false);
    expect(semMinimoComEstoqueBaixo.precisaReposicao()).toBe(false);

    const semMinimoZerado = new Produto(6, 'Água', 3, 0, 0, 0, 0);
    expect(semMinimoZerado.precisaReposicao()).toBe(false);
  });

  test('rejeita estoque mínimo negativo ou não inteiro', () => {
    expect(() =>
      Produto.validarDados({
        nome: 'Skol',
        preco: 5,
        quantidadeEstoque: 10,
        estoqueMinimo: -1,
      })
    ).toThrow(/estoque mínimo/i);

    expect(() =>
      Produto.validarDados({
        nome: 'Skol',
        preco: 5,
        quantidadeEstoque: 10,
        estoqueMinimo: 2.5,
      })
    ).toThrow(/estoque mínimo/i);
  });
});

describe('ItemPedido — cálculo de combos e avulsos', () => {
  test('aplica combo automaticamente e cobra excedente avulso', () => {
    const cerveja = new Produto(1, 'Cracudinha', 5, 50, 3, 12);

    expect(new ItemPedido(1, 1, cerveja).calculaSubtotal()).toBe(5);
    expect(new ItemPedido(2, 2, cerveja).calculaSubtotal()).toBe(10);
    expect(new ItemPedido(3, 3, cerveja).calculaSubtotal()).toBe(12);
    expect(new ItemPedido(4, 4, cerveja).calculaSubtotal()).toBe(17);
    expect(new ItemPedido(5, 6, cerveja).calculaSubtotal()).toBe(24);
    expect(new ItemPedido(6, 7, cerveja).calculaSubtotal()).toBe(29);
  });

  test('cobra valor unitário quando produto não possui promoção ativa', () => {
    const porcao = new Produto(2, 'Batata Frita', 24.9, 10, 0, 0);
    expect(new ItemPedido(1, 3, porcao).calculaSubtotal()).toBe(74.7);
  });

  test('rejeita quantidade zero ou não inteira', () => {
    const prod = new Produto(1, 'Água', 3, 10);
    expect(() => new ItemPedido(1, 0, prod)).toThrow();
    expect(() => new ItemPedido(1, -2, prod)).toThrow();
    expect(() => new ItemPedido(1, 1.5, prod)).toThrow();
  });
});
