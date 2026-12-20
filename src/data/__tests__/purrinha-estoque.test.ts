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

describe('Purrinha + Estoque (integração real SQLite)', () => {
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
    const { AdicionarProdutoClienteUseCase } = require('../../domain/usecases/AdicionarProdutoClienteUseCase') as typeof import('../../domain/usecases/AdicionarProdutoClienteUseCase');

    const produtoRepo = new ProdutoRepository();
    const clienteRepo = new ClienteRepository();
    const adicionarProdutoUC = new AdicionarProdutoClienteUseCase(clienteRepo, produtoRepo);

    return {
      inicializarBancoDeDados: dbMod.inicializarBancoDeDados,
      produtoRepo,
      clienteRepo,
      adicionarProdutoUC,
    };
  }

  test('estoque 0 -> lança purrinha (3) -> desfaz -> estoque deve continuar 0', async () => {
    const { inicializarBancoDeDados, produtoRepo, clienteRepo, adicionarProdutoUC } =
      await carregarDependencias();

    await inicializarBancoDeDados();

    const skol = await produtoRepo.salvar('Skol 300ml', 5, 0, 3, 12);
    const cliente = await clienteRepo.criarClienteComPedido('João');

    await adicionarProdutoUC.registrarDerrotaPurrinha(cliente.getPedido().getId(), skol);

    const skolAposLancar = await produtoRepo.buscarPorId(skol.getId());
    expect(skolAposLancar?.getQuantidadeEstoque()).toBe(0);

    const clienteAposLancar = await clienteRepo.buscarPorId(cliente.getId());
    const rodadas = clienteAposLancar?.getPedido().getRodadasPurrinhaPendentes() ?? [];
    expect(rodadas).toHaveLength(1);
    expect(clienteAposLancar?.getSaldoRestante()).toBe(12);

    // Desfaz/estorna a purrinha
    await adicionarProdutoUC.estornarRodadaPurrinha(rodadas[0].getId());

    const skolAposDesfazer = await produtoRepo.buscarPorId(skol.getId());
    expect(skolAposDesfazer?.getQuantidadeEstoque()).toBe(0);

    const clienteAposDesfazer = await clienteRepo.buscarPorId(cliente.getId());
    expect(clienteAposDesfazer?.getSaldoRestante()).toBe(0);
    expect(clienteAposDesfazer?.getPedido().getRodadasPurrinha()).toHaveLength(0);
  });

  test('estoque 2 -> lança purrinha (3) -> desfaz -> estoque deve voltar exatamente para 2', async () => {
    const { inicializarBancoDeDados, produtoRepo, clienteRepo, adicionarProdutoUC } =
      await carregarDependencias();

    await inicializarBancoDeDados();

    const skol = await produtoRepo.salvar('Skol 300ml', 5, 2, 3, 12);
    const cliente = await clienteRepo.criarClienteComPedido('Maria');

    const resultado = await adicionarProdutoUC.registrarDerrotaPurrinha(
      cliente.getPedido().getId(),
      skol
    );
    expect(resultado.emitirAlertaEstoqueZerado).toBe(true);

    const skolAposLancar = await produtoRepo.buscarPorId(skol.getId());
    expect(skolAposLancar?.getQuantidadeEstoque()).toBe(0);

    const clienteAposLancar = await clienteRepo.buscarPorId(cliente.getId());
    const rodada = clienteAposLancar!.getPedido().getRodadasPurrinhaPendentes()[0];

    await adicionarProdutoUC.estornarRodadaPurrinha(rodada.getId());

    const skolAposDesfazer = await produtoRepo.buscarPorId(skol.getId());
    expect(skolAposDesfazer?.getQuantidadeEstoque()).toBe(2);
  });

  test('estoque 10 -> lança purrinha (3) -> estoque 7 -> desfaz -> estoque volta para 10', async () => {
    const { inicializarBancoDeDados, produtoRepo, clienteRepo, adicionarProdutoUC } =
      await carregarDependencias();

    await inicializarBancoDeDados();

    const skol = await produtoRepo.salvar('Skol 300ml', 5, 10, 3, 12);
    const cliente = await clienteRepo.criarClienteComPedido('Carlos');

    await adicionarProdutoUC.registrarDerrotaPurrinha(cliente.getPedido().getId(), skol);
    expect((await produtoRepo.buscarPorId(skol.getId()))?.getQuantidadeEstoque()).toBe(7);

    const clienteAposLancar = await clienteRepo.buscarPorId(cliente.getId());
    const rodada = clienteAposLancar!.getPedido().getRodadasPurrinhaPendentes()[0];

    await adicionarProdutoUC.estornarRodadaPurrinha(rodada.getId());
    expect((await produtoRepo.buscarPorId(skol.getId()))?.getQuantidadeEstoque()).toBe(10);
  });

  test('migração incremental v4 -> v5 preserva dados existentes e trata 0 sem cair no fallback', async () => {
    // Simula banco existente na versão 4 (sem coluna estoque_baixado em rodadas_purrinha)
    mockRawDb.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE produtos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nome TEXT NOT NULL,
        preco REAL NOT NULL,
        quantidade_estoque INTEGER NOT NULL DEFAULT 0,
        qtd_promocao INTEGER NOT NULL DEFAULT 0,
        preco_promocao REAL NOT NULL DEFAULT 0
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

      INSERT INTO produtos (id, nome, preco, quantidade_estoque, qtd_promocao, preco_promocao)
      VALUES (1, 'Skol 300ml', 5, 0, 3, 12);

      INSERT INTO pedidos (id, data, status_pagamento, pendurado, data_pendurado)
      VALUES (1, '2026-12-07T18:00:00.000Z', 0, 0, NULL);

      INSERT INTO clientes (id, nome, pedido_id)
      VALUES (1, 'Pedro', 1);

      PRAGMA user_version = 4;
    `);

    const { inicializarBancoDeDados, produtoRepo, clienteRepo, adicionarProdutoUC } =
      await carregarDependencias();

    await inicializarBancoDeDados();

    // Verifica preservação dos dados e upgrade para user_version = 6
    const versao = mockRawDb.prepare('PRAGMA user_version').get() as { user_version: number };
    expect(versao.user_version).toBe(7);

    const skol = await produtoRepo.buscarPorId(1);
    expect(skol?.getNome()).toBe('Skol 300ml');
    expect(skol?.getQuantidadeEstoque()).toBe(0);
    expect(skol?.getEstoqueMinimo()).toBe(0);
    expect(skol?.precisaReposicao()).toBe(false);

    const pedro = await clienteRepo.buscarPorId(1);
    expect(pedro?.getNome()).toBe('Pedro');

    // Novo lançamento após migração grava estoque_baixado = 0 e estorno mantém estoque em 0
    await adicionarProdutoUC.registrarDerrotaPurrinha(1, skol!);
    const pedroAtualizado = await clienteRepo.buscarPorId(1);
    const rodada = pedroAtualizado!.getPedido().getRodadasPurrinhaPendentes()[0];
    expect(rodada.getEstoqueBaixado()).toBe(0);

    await adicionarProdutoUC.estornarRodadaPurrinha(rodada.getId());
    expect((await produtoRepo.buscarPorId(1))?.getQuantidadeEstoque()).toBe(0);
  });

  test('migração incremental v5 -> v6 adiciona estoque_minimo com default 0 e persiste valor configurado', async () => {
    // Simula banco existente na versão 5 (com estoque_baixado, sem estoque_minimo)
    mockRawDb.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE produtos (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nome TEXT NOT NULL,
        preco REAL NOT NULL,
        quantidade_estoque INTEGER NOT NULL DEFAULT 0,
        qtd_promocao INTEGER NOT NULL DEFAULT 0,
        preco_promocao REAL NOT NULL DEFAULT 0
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

      INSERT INTO produtos (id, nome, preco, quantidade_estoque, qtd_promocao, preco_promocao)
      VALUES (1, 'Heineken 600ml', 14, 5, 0, 0);

      PRAGMA user_version = 5;
    `);

    const { inicializarBancoDeDados, produtoRepo } = await carregarDependencias();
    await inicializarBancoDeDados();

    const versao = mockRawDb.prepare('PRAGMA user_version').get() as { user_version: number };
    expect(versao.user_version).toBe(7);

    const existente = await produtoRepo.buscarPorId(1);
    expect(existente?.getNome()).toBe('Heineken 600ml');
    expect(existente?.getEstoqueMinimo()).toBe(0);
    expect(existente?.precisaReposicao()).toBe(false);

    const novo = await produtoRepo.salvar('Brahma 300ml', 5, 8, 3, 12, 10);
    expect(novo.getEstoqueMinimo()).toBe(10);
    expect(novo.precisaReposicao()).toBe(true);

    const recarregado = await produtoRepo.buscarPorId(novo.getId());
    expect(recarregado?.getEstoqueMinimo()).toBe(10);
    expect(recarregado?.precisaReposicao()).toBe(true);
  });
});
