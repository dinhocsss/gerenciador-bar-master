interface SqliteStatementLike {
  run: (...params: unknown[]) => { lastInsertRowid: number | bigint; changes: number | bigint };
  get: (...params: unknown[]) => Record<string, unknown> | undefined;
  all: (...params: unknown[]) => Record<string, unknown>[];
}

interface SqliteDatabaseSyncLike {
  exec: (sql: string) => void;
  prepare: (sql: string) => SqliteStatementLike;
  close: () => void;
}

interface NodeSqliteModule {
  DatabaseSync: new (location: string) => SqliteDatabaseSyncLike;
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { DatabaseSync } = require('node:sqlite') as NodeSqliteModule;

let mockRawDb: SqliteDatabaseSyncLike;

function mockCriarExpoSqlite(sqlite: SqliteDatabaseSyncLike) {
  return {
    execAsync: async (sql: string) => {
      sqlite.exec(sql);
    },
    runAsync: async (sql: string, params: unknown[] = []) => {
      const res = sqlite.prepare(sql).run(...params);
      return {
        lastInsertRowId: Number(res.lastInsertRowid),
        changes: Number(res.changes),
      };
    },
    getFirstAsync: async <T>(sql: string, params: unknown[] = []): Promise<T | null> => {
      const row = sqlite.prepare(sql).get(...params);
      return (row ?? null) as T | null;
    },
    getAllAsync: async <T>(sql: string, params: unknown[] = []): Promise<T[]> => {
      return sqlite.prepare(sql).all(...params) as T[];
    },
    withTransactionAsync: async (task: () => Promise<void>) => {
      sqlite.exec('BEGIN');
      try {
        await task();
        sqlite.exec('COMMIT');
      } catch (erro) {
        sqlite.exec('ROLLBACK');
        throw erro;
      }
    },
  };
}

jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: jest.fn(async () => mockCriarExpoSqlite(mockRawDb)),
}));

