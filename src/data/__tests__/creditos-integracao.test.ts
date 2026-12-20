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

describe('Créditos de Clientes (integração real SQLite v6 -> v7)', () => {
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
    const { GerenciarCreditosUseCase } = require('../../domain/usecases/GerenciarCreditosUseCase') as typeof import('../../domain/usecases/GerenciarCreditosUseCase');

    const produtoRepo = new ProdutoRepository();
    const clienteRepo = new ClienteRepository();
    const creditoRepo = new CreditoRepository();
    const creditosUC = new GerenciarCreditosUseCase(creditoRepo);

    return {
      inicializarBancoDeDados: dbMod.inicializarBancoDeDados,
      produtoRepo,
      clienteRepo,
      creditoRepo,
      creditosUC,
    };
  }

  test('crédito em dinheiro: abate comanda, sobrevive ao arquivamento e estorno devolve saldo', async () => {
    const { inicializarBancoDeDados, produtoRepo, clienteRepo, creditosUC } =
      carregarDependencias();
    await inicializarBancoDeDados();

    const cerveja = await produtoRepo.salvar('Heineken', 15, 20, 0, 0, 5);

    // Gustavo deixa R$ 50,00 de crédito
    await creditosUC.adicionarCreditoDinheiro('Gustavo', 50, 'Adiantamento');

    // Abre comanda de Gustavo e consome R$ 30,00 (2 cervejas)
    const comanda1 = await clienteRepo.criarClienteComPedido('  gustavo ');
    await clienteRepo.adicionarItemEAbaixarEstoque(comanda1.getPedido().getId(), cerveja.getId(), 2);

    const creditosAntes = await creditosUC.listarCreditosPorCliente();
    expect(creditosAntes).toHaveLength(1);
    const credDinheiroId = creditosAntes[0].creditoDinheiro!.getId();

    // Usa R$ 30,00 do crédito na comanda
    const uso = await creditosUC.usarCreditoDinheiroNaComanda(
      comanda1.getPedido().getId(),
      credDinheiroId,
      30
    );
    expect(uso.saldoCreditoRestante).toBe(20);

    const comanda1Atualizada = await clienteRepo.buscarPorId(comanda1.getId());
    expect(comanda1Atualizada?.getSaldoRestante()).toBe(0);

    // Arquiva definitivamente a comanda (DELETE FROM pedidos com CASCADE em clientes)
    await clienteRepo.removerPedidoDefinitivamente(comanda1.getPedido().getId());

    // Crédito restante de R$ 20,00 SOBREVIVE ao arquivamento
    const creditosPosArquivamento = await creditosUC.listarCreditosPorCliente();
    expect(creditosPosArquivamento[0].saldoDinheiro).toBe(20);

    // Nova comanda de R$ 35,00 (2 cervejas + água de R$ 5) -> usa os R$ 20,00 -> sobra R$ 15,00 em aberto
    const agua = await produtoRepo.salvar('Água', 5, 10);
    const comanda2 = await clienteRepo.criarClienteComPedido('Gustavo');
    await clienteRepo.adicionarItemEAbaixarEstoque(comanda2.getPedido().getId(), cerveja.getId(), 2);
    await clienteRepo.adicionarItemEAbaixarEstoque(comanda2.getPedido().getId(), agua.getId(), 1);

    const uso2 = await creditosUC.usarCreditoDinheiroNaComanda(
      comanda2.getPedido().getId(),
      credDinheiroId,
      20
    );
    expect(uso2.saldoCreditoRestante).toBe(0);

    const comanda2AposCredito = await clienteRepo.buscarPorId(comanda2.getId());
    expect(comanda2AposCredito?.getSaldoRestante()).toBe(15);

    // Estornar o pagamento parcial na comanda devolve automaticamente os R$ 20,00 ao crédito
    await clienteRepo.estornarPagamentoParcial(uso2.pagamentoParcialId);
    const creditosPosEstorno = await creditosUC.listarCreditosPorCliente();
    expect(creditosPosEstorno[0].saldoDinheiro).toBe(20);

    const comanda2PosEstorno = await clienteRepo.buscarPorId(comanda2.getId());
    expect(comanda2PosEstorno?.getSaldoRestante()).toBe(35);
  });

  test('crédito em item via comanda (promoção de 3): devolve 2 pra geladeira, mantém R$ 12 na comanda, sobrevive ao arquivamento e baixa no resgate', async () => {
    const { inicializarBancoDeDados, produtoRepo, clienteRepo, creditosUC } =
      carregarDependencias();
    await inicializarBancoDeDados();

    const skol = await produtoRepo.salvar('Skol 300ml', 5, 10, 3, 12, 3);
    const comanda = await clienteRepo.criarClienteComPedido('João');

    // Lança 3 unidades da promoção (R$ 12,00) -> estoque 10 -> 7
    await clienteRepo.adicionarItemEAbaixarEstoque(comanda.getPedido().getId(), skol.getId(), 3);
    expect((await produtoRepo.buscarPorId(skol.getId()))?.getQuantidadeEstoque()).toBe(7);

    const comandaComItem = await clienteRepo.buscarPorId(comanda.getId());
    const itemId = comandaComItem!.getPedido().getItens()[0].getId();

    // Cliente bebe 1 hoje e guarda 2 como crédito -> comanda continua R$ 12,00 e estoque volta 7 -> 9
    const conv = await creditosUC.converterItemComandaEmCredito(
      comanda.getPedido().getId(),
      itemId,
      2
    );
    expect(conv.quantidadeDisponivel).toBe(2);
    expect(conv.estoqueDevolvido).toBe(2);
    expect((await produtoRepo.buscarPorId(skol.getId()))?.getQuantidadeEstoque()).toBe(9);
    expect((await clienteRepo.buscarPorId(comanda.getId()))?.getSaldoRestante()).toBe(12);

    // Fecha e arquiva a comanda do dia -> crédito de 2 Skol sobrevive
    await clienteRepo.removerPedidoDefinitivamente(comanda.getPedido().getId());

    const resumos = await creditosUC.listarCreditosPorCliente();
    expect(resumos[0].totalUnidadesItens).toBe(2);
    const credItemId = resumos[0].creditosItens[0].getId();

    // Outro dia: cliente resgata 1 unidade -> estoque 9 -> 8, crédito 2 -> 1
    const resgate = await creditosUC.resgatarCreditoItem(credItemId, 1);
    expect(resgate.quantidadeRestante).toBe(1);
    expect((await produtoRepo.buscarPorId(skol.getId()))?.getQuantidadeEstoque()).toBe(8);

    // Estorna o resgate errado -> estoque 8 -> 9, crédito 1 -> 2
    const resumosComMov = await creditosUC.listarCreditosPorCliente();
    const movResgate = resumosComMov[0].movimentacoes.find(
      (m) => m.getTipoMovimentacao() === 'RESGATE_ITEM' && !m.isEstornada()
    );
    expect(movResgate).toBeDefined();

    await creditosUC.estornarMovimentacao(movResgate!.getId());
    expect((await produtoRepo.buscarPorId(skol.getId()))?.getQuantidadeEstoque()).toBe(9);
    expect((await creditosUC.listarCreditosPorCliente())[0].totalUnidadesItens).toBe(2);
  });

  test('adição avulsa de item não mexe na geladeira e estorno de resgate com estoque 0 não infla estoque', async () => {
    const { inicializarBancoDeDados, produtoRepo, creditosUC } = carregarDependencias();
    await inicializarBancoDeDados();

    const skol = await produtoRepo.salvar('Skol 300ml', 5, 0, 3, 12);

    // Adiciona 2 unidades de crédito avulso -> estoque continua 0
    await creditosUC.adicionarCreditoItem('Pedro', skol.getId(), 2);
    expect((await produtoRepo.buscarPorId(skol.getId()))?.getQuantidadeEstoque()).toBe(0);

    const credItemId = (await creditosUC.listarCreditosPorCliente())[0].creditosItens[0].getId();

    // Resgata 1 com estoque 0 -> estoque continua 0 (estoque_movimentado = 0)
    await creditosUC.resgatarCreditoItem(credItemId, 1);
    expect((await produtoRepo.buscarPorId(skol.getId()))?.getQuantidadeEstoque()).toBe(0);

    // Estorna o resgate -> crédito volta para 2 e estoque DEVE continuar 0 (nunca vira 1!)
    const movResgate = (await creditosUC.listarCreditosPorCliente())[0].movimentacoes.find(
      (m) => m.getTipoMovimentacao() === 'RESGATE_ITEM'
    );
    await creditosUC.estornarMovimentacao(movResgate!.getId());

    expect((await produtoRepo.buscarPorId(skol.getId()))?.getQuantidadeEstoque()).toBe(0);
    expect((await creditosUC.listarCreditosPorCliente())[0].totalUnidadesItens).toBe(2);
  });

  test('migração incremental v6 -> v7 preserva produtos e comandas existentes', async () => {
    mockRawDb.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE produtos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nome TEXT NOT NULL,
        preco REAL NOT NULL,
        quantidade_estoque INTEGER NOT NULL DEFAULT 0,
        qtd_promocao INTEGER NOT NULL DEFAULT 0,
        preco_promocao REAL NOT NULL DEFAULT 0,
        estoque_minimo INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE pedidos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        data TEXT NOT NULL,
        status_pagamento INTEGER NOT NULL DEFAULT 0,
        derrotas_purrinha INTEGER NOT NULL DEFAULT 0,
        total_purrinha REAL NOT NULL DEFAULT 0,
        pendurado INTEGER NOT NULL DEFAULT 0,
        data_pendurado TEXT NULL
      );
      CREATE TABLE clientes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nome TEXT NOT NULL,
        pedido_id INTEGER NOT NULL UNIQUE,
        FOREIGN KEY (pedido_id) REFERENCES pedidos (id) ON DELETE CASCADE
      );
      CREATE TABLE itens_pedido (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        pedido_id INTEGER NOT NULL,
        produto_id INTEGER NOT NULL,
        quantidade INTEGER NOT NULL,
        FOREIGN KEY (pedido_id) REFERENCES pedidos (id) ON DELETE CASCADE,
        FOREIGN KEY (produto_id) REFERENCES produtos (id) ON DELETE RESTRICT
      );
      CREATE TABLE rodadas_purrinha (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        pedido_id INTEGER NULL,
        cliente_nome TEXT NOT NULL,
        produto_id INTEGER NULL,
        produto_nome TEXT NOT NULL,
        quantidade INTEGER NOT NULL,
        valor_registrado REAL NOT NULL,
        pago INTEGER NOT NULL DEFAULT 0,
        data TEXT NOT NULL,
        estoque_baixado INTEGER NULL,
        FOREIGN KEY (pedido_id) REFERENCES pedidos (id) ON DELETE SET NULL,
        FOREIGN KEY (produto_id) REFERENCES produtos (id) ON DELETE SET NULL
      );
      CREATE TABLE pagamentos_parciais (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        pedido_id INTEGER NOT NULL,
        valor REAL NOT NULL,
        data TEXT NOT NULL,
        FOREIGN KEY (pedido_id) REFERENCES pedidos (id) ON DELETE CASCADE
      );

      INSERT INTO produtos (id, nome, preco, quantidade_estoque, estoque_minimo)
      VALUES (1, 'Original 600ml', 12, 18, 6);

      PRAGMA user_version = 6;
    `);

    const { inicializarBancoDeDados, produtoRepo, creditosUC } = carregarDependencias();
    await inicializarBancoDeDados();

    const versao = mockRawDb.prepare('PRAGMA user_version').get() as { user_version: number };
    expect(versao.user_version).toBe(7);

    const original = await produtoRepo.buscarPorId(1);
    expect(original?.getNome()).toBe('Original 600ml');
    expect(original?.getEstoqueMinimo()).toBe(6);

    await creditosUC.adicionarCreditoDinheiro('Carlos', 40);
    const resumos = await creditosUC.listarCreditosPorCliente();
    expect(resumos).toHaveLength(1);
    expect(resumos[0].saldoDinheiro).toBe(40);
  });
});
