import * as SQLite from 'expo-sqlite';
import { arredondarMoeda } from '../../domain/utils/moeda';

const NOME_BANCO = 'gerenciador_bar.db';
const VERSAO_SCHEMA_ATUAL = 7;

let conexaoPromise: Promise<SQLite.SQLiteDatabase> | null = null;
let filaTransacoes: Promise<unknown> = Promise.resolve();

export const getDatabaseConnection = async (): Promise<SQLite.SQLiteDatabase> => {
  if (!conexaoPromise) {
    conexaoPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(NOME_BANCO);
      await db.execAsync('PRAGMA foreign_keys = ON;');
      await db.execAsync('PRAGMA journal_mode = WAL;');
      return db;
    })().catch((erro) => {
      conexaoPromise = null;
      throw erro;
    });
  }

  return await conexaoPromise;
};

/**
 * Serializa transações na conexão singleton para evitar entrelaçamento de
 * operações assíncronas no expo-sqlite mantendo PRAGMA foreign_keys = ON.
 */
export const executarEmTransacao = async <T>(
  operacao: (db: SQLite.SQLiteDatabase) => Promise<T>
): Promise<T> => {
  const proxima = filaTransacoes.then(async () => {
    const db = await getDatabaseConnection();
    let resultado!: T;
    await db.withTransactionAsync(async () => {
      resultado = await operacao(db);
    });
    return resultado;
  });

  // Mantém a fila saudável mesmo se uma transação falhar
  filaTransacoes = proxima.then(
    () => undefined,
    () => undefined
  );

  return await proxima;
};

interface PedidoLegadoPurrinhaRow {
  pedido_id: number;
  cliente_nome: string;
  data: string;
  derrotas_purrinha: number;
  total_purrinha: number;
  status_pagamento: number;
}

interface RodadaPendenteOrfaRow {
  id: number;
  quantidade: number;
  valor_registrado: number;
  produto_preco: number | null;
  produto_qtd_promo: number | null;
  produto_preco_promo: number | null;
}