describe('Fechamento de conta integrado com créditos (SQLite)', () => {
  beforeEach(() => {
    jest.resetModules();
    mockRawDb = new DatabaseSync(':memory:');
  });

  afterEach(() => {
    mockRawDb.close();
  });

  function carregarDependencias() {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const dbMod = require('../database/database') as typeof import('../database/database');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { ProdutoRepository } = require('../repositories/ProdutoRepository') as typeof import('../repositories/ProdutoRepository');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { ClienteRepository } = require('../repositories/ClienteRepository') as typeof import('../repositories/ClienteRepository');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { CreditoRepository } = require('../repositories/CreditoRepository') as typeof import('../repositories/CreditoRepository');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { FinalizarContaUseCase } = require('../../domain/usecases/FinalizarContaUseCase') as typeof import('../../domain/usecases/FinalizarContaUseCase');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { GerenciarCreditosUseCase } = require('../../domain/usecases/GerenciarCreditosUseCase') as typeof import('../../domain/usecases/GerenciarCreditosUseCase');

    const produtoRepo = new ProdutoRepository();
    const clienteRepo = new ClienteRepository();
    const creditoRepo = new CreditoRepository();
    const finalizarUC = new FinalizarContaUseCase(clienteRepo);
    const creditosUC = new GerenciarCreditosUseCase(creditoRepo);

    return {
      inicializarBancoDeDados: dbMod.inicializarBancoDeDados,
      produtoRepo,
      clienteRepo,
      creditoRepo,
      finalizarUC,
      creditosUC,
    };
  }

  test('pagamento exato fecha a comanda sem gerar créditos e arquiva corretamente', async () => {
    const { inicializarBancoDeDados, produtoRepo, clienteRepo, finalizarUC, creditosUC } =
      carregarDependencias();
    await inicializarBancoDeDados();

    const skol = await produtoRepo.salvar('Skol 300ml', 5, 20, 3, 12);
    const gustavo = await clienteRepo.criarClienteComPedido('Gustavo');
    const pedidoId = gustavo.getPedido().getId();
    // 4 un. = 1 promo (12) + 1 avulsa (5) = 17, ou 4x R$5 sem promo: 4x com promo = R$ 17
    // Vamos usar 5 unidades sem promo para dar R$ 20 exatos:
    const refri = await produtoRepo.salvar('Refrigerante', 10, 10, 0, 0);
    await clienteRepo.adicionarItemEAbaixarEstoque(pedidoId, refri.getId(), 2); // R$ 20,00
    expect(skol.getId()).toBeGreaterThan(0);

    const res = await finalizarUC.fecharContaComExcedente(pedidoId, {
      valorRecebido: 20,
      modoExcedente: 'CREDITO_DINHEIRO',
    });

    expect(res.saldoQuitado).toBe(20);
    expect(res.excedente).toBe(0);
    expect(res.creditoDinheiroValor).toBe(0);
    expect(res.movimentacaoIds).toEqual([]);
    expect(await clienteRepo.listarClientesAtivos()).toHaveLength(0);

    await finalizarUC.arquivarDefinitivamente(pedidoId);
    expect(await creditosUC.listarCreditosPorCliente()).toHaveLength(0);
  });

  test('conta R$ 20 paga com R$ 50 gera R$ 30 de crédito em dinheiro e sobrevive ao arquivamento', async () => {
    const { inicializarBancoDeDados, produtoRepo, clienteRepo, finalizarUC, creditosUC } =
      carregarDependencias();
    await inicializarBancoDeDados();

    const dose = await produtoRepo.salvar('Dose', 10, 15, 0, 0);
    const gustavo = await clienteRepo.criarClienteComPedido('Gustavo');
    const pedidoId = gustavo.getPedido().getId();
    await clienteRepo.adicionarItemEAbaixarEstoque(pedidoId, dose.getId(), 2); // R$ 20,00

    const res = await finalizarUC.fecharContaComExcedente(pedidoId, {
      valorRecebido: 50,
      modoExcedente: 'CREDITO_DINHEIRO',
    });

    expect(res.saldoQuitado).toBe(20);
    expect(res.excedente).toBe(30);
    expect(res.creditoDinheiroValor).toBe(30);
    expect(res.trocoFisico).toBe(0);
    expect(res.movimentacaoIds).toHaveLength(1);

    // Arquiva definitivamente a comanda — o crédito precisa sobreviver!
    await finalizarUC.arquivarDefinitivamente(pedidoId);

    const resumos = await creditosUC.listarCreditosPorCliente();
    expect(resumos).toHaveLength(1);
    expect(resumos[0].clienteNome).toBe('Gustavo');
    expect(resumos[0].saldoDinheiro).toBe(30);
  });

  test('excedente convertido em crédito de item não baixa geladeira e trata resto em dinheiro ou troco físico', async () => {
    const { inicializarBancoDeDados, produtoRepo, clienteRepo, finalizarUC, creditosUC } =
      carregarDependencias();
    await inicializarBancoDeDados();

    const skol = await produtoRepo.salvar('Skol 300ml', 5, 20, 3, 12);
    const porcao = await produtoRepo.salvar('Porção', 20, 10, 0, 0);

    // Cenário A: conta R$ 20, paga R$ 50 -> 6x Skol (R$ 24) + resto R$ 6 em crédito de dinheiro
    const gustavo = await clienteRepo.criarClienteComPedido('Gustavo');
    const pedidoA = gustavo.getPedido().getId();
    await clienteRepo.adicionarItemEAbaixarEstoque(pedidoA, porcao.getId(), 1); // R$ 20

    const resA = await finalizarUC.fecharContaComExcedente(pedidoA, {
      valorRecebido: 50,
      modoExcedente: 'CREDITO_ITEM',
      produtoId: skol.getId(),
      quantidadeItem: 6,
      destinoResto: 'CREDITO_DINHEIRO',
    });

    expect(resA.creditoItemQuantidade).toBe(6);
    expect(resA.creditoItemProdutoNome).toBe('Skol 300ml');
    expect(resA.creditoDinheiroValor).toBe(6);
    expect(resA.trocoFisico).toBe(0);
    expect(resA.movimentacaoIds).toHaveLength(2);

    // Estoque físico da Skol na geladeira NÃO pode ter baixado!
    const skolAposA = await produtoRepo.buscarPorId(skol.getId());
    expect(skolAposA?.getQuantidadeEstoque()).toBe(20);

    await finalizarUC.arquivarDefinitivamente(pedidoA);

    const resumosA = await creditosUC.listarCreditosPorCliente();
    expect(resumosA).toHaveLength(1);
    expect(resumosA[0].totalUnidadesItens).toBe(6);
    expect(resumosA[0].saldoDinheiro).toBe(6);

    // Cenário B: conta R$ 20, paga R$ 50 -> 6x Skol (R$ 24) + resto R$ 6 como troco físico
    const pedro = await clienteRepo.criarClienteComPedido('Pedro');
    const pedidoB = pedro.getPedido().getId();
    await clienteRepo.adicionarItemEAbaixarEstoque(pedidoB, porcao.getId(), 1);

    const resB = await finalizarUC.fecharContaComExcedente(pedidoB, {
      valorRecebido: 50,
      modoExcedente: 'CREDITO_ITEM',
      produtoId: skol.getId(),
      quantidadeItem: 6,
      destinoResto: 'TROCO_FISICO',
    });

    expect(resB.creditoItemQuantidade).toBe(6);
    expect(resB.creditoDinheiroValor).toBe(0);
    expect(resB.trocoFisico).toBe(6);
    expect(resB.movimentacaoIds).toHaveLength(1);

    await finalizarUC.arquivarDefinitivamente(pedidoB);

    const resumosB = await creditosUC.listarCreditosPorCliente();
    const resumoPedro = resumosB.find((r) => r.chaveCliente === 'pedro');
    expect(resumoPedro?.totalUnidadesItens).toBe(6);
    expect(resumoPedro?.saldoDinheiro).toBe(0);
  });

  test('Desfazer dentro dos 5s reabre a comanda e estorna apenas os créditos criados naquele fechamento', async () => {
    const { inicializarBancoDeDados, produtoRepo, clienteRepo, finalizarUC, creditosUC } =
      carregarDependencias();
    await inicializarBancoDeDados();

    const skol = await produtoRepo.salvar('Skol 300ml', 5, 20, 3, 12);
    const porcao = await produtoRepo.salvar('Porção', 20, 10, 0, 0);

    // Gustavo já tinha R$ 10 de crédito em dinheiro ANTES desse fechamento
    await creditosUC.adicionarCreditoDinheiro('Gustavo', 10, 'Crédito antigo');

    const gustavo = await clienteRepo.criarClienteComPedido('Gustavo');
    const pedidoId = gustavo.getPedido().getId();
    await clienteRepo.adicionarItemEAbaixarEstoque(pedidoId, porcao.getId(), 1); // R$ 20

    const res = await finalizarUC.fecharContaComExcedente(pedidoId, {
      valorRecebido: 50,
      modoExcedente: 'CREDITO_ITEM',
      produtoId: skol.getId(),
      quantidadeItem: 6,
      destinoResto: 'CREDITO_DINHEIRO',
    });

    // Durante a janela de 5s: comanda oculta e créditos somados (10 + 6 = 16 dinheiro; 6x Skol)
    expect(await clienteRepo.listarClientesAtivos()).toHaveLength(0);
    let resumos = await creditosUC.listarCreditosPorCliente();
    expect(resumos[0].saldoDinheiro).toBe(16);
    expect(resumos[0].totalUnidadesItens).toBe(6);

    // Clica em DESFAZER dentro dos 5s
    await finalizarUC.desfazerFechamento(pedidoId, res.movimentacaoIds);

    // Comanda volta aberta e créditos retornam ao estado anterior (R$ 10 antigos preservados, 0 itens)
    const ativos = await clienteRepo.listarClientesAtivos();
    expect(ativos).toHaveLength(1);
    expect(ativos[0].getNome()).toBe('Gustavo');

    resumos = await creditosUC.listarCreditosPorCliente();
    expect(resumos[0].saldoDinheiro).toBe(10);
    expect(resumos[0].totalUnidadesItens).toBe(0);
  });

  test('falha na validação do crédito mantém a comanda aberta atomicamente (rollback completo)', async () => {
    const { inicializarBancoDeDados, produtoRepo, clienteRepo, finalizarUC, creditosUC } =
      carregarDependencias();
    await inicializarBancoDeDados();

    const skol = await produtoRepo.salvar('Skol 300ml', 5, 20, 3, 12);
    const porcao = await produtoRepo.salvar('Porção', 20, 10, 0, 0);

    const gustavo = await clienteRepo.criarClienteComPedido('Gustavo');
    const pedidoId = gustavo.getPedido().getId();
    await clienteRepo.adicionarItemEAbaixarEstoque(pedidoId, porcao.getId(), 1); // R$ 20

    // Tenta pedir 8x Skol (R$ 34) com excedente de apenas R$ 30 -> precisa falhar e NÃO fechar comanda
    await expect(
      finalizarUC.fecharContaComExcedente(pedidoId, {
        valorRecebido: 50,
        modoExcedente: 'CREDITO_ITEM',
        produtoId: skol.getId(),
        quantidadeItem: 8,
        destinoResto: 'TROCO_FISICO',
      })
    ).rejects.toThrow(/ultrapassa o excedente/i);

    const ativos = await clienteRepo.listarClientesAtivos();
    expect(ativos).toHaveLength(1);
    expect(ativos[0].getPedido().isPago()).toBe(false);
    expect(await creditosUC.listarCreditosPorCliente()).toHaveLength(0);
  });
});
