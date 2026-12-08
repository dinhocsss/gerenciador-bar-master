import { AdicionarProdutoClienteUseCase } from '../usecases/AdicionarProdutoClienteUseCase';
import { ControlarCardapioEstoqueUseCase } from '../usecases/ControlarCardapioEstoqueUseCase';
import { FinalizarContaUseCase } from '../usecases/FinalizarContaUseCase';
import { GerenciarPurrinhaUseCase } from '../usecases/GerenciarPurrinhaUseCase';
import { PagamentoParcial } from '../entities/PagamentoParcial';
import { Produto } from '../entities/Produto';
import { ClienteRepository } from '../../data/repositories/ClienteRepository';
import { ProdutoRepository } from '../../data/repositories/ProdutoRepository';

describe('Use Cases — regras de negócio e validações', () => {
  test('ControlarCardapioEstoqueUseCase valida tanto cadastro quanto atualização', async () => {
    const salvar = jest.fn(
      async (
        nome: string,
        preco: number,
        estoque: number,
        qtdPromo: number,
        precoPromo: number
      ) => new Produto(1, nome, preco, estoque, qtdPromo, precoPromo)
    );
    const atualizar = jest.fn(async () => undefined);

    const produtoRepo = {
      salvar,
      atualizar,
    } as unknown as ProdutoRepository;

    const useCase = new ControlarCardapioEstoqueUseCase(produtoRepo);

    await expect(useCase.cadastrarProduto('', 5, 10)).rejects.toThrow();
    await expect(useCase.atualizarProduto(1, '   ', 5, 10)).rejects.toThrow();
    await expect(useCase.atualizarProduto(1, 'Skol', -5, 10)).rejects.toThrow();
    await expect(useCase.atualizarProduto(1, 'Skol', 5, 10, 3, 0)).rejects.toThrow();
    expect(atualizar).not.toHaveBeenCalled();

    await useCase.atualizarProduto(1, '  Cracudinha  ', 5, 24, 3, 12);
    expect(atualizar).toHaveBeenCalledTimes(1);
    const produtoAtualizado = (atualizar.mock.calls[0] as unknown as [Produto])[0];
    expect(produtoAtualizado.getNome()).toBe('Cracudinha');
    expect(produtoAtualizado.temPromocaoAtiva()).toBe(true);
  });

  test('AdicionarProdutoClienteUseCase alerta somente quando o estoque acaba de zerar', async () => {
    const adicionarItemEAbaixarEstoque = jest
      .fn()
      .mockResolvedValueOnce({
        produtoNome: 'Cracudinha',
        estoqueAnterior: 2,
        estoqueAtual: 0,
      })
      .mockResolvedValueOnce({
        produtoNome: 'Cracudinha',
        estoqueAnterior: 0,
        estoqueAtual: 0,
      });

    const clienteRepo = {
      adicionarItemEAbaixarEstoque,
    } as unknown as ClienteRepository;
    const produtoRepo = {} as unknown as ProdutoRepository;

    const useCase = new AdicionarProdutoClienteUseCase(clienteRepo, produtoRepo);

    await expect(useCase.executar(1, 1, 0)).rejects.toThrow();

    const r1 = await useCase.executar(1, 1, 2);
    expect(r1.emitirAlertaEstoqueZerado).toBe(true);
    expect(r1.mensagemAlerta).toContain('Cracudinha');

    const r2 = await useCase.executar(1, 1, 1);
    expect(r2.emitirAlertaEstoqueZerado).toBe(false);
    expect(r2.mensagemAlerta).toBeUndefined();
  });

  test('GerenciarPurrinhaUseCase limpa apenas contas fechadas e remove jogador do placar', async () => {
    const removerJogadorDoPlacar = jest.fn(async () => undefined);
    const limparPlacarContasFechadas = jest.fn(async () => 3);

    const clienteRepo = {
      removerJogadorDoPlacar,
      limparPlacarContasFechadas,
    } as unknown as ClienteRepository;

    const useCase = new GerenciarPurrinhaUseCase(clienteRepo);

    await useCase.removerJogadorDoPlacar('maria');
    expect(removerJogadorDoPlacar).toHaveBeenCalledWith('maria');

    await expect(useCase.limparPlacarContasFechadas()).resolves.toBe(3);
  });

  test('FinalizarContaUseCase valida e registra pagamentos parciais, Pagar depois, estornos e fechamento', async () => {
    const atualizarStatusPagarDepois = jest.fn(async () => undefined);
    const registrarPagamentoParcial = jest.fn(
      async (pedidoId: number, valor: number) => new PagamentoParcial(1, pedidoId, valor)
    );
    const estornarPagamentoParcial = jest.fn(async () => undefined);
    const atualizarStatusPagamento = jest.fn(async () => undefined);
    const removerPedidoDefinitivamente = jest.fn(async () => undefined);

    const clienteRepo = {
      atualizarStatusPagarDepois,
      registrarPagamentoParcial,
      estornarPagamentoParcial,
      atualizarStatusPagamento,
      removerPedidoDefinitivamente,
    } as unknown as ClienteRepository;

    const useCase = new FinalizarContaUseCase(clienteRepo);

    await useCase.marcarPagarDepois(7);
    expect(atualizarStatusPagarDepois).toHaveBeenCalledWith(7, true);

    await useCase.desmarcarPagarDepois(7);
    expect(atualizarStatusPagarDepois).toHaveBeenCalledWith(7, false);

    await expect(useCase.registrarPagamentoParcial(7, 0)).rejects.toThrow();
    await expect(useCase.registrarPagamentoParcial(7, -10)).rejects.toThrow();

    const pag = await useCase.registrarPagamentoParcial(7, 25.5);
    expect(pag.getValor()).toBe(25.5);
    expect(registrarPagamentoParcial).toHaveBeenCalledWith(7, 25.5);

    await useCase.estornarPagamentoParcial(1);
    expect(estornarPagamentoParcial).toHaveBeenCalledWith(1);

    await useCase.concluirPagamento(7);
    expect(atualizarStatusPagamento).toHaveBeenCalledWith(7, true);

    await useCase.desfazerPagamento(7);
    expect(atualizarStatusPagamento).toHaveBeenCalledWith(7, false);

    await useCase.arquivarDefinitivamente(7);
    expect(removerPedidoDefinitivamente).toHaveBeenCalledWith(7);
  });
});
