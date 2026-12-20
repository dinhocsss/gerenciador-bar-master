import {
  agruparCreditosPorCliente,
  buscarResumoCreditoPorNome,
  calcularValorAbatimentoSugerido,
  Credito,
} from '../entities/Credito';
import { ICreditoRepository } from '../repositories/ICreditoRepository';
import { GerenciarCreditosUseCase } from '../usecases/GerenciarCreditosUseCase';
import { normalizarChaveCliente } from '../utils/clienteChave';

describe('Créditos — normalização, agrupamento e regras puras', () => {
  test('normaliza chave de cliente removendo acentos, espaços extras e maiúsculas', () => {
    expect(normalizarChaveCliente('  João   Silva  ')).toBe('joao silva');
    expect(normalizarChaveCliente('JOAO SILVA')).toBe('joao silva');
    expect(normalizarChaveCliente('Ágata   Conceição')).toBe('agata conceicao');
  });

  test('agrupa crédito em dinheiro e itens do mesmo cliente mesmo com variações de grafia', () => {
    const agora = new Date('2026-12-19T18:00:00.000Z');
    const cDinheiro = new Credito(1, 'gustavo', 'Gustavo', 'DINHEIRO', 50, null, null, 0, agora);
    const cItem = new Credito(2, 'gustavo', 'Gustavo', 'ITEM', 0, 10, 'Skol 300ml', 2, agora);

    const resumos = agruparCreditosPorCliente([cDinheiro, cItem]);
    expect(resumos).toHaveLength(1);
    expect(resumos[0].saldoDinheiro).toBe(50);
    expect(resumos[0].totalUnidadesItens).toBe(2);
    expect(resumos[0].temSaldoAtivo).toBe(true);

    const encontrado = buscarResumoCreditoPorNome(resumos, '  GUSTAVO ');
    expect(encontrado?.saldoDinheiro).toBe(50);
  });

  test('calcula valor sugerido de abatimento respeitando o menor entre crédito e saldo da comanda', () => {
    expect(calcularValorAbatimentoSugerido(50, 30)).toBe(30);
    expect(calcularValorAbatimentoSugerido(50, 72.5)).toBe(50);
    expect(calcularValorAbatimentoSugerido(0, 30)).toBe(0);
    expect(calcularValorAbatimentoSugerido(50, 0)).toBe(0);
  });

  test('GerenciarCreditosUseCase valida entradas e emite alerta quando resgate zera estoque', async () => {
    const repoMock: jest.Mocked<ICreditoRepository> = {
      listarTodos: jest.fn().mockResolvedValue([]),
      adicionarCreditoDinheiro: jest.fn().mockResolvedValue(undefined),
      usarCreditoDinheiroNaComanda: jest.fn(),
      adicionarCreditoItem: jest.fn().mockResolvedValue(undefined),
      converterItemComandaEmCredito: jest.fn(),
      resgatarCreditoItem: jest.fn().mockResolvedValue({
        produtoNome: 'Skol 300ml',
        estoqueAnterior: 1,
        estoqueAtual: 0,
        quantidadeRestante: 1,
      }),
      estornarMovimentacao: jest.fn().mockResolvedValue(undefined),
    };

    const uc = new GerenciarCreditosUseCase(repoMock);

    await expect(uc.adicionarCreditoDinheiro('   ', 50)).rejects.toThrow(/nome do cliente/i);
    await expect(uc.adicionarCreditoDinheiro('Gustavo', 0)).rejects.toThrow(/maior que zero/i);
    await expect(uc.adicionarCreditoItem('Gustavo', 1, 0)).rejects.toThrow(/inteiro maior que zero/i);

    const res = await uc.resgatarCreditoItem(2, 1);
    expect(res.emitirAlertaEstoqueZerado).toBe(true);
    expect(res.mensagemAlerta).toContain('Skol 300ml');
    expect(res.quantidadeRestante).toBe(1);
  });
});