export const inicializarBancoDeDados = async (): Promise<void> => {
  const db = await getDatabaseConnection();

  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS produtos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL,
      preco REAL NOT NULL,
      quantidade_estoque INTEGER NOT NULL DEFAULT 0,
      qtd_promocao INTEGER NOT NULL DEFAULT 0,
      preco_promocao REAL NOT NULL DEFAULT 0,
      estoque_minimo INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS pedidos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      data TEXT NOT NULL,
      status_pagamento INTEGER NOT NULL DEFAULT 0,
      derrotas_purrinha INTEGER NOT NULL DEFAULT 0,
      total_purrinha REAL NOT NULL DEFAULT 0,
      pendurado INTEGER NOT NULL DEFAULT 0,
      data_pendurado TEXT NULL
    );

    CREATE TABLE IF NOT EXISTS clientes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nome TEXT NOT NULL,
      pedido_id INTEGER NOT NULL UNIQUE,
      FOREIGN KEY (pedido_id) REFERENCES pedidos (id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS itens_pedido (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pedido_id INTEGER NOT NULL,
      produto_id INTEGER NOT NULL,
      quantidade INTEGER NOT NULL,
      estoque_baixado INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (pedido_id) REFERENCES pedidos (id) ON DELETE CASCADE,
      FOREIGN KEY (produto_id) REFERENCES produtos (id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS rodadas_purrinha (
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

    CREATE TABLE IF NOT EXISTS pagamentos_parciais (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pedido_id INTEGER NOT NULL,
      valor REAL NOT NULL,
      data TEXT NOT NULL,
      FOREIGN KEY (pedido_id) REFERENCES pedidos (id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS creditos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chave_cliente TEXT NOT NULL,
      cliente_nome TEXT NOT NULL,
      tipo TEXT NOT NULL CHECK (tipo IN ('DINHEIRO', 'ITEM')),
      saldo_valor REAL NOT NULL DEFAULT 0,
      produto_id INTEGER NULL,
      produto_nome TEXT NULL,
      quantidade_disponivel INTEGER NOT NULL DEFAULT 0,
      criado_em TEXT NOT NULL,
      atualizado_em TEXT NOT NULL,
      FOREIGN KEY (produto_id) REFERENCES produtos (id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS movimentacoes_credito (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      credito_id INTEGER NOT NULL,
      tipo_movimentacao TEXT NOT NULL,
      valor REAL NOT NULL DEFAULT 0,
      quantidade INTEGER NOT NULL DEFAULT 0,
      estoque_movimentado INTEGER NOT NULL DEFAULT 0,
      pedido_id INTEGER NULL,
      item_pedido_id INTEGER NULL,
      pagamento_parcial_id INTEGER NULL,
      observacao TEXT NULL,
      estornada INTEGER NOT NULL DEFAULT 0,
      data TEXT NOT NULL,
      FOREIGN KEY (credito_id) REFERENCES creditos (id) ON DELETE CASCADE,
      FOREIGN KEY (pedido_id) REFERENCES pedidos (id) ON DELETE SET NULL,
      FOREIGN KEY (item_pedido_id) REFERENCES itens_pedido (id) ON DELETE SET NULL,
      FOREIGN KEY (pagamento_parcial_id) REFERENCES pagamentos_parciais (id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_itens_pedido_pedido_id ON itens_pedido (pedido_id);
    CREATE INDEX IF NOT EXISTS idx_rodadas_purrinha_pedido_id ON rodadas_purrinha (pedido_id);
    CREATE INDEX IF NOT EXISTS idx_rodadas_purrinha_pago ON rodadas_purrinha (pago);
    CREATE INDEX IF NOT EXISTS idx_pagamentos_parciais_pedido_id ON pagamentos_parciais (pedido_id);
    CREATE INDEX IF NOT EXISTS idx_creditos_chave_cliente ON creditos (chave_cliente);
    CREATE INDEX IF NOT EXISTS idx_movimentacoes_credito_credito_id ON movimentacoes_credito (credito_id);
    CREATE INDEX IF NOT EXISTS idx_movimentacoes_credito_pagamento_parcial_id ON movimentacoes_credito (pagamento_parcial_id);
  `);

  const versaoRow = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version;');
  let versaoAtual = versaoRow?.user_version ?? 0;

  if (versaoAtual < 2) {
    // Garante colunas legadas em bancos muito antigos antes de migrar
    const colunasProdutos = await db.getAllAsync<{ name: string }>('PRAGMA table_info(produtos);');
    const nomesProdutos = new Set(colunasProdutos.map((c) => c.name));
    if (!nomesProdutos.has('qtd_promocao')) {
      await db.execAsync('ALTER TABLE produtos ADD COLUMN qtd_promocao INTEGER NOT NULL DEFAULT 0;');
    }
    if (!nomesProdutos.has('preco_promocao')) {
      await db.execAsync('ALTER TABLE produtos ADD COLUMN preco_promocao REAL NOT NULL DEFAULT 0;');
    }

    const colunasPedidos = await db.getAllAsync<{ name: string }>('PRAGMA table_info(pedidos);');
    const nomesPedidos = new Set(colunasPedidos.map((c) => c.name));
    if (!nomesPedidos.has('derrotas_purrinha')) {
      await db.execAsync('ALTER TABLE pedidos ADD COLUMN derrotas_purrinha INTEGER NOT NULL DEFAULT 0;');
    }
    if (!nomesPedidos.has('total_purrinha')) {
      await db.execAsync('ALTER TABLE pedidos ADD COLUMN total_purrinha REAL NOT NULL DEFAULT 0;');
    }

    // Migra derrotas antigas (guardadas apenas em pedidos) para rodadas_purrinha
    await executarEmTransacao(async (txn) => {
      const pedidosLegados = await txn.getAllAsync<PedidoLegadoPurrinhaRow>(`
        SELECT
          p.id AS pedido_id,
          c.nome AS cliente_nome,
          p.data AS data,
          p.derrotas_purrinha AS derrotas_purrinha,
          p.total_purrinha AS total_purrinha,
          p.status_pagamento AS status_pagamento
        FROM pedidos p
        INNER JOIN clientes c ON c.pedido_id = p.id
        WHERE p.derrotas_purrinha > 0
          AND NOT EXISTS (
            SELECT 1 FROM rodadas_purrinha rp WHERE rp.pedido_id = p.id
          )
      `);

      for (const legado of pedidosLegados) {
        const qtdDerrotas = legado.derrotas_purrinha;
        const valorUnitario =
          qtdDerrotas > 0 ? arredondarMoeda(legado.total_purrinha / qtdDerrotas) : 0;

        for (let i = 0; i < qtdDerrotas; i++) {
          await txn.runAsync(
            `INSERT INTO rodadas_purrinha
              (pedido_id, cliente_nome, produto_id, produto_nome, quantidade, valor_registrado, pago, data)
             VALUES (?, ?, NULL, ?, 3, ?, 1, ?)`,
            [
              legado.status_pagamento === 1 ? null : legado.pedido_id,
              legado.cliente_nome,
              'Combo Purrinha (histórico)',
              valorUnitario,
              legado.data,
            ]
          );
        }
      }

      await txn.execAsync('PRAGMA user_version = 2;');
    });

    versaoAtual = 2;
  }

  if (versaoAtual < 3) {
    // Migração incremental v2 -> v3: tabela pagamentos_parciais já garantida por CREATE TABLE IF NOT EXISTS
    await db.execAsync('PRAGMA user_version = 3;');
    versaoAtual = 3;
  }

  if (versaoAtual < 4) {
    // Migração incremental v3 -> v4: colunas de marcação explícita "Pagar depois"
    const colunasPedidos = await db.getAllAsync<{ name: string }>('PRAGMA table_info(pedidos);');
    const nomesPedidos = new Set(colunasPedidos.map((c) => c.name));
    if (!nomesPedidos.has('pendurado')) {
      await db.execAsync('ALTER TABLE pedidos ADD COLUMN pendurado INTEGER NOT NULL DEFAULT 0;');
    }
    if (!nomesPedidos.has('data_pendurado')) {
      await db.execAsync('ALTER TABLE pedidos ADD COLUMN data_pendurado TEXT NULL;');
    }

    await db.execAsync('PRAGMA user_version = 4;');
    versaoAtual = 4;
  }

  if (versaoAtual < 5) {
    // Migração incremental v4 -> v5: registra quanto realmente foi baixado do estoque na Purrinha
    const colunasRodadas = await db.getAllAsync<{ name: string }>(
      'PRAGMA table_info(rodadas_purrinha);'
    );
    const nomesRodadas = new Set(colunasRodadas.map((c) => c.name));
    if (!nomesRodadas.has('estoque_baixado')) {
      await db.execAsync('ALTER TABLE rodadas_purrinha ADD COLUMN estoque_baixado INTEGER NULL;');
    }

    await db.execAsync('PRAGMA user_version = 5;');
    versaoAtual = 5;
  }

  if (versaoAtual < 6) {
    // Migração incremental v5 -> v6: estoque mínimo configurável para aviso de reposição
    const colunasProdutos = await db.getAllAsync<{ name: string }>('PRAGMA table_info(produtos);');
    const nomesProdutos = new Set(colunasProdutos.map((c) => c.name));
    if (!nomesProdutos.has('estoque_minimo')) {
      await db.execAsync(
        'ALTER TABLE produtos ADD COLUMN estoque_minimo INTEGER NOT NULL DEFAULT 0;'
      );
    }

    await db.execAsync('PRAGMA user_version = 6;');
    versaoAtual = 6;
  }

  if (versaoAtual < VERSAO_SCHEMA_ATUAL) {
    // Migração incremental v6 -> v7: tabelas de crédito/movimentações + estoque_baixado em itens_pedido
    const colunasItens = await db.getAllAsync<{ name: string }>('PRAGMA table_info(itens_pedido);');
    const nomesItens = new Set(colunasItens.map((c) => c.name));
    if (!nomesItens.has('estoque_baixado')) {
      await db.execAsync(
        'ALTER TABLE itens_pedido ADD COLUMN estoque_baixado INTEGER NOT NULL DEFAULT 0;'
      );
    }

    await db.execAsync(`PRAGMA user_version = ${VERSAO_SCHEMA_ATUAL};`);
  }

  // Finaliza pedidos que ficaram pendentes de arquivamento após fechamento abrupto,
  // preservando o histórico do placar da Purrinha.
  await executarEmTransacao(async (txn) => {
    const rodadasOrfas = await txn.getAllAsync<RodadaPendenteOrfaRow>(`
      SELECT
        rp.id,
        rp.quantidade,
        rp.valor_registrado,
        pr.preco AS produto_preco,
        pr.qtd_promocao AS produto_qtd_promo,
        pr.preco_promocao AS produto_preco_promo
      FROM rodadas_purrinha rp
      INNER JOIN pedidos p ON rp.pedido_id = p.id
      LEFT JOIN produtos pr ON rp.produto_id = pr.id
      WHERE p.status_pagamento = 1 AND rp.pago = 0
    `);

    for (const row of rodadasOrfas) {
      let valorFinal = row.valor_registrado;
      if (
        row.produto_qtd_promo &&
        row.produto_qtd_promo > 1 &&
        row.produto_preco_promo &&
        row.produto_preco_promo > 0
      ) {
        valorFinal = arredondarMoeda(row.produto_preco_promo);
      } else if (row.produto_preco !== null) {
        valorFinal = arredondarMoeda(row.quantidade * row.produto_preco);
      }

      await txn.runAsync(
        'UPDATE rodadas_purrinha SET pago = 1, valor_registrado = ?, pedido_id = NULL WHERE id = ?',
        [valorFinal, row.id]
      );
    }

    await txn.runAsync(
      `UPDATE rodadas_purrinha
       SET pedido_id = NULL
       WHERE pedido_id IN (SELECT id FROM pedidos WHERE status_pagamento = 1)`
    );

    await txn.runAsync('DELETE FROM pedidos WHERE status_pagamento = 1');
  });
};
