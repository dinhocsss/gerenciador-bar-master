import * as SQLite from 'expo-sqlite';
import { executarEmTransacao, getDatabaseConnection } from '../database/database';
import { Cliente } from '../../domain/entities/Cliente';
import { Pedido } from '../../domain/entities/Pedido';
import { ItemPedido } from '../../domain/entities/ItemPedido';
import { Produto } from '../../domain/entities/Produto';
import { RodadaPurrinha } from '../../domain/entities/RodadaPurrinha';

interface ClientePedidoRow {
  cliente_id: number;
  cliente_nome: string;
  pedido_id: number;
  pedido_data: string;
  pedido_status_pagamento: number;
}

interface ItemProdutoRow {
  item_id: number;
  pedido_id: number;
  item_quantidade: number;
  produto_id: number;
  produto_nome: string;
  produto_preco: number;
  produto_estoque: number;
  produto_qtd_promo: number;
  produto_preco_promo: number;
}

interface RodadaPurrinhaRow {
  rodada_id: number;
  pedido_id: number | null;
  cliente_nome: string;
  produto_id: number | null;
  rodada_produto_nome: string;
  quantidade: number;
  valor_registrado: number;
  pago: number;
  data: string;
  produto_atual_id: number | null;
  produto_atual_nome: string | null;
  produto_atual_preco: number | null;
  produto_atual_estoque: number | null;
  produto_atual_qtd_promo: number | null;
  produto_atual_preco_promo: number | null;
}

interface ProdutoRow {
  id: number;
  nome: string;
  preco: number;
  quantidade_estoque: number;
  qtd_promocao: number;
  preco_promocao: number;
}

export interface ResultadoMovimentacaoEstoque {
  produtoNome: string;
  estoqueAnterior: number;
  estoqueAtual: number;
}

export class ClienteRepository {
  private mapRowToItemPedido(row: ItemProdutoRow): ItemPedido {
    const produto = new Produto(
      row.produto_id,
      row.produto_nome,
      row.produto_preco,
      row.produto_estoque,
      row.produto_qtd_promo || 0,
      row.produto_preco_promo || 0
    );
    return new ItemPedido(row.item_id, row.item_quantidade, produto);
  }

  private mapRowToRodadaPurrinha(row: RodadaPurrinhaRow): RodadaPurrinha {
    const produtoAtual =
      row.produto_atual_id !== null &&
      row.produto_atual_nome !== null &&
      row.produto_atual_preco !== null &&
      row.produto_atual_estoque !== null
        ? new Produto(
            row.produto_atual_id,
            row.produto_atual_nome,
            row.produto_atual_preco,
            row.produto_atual_estoque,
            row.produto_atual_qtd_promo || 0,
            row.produto_atual_preco_promo || 0
          )
        : null;

    return new RodadaPurrinha(
      row.rodada_id,
      row.pedido_id,
      row.cliente_nome,
      row.produto_id,
      row.rodada_produto_nome,
      row.quantidade,
      row.valor_registrado,
      row.pago === 1,
      new Date(row.data),
      produtoAtual
    );
  }

  public async criarClienteComPedido(nomeCliente: string): Promise<Cliente> {
    const nomeLimpo = nomeCliente.trim();
    const dataAtual = new Date();

    const { novoPedidoId, novoClienteId } = await executarEmTransacao(async (db) => {
      const resultadoPedido = await db.runAsync(
        'INSERT INTO pedidos (data, status_pagamento, derrotas_purrinha, total_purrinha) VALUES (?, 0, 0, 0)',
        [dataAtual.toISOString()]
      );
      const pedidoId = resultadoPedido.lastInsertRowId;

      const resultadoCliente = await db.runAsync(
        'INSERT INTO clientes (nome, pedido_id) VALUES (?, ?)',
        [nomeLimpo, pedidoId]
      );

      return {
        novoPedidoId: pedidoId,
        novoClienteId: resultadoCliente.lastInsertRowId,
      };
    });

    const novoPedido = new Pedido(novoPedidoId, dataAtual, false, [], []);
    return new Cliente(novoClienteId, nomeLimpo, novoPedido);
  }

  /**
   * Busca todos os clientes ativos, seus itens e suas rodadas de Purrinha
   * em 3 consultas em lote (eliminando N+1 queries).
   */
  public async listarClientesAtivos(): Promise<Cliente[]> {
    const db = await getDatabaseConnection();

    const clientesRows = await db.getAllAsync<ClientePedidoRow>(`
      SELECT
        c.id AS cliente_id,
        c.nome AS cliente_nome,
        p.id AS pedido_id,
        p.data AS pedido_data,
        p.status_pagamento AS pedido_status_pagamento
      FROM clientes c
      INNER JOIN pedidos p ON c.pedido_id = p.id
      WHERE p.status_pagamento = 0
      ORDER BY c.id ASC
    `);

    if (clientesRows.length === 0) {
      return [];
    }

    const pedidoIds = clientesRows.map((row) => row.pedido_id);
    const placeholders = pedidoIds.map(() => '?').join(', ');

    const [itensRows, rodadasRows] = await Promise.all([
      db.getAllAsync<ItemProdutoRow>(
        `
        SELECT
          ip.id AS item_id,
          ip.pedido_id AS pedido_id,
          ip.quantidade AS item_quantidade,
          pr.id AS produto_id,
          pr.nome AS produto_nome,
          pr.preco AS produto_preco,
          pr.quantidade_estoque AS produto_estoque,
          pr.qtd_promocao AS produto_qtd_promo,
          pr.preco_promocao AS produto_preco_promo
        FROM itens_pedido ip
        INNER JOIN produtos pr ON ip.produto_id = pr.id
        WHERE ip.pedido_id IN (${placeholders})
        ORDER BY ip.id ASC
        `,
        pedidoIds
      ),
      db.getAllAsync<RodadaPurrinhaRow>(
        `
        SELECT
          rp.id AS rodada_id,
          rp.pedido_id AS pedido_id,
          rp.cliente_nome AS cliente_nome,
          rp.produto_id AS produto_id,
          rp.produto_nome AS rodada_produto_nome,
          rp.quantidade AS quantidade,
          rp.valor_registrado AS valor_registrado,
          rp.pago AS pago,
          rp.data AS data,
          pr.id AS produto_atual_id,
          pr.nome AS produto_atual_nome,
          pr.preco AS produto_atual_preco,
          pr.quantidade_estoque AS produto_atual_estoque,
          pr.qtd_promocao AS produto_atual_qtd_promo,
          pr.preco_promocao AS produto_atual_preco_promo
        FROM rodadas_purrinha rp
        LEFT JOIN produtos pr ON rp.produto_id = pr.id
        WHERE rp.pedido_id IN (${placeholders})
        ORDER BY rp.id DESC
        `,
        pedidoIds
      ),
    ]);

    const itensPorPedido = new Map<number, ItemPedido[]>();
    for (const row of itensRows) {
      const lista = itensPorPedido.get(row.pedido_id) ?? [];
      lista.push(this.mapRowToItemPedido(row));
      itensPorPedido.set(row.pedido_id, lista);
    }

    const rodadasPorPedido = new Map<number, RodadaPurrinha[]>();
    for (const row of rodadasRows) {
      if (row.pedido_id === null) continue;
      const lista = rodadasPorPedido.get(row.pedido_id) ?? [];
      lista.push(this.mapRowToRodadaPurrinha(row));
      rodadasPorPedido.set(row.pedido_id, lista);
    }

    return clientesRows.map((row) => {
      const pedido = new Pedido(
        row.pedido_id,
        new Date(row.pedido_data),
        row.pedido_status_pagamento === 1,
        itensPorPedido.get(row.pedido_id) ?? [],
        rodadasPorPedido.get(row.pedido_id) ?? []
      );
      return new Cliente(row.cliente_id, row.cliente_nome, pedido);
    });
  }

  public async buscarPorId(clienteId: number): Promise<Cliente | null> {
    const db = await getDatabaseConnection();

    const row = await db.getFirstAsync<ClientePedidoRow>(
      `
      SELECT
        c.id AS cliente_id,
        c.nome AS cliente_nome,
        p.id AS pedido_id,
        p.data AS pedido_data,
        p.status_pagamento AS pedido_status_pagamento
      FROM clientes c
      INNER JOIN pedidos p ON c.pedido_id = p.id
      WHERE c.id = ?
      `,
      [clienteId]
    );

    if (!row) return null;

    const [itens, rodadas] = await Promise.all([
      this.buscarItensPorPedidoId(db, row.pedido_id),
      this.buscarRodadasPorPedidoId(db, row.pedido_id),
    ]);

    const pedido = new Pedido(
      row.pedido_id,
      new Date(row.pedido_data),
      row.pedido_status_pagamento === 1,
      itens,
      rodadas
    );

    return new Cliente(row.cliente_id, row.cliente_nome, pedido);
  }

  public async adicionarItemEAbaixarEstoque(
    pedidoId: number,
    produtoId: number,
    quantidade: number
  ): Promise<ResultadoMovimentacaoEstoque> {
    return await executarEmTransacao(async (db) => {
      const produtoRow = await db.getFirstAsync<ProdutoRow>(
        'SELECT * FROM produtos WHERE id = ?',
        [produtoId]
      );

      if (!produtoRow) {
        throw new Error('Produto não encontrado no cardápio.');
      }

      const produto = new Produto(
        produtoRow.id,
        produtoRow.nome,
        produtoRow.preco,
        produtoRow.quantidade_estoque,
        produtoRow.qtd_promocao || 0,
        produtoRow.preco_promocao || 0
      );

      const estoqueAnterior = produto.getQuantidadeEstoque();
      produto.decrementarEstoque(quantidade);
      const estoqueAtual = produto.getQuantidadeEstoque();

      const itemExistente = await db.getFirstAsync<{ id: number; quantidade: number }>(
        'SELECT id, quantidade FROM itens_pedido WHERE pedido_id = ? AND produto_id = ?',
        [pedidoId, produtoId]
      );

      if (itemExistente) {
        await db.runAsync('UPDATE itens_pedido SET quantidade = ? WHERE id = ?', [
          itemExistente.quantidade + quantidade,
          itemExistente.id,
        ]);
      } else {
        await db.runAsync(
          'INSERT INTO itens_pedido (pedido_id, produto_id, quantidade) VALUES (?, ?, ?)',
          [pedidoId, produtoId, quantidade]
        );
      }

      await db.runAsync('UPDATE produtos SET quantidade_estoque = ? WHERE id = ?', [
        estoqueAtual,
        produtoId,
      ]);

      return {
        produtoNome: produto.getNome(),
        estoqueAnterior,
        estoqueAtual,
      };
    });
  }

  /**
   * Ajusta a quantidade de um item já lançado na comanda (delta positivo ou negativo).
   * Se a quantidade resultar em <= 0, remove o item da comanda e devolve a quantidade ao estoque.
   */
  public async ajustarQuantidadeItem(
    pedidoId: number,
    itemId: number,
    delta: number
  ): Promise<ResultadoMovimentacaoEstoque | null> {
    if (delta === 0) return null;

    return await executarEmTransacao(async (db) => {
      const itemRow = await db.getFirstAsync<{
        id: number;
        produto_id: number;
        quantidade: number;
      }>('SELECT id, produto_id, quantidade FROM itens_pedido WHERE id = ? AND pedido_id = ?', [
        itemId,
        pedidoId,
      ]);

      if (!itemRow) {
        throw new Error('Item não encontrado na comanda.');
      }

      const produtoRow = await db.getFirstAsync<ProdutoRow>(
        'SELECT * FROM produtos WHERE id = ?',
        [itemRow.produto_id]
      );

      if (!produtoRow) {
        throw new Error('Produto vinculado ao item não foi encontrado.');
      }

      const produto = new Produto(
        produtoRow.id,
        produtoRow.nome,
        produtoRow.preco,
        produtoRow.quantidade_estoque,
        produtoRow.qtd_promocao || 0,
        produtoRow.preco_promocao || 0
      );

      const estoqueAnterior = produto.getQuantidadeEstoque();
      const novaQuantidade = itemRow.quantidade + delta;

      if (novaQuantidade <= 0) {
        await db.runAsync('DELETE FROM itens_pedido WHERE id = ?', [itemRow.id]);
        produto.incrementarEstoque(itemRow.quantidade);
      } else {
        await db.runAsync('UPDATE itens_pedido SET quantidade = ? WHERE id = ?', [
          novaQuantidade,
          itemRow.id,
        ]);
        if (delta > 0) {
          produto.decrementarEstoque(delta);
        } else {
          produto.incrementarEstoque(Math.abs(delta));
        }
      }

      const estoqueAtual = produto.getQuantidadeEstoque();
      await db.runAsync('UPDATE produtos SET quantidade_estoque = ? WHERE id = ?', [
        estoqueAtual,
        produto.getId(),
      ]);

      return {
        produtoNome: produto.getNome(),
        estoqueAnterior,
        estoqueAtual,
      };
    });
  }

  /**
   * Registra uma derrota na Purrinha de forma atômica:
   * 1. Insere a rodada pendente em rodadas_purrinha
   * 2. Abate as unidades do combo do estoque do produto
   */
  public async registrarRodadaPurrinha(
    pedidoId: number,
    produtoId: number
  ): Promise<ResultadoMovimentacaoEstoque> {
    return await executarEmTransacao(async (db) => {
      const clienteRow = await db.getFirstAsync<{ nome: string }>(
        'SELECT nome FROM clientes WHERE pedido_id = ?',
        [pedidoId]
      );
      if (!clienteRow) {
        throw new Error('Comanda não encontrada para registrar a derrota na Purrinha.');
      }

      const produtoRow = await db.getFirstAsync<ProdutoRow>(
        'SELECT * FROM produtos WHERE id = ?',
        [produtoId]
      );
      if (!produtoRow) {
        throw new Error('Produto do combo não encontrado no cardápio.');
      }

      const produto = new Produto(
        produtoRow.id,
        produtoRow.nome,
        produtoRow.preco,
        produtoRow.quantidade_estoque,
        produtoRow.qtd_promocao || 0,
        produtoRow.preco_promocao || 0
      );

      const qtdCombo = produto.getQuantidadeCombo();
      const valorCombo = produto.calcularValorCombo();

      const estoqueAnterior = produto.getQuantidadeEstoque();
      produto.decrementarEstoque(qtdCombo);
      const estoqueAtual = produto.getQuantidadeEstoque();

      await db.runAsync(
        `INSERT INTO rodadas_purrinha
          (pedido_id, cliente_nome, produto_id, produto_nome, quantidade, valor_registrado, pago, data)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?)`,
        [
          pedidoId,
          clienteRow.nome,
          produto.getId(),
          produto.getNome(),
          qtdCombo,
          valorCombo,
          new Date().toISOString(),
        ]
      );

      await db.runAsync('UPDATE produtos SET quantidade_estoque = ? WHERE id = ?', [
        estoqueAtual,
        produto.getId(),
      ]);

      return {
        produtoNome: produto.getNome(),
        estoqueAnterior,
        estoqueAtual,
      };
    });
  }

  /**
   * Estorna uma rodada de Purrinha ainda em aberto e devolve as cervejas ao estoque.
   */
  public async estornarRodadaPurrinha(rodadaId: number): Promise<void> {
    await executarEmTransacao(async (db) => {
      const rodada = await db.getFirstAsync<{
        id: number;
        produto_id: number | null;
        quantidade: number;
        pago: number;
      }>('SELECT id, produto_id, quantidade, pago FROM rodadas_purrinha WHERE id = ?', [
        rodadaId,
      ]);

      if (!rodada) {
        throw new Error('Rodada de Purrinha não encontrada.');
      }

      if (rodada.pago === 1) {
        throw new Error('Não é possível estornar uma rodada de Purrinha que já foi paga.');
      }

      await db.runAsync('DELETE FROM rodadas_purrinha WHERE id = ?', [rodadaId]);

      if (rodada.produto_id !== null) {
        await db.runAsync(
          'UPDATE produtos SET quantidade_estoque = quantidade_estoque + ? WHERE id = ?',
          [rodada.quantidade, rodada.produto_id]
        );
      }
    });
  }

  /**
   * Quita apenas as rodadas de Purrinha em aberto de um pedido,
   * congelando o valor pago e mantendo a comanda do bar aberta.
   */
  public async quitarPurrinhaDoPedido(pedidoId: number): Promise<number> {
    return await executarEmTransacao(async (db) => {
      const rodadas = await this.buscarRodadasPorPedidoId(db, pedidoId);
      const pendentes = rodadas.filter((r) => !r.isPago());

      for (const rodada of pendentes) {
        const valorAtual = rodada.calcularValorAtual();
        await db.runAsync(
          'UPDATE rodadas_purrinha SET pago = 1, valor_registrado = ? WHERE id = ?',
          [valorAtual, rodada.getId()]
        );
      }

      return pendentes.length;
    });
  }

  public async listarTodasRodadasPurrinha(): Promise<RodadaPurrinha[]> {
    const db = await getDatabaseConnection();
    const rows = await db.getAllAsync<RodadaPurrinhaRow>(`
      SELECT
        rp.id AS rodada_id,
        rp.pedido_id AS pedido_id,
        rp.cliente_nome AS cliente_nome,
        rp.produto_id AS produto_id,
        rp.produto_nome AS rodada_produto_nome,
        rp.quantidade AS quantidade,
        rp.valor_registrado AS valor_registrado,
        rp.pago AS pago,
        rp.data AS data,
        pr.id AS produto_atual_id,
        pr.nome AS produto_atual_nome,
        pr.preco AS produto_atual_preco,
        pr.quantidade_estoque AS produto_atual_estoque,
        pr.qtd_promocao AS produto_atual_qtd_promo,
        pr.preco_promocao AS produto_atual_preco_promo
      FROM rodadas_purrinha rp
      LEFT JOIN produtos pr ON rp.produto_id = pr.id
      ORDER BY rp.id DESC
    `);

    return rows.map((row) => this.mapRowToRodadaPurrinha(row));
  }

  /**
   * Remove do placar todas as rodadas já quitadas de um jogador específico.
   * Nunca apaga rodadas em aberto (pago = 0).
   */
  public async removerJogadorDoPlacar(chaveClienteNormalizada: string): Promise<void> {
    await executarEmTransacao(async (db) => {
      const pendentes = await db.getFirstAsync<{ total: number }>(
        'SELECT COUNT(*) AS total FROM rodadas_purrinha WHERE LOWER(TRIM(cliente_nome)) = ? AND pago = 0',
        [chaveClienteNormalizada]
      );

      if ((pendentes?.total ?? 0) > 0) {
        throw new Error(
          'Este jogador ainda possui Purrinha em aberto na comanda. Quite a Purrinha antes de removê-lo do placar.'
        );
      }

      await db.runAsync(
        'DELETE FROM rodadas_purrinha WHERE LOWER(TRIM(cliente_nome)) = ? AND pago = 1',
        [chaveClienteNormalizada]
      );
    });
  }

  /**
   * Remove do placar todos os registros de Purrinha já pagos (mantendo pendências ativas).
   */
  public async limparPlacarQuitados(): Promise<number> {
    return await executarEmTransacao(async (db) => {
      const res = await db.runAsync('DELETE FROM rodadas_purrinha WHERE pago = 1');
      return res.changes;
    });
  }

  public async atualizarStatusPagamento(pedidoId: number, pago: boolean): Promise<void> {
    const db = await getDatabaseConnection();
    const statusNumerico = pago ? 1 : 0;

    await db.runAsync('UPDATE pedidos SET status_pagamento = ? WHERE id = ?', [
      statusNumerico,
      pedidoId,
    ]);
  }

  /**
   * Arquiva definitivamente a comanda paga:
   * quita e desvincula as rodadas de Purrinha (para continuarem no placar)
   * e remove o pedido, cliente e itens_pedido.
   */
  public async removerPedidoDefinitivamente(pedidoId: number): Promise<void> {
    await executarEmTransacao(async (db) => {
      const rodadas = await this.buscarRodadasPorPedidoId(db, pedidoId);

      for (const rodada of rodadas) {
        if (!rodada.isPago()) {
          const valorAtual = rodada.calcularValorAtual();
          await db.runAsync(
            'UPDATE rodadas_purrinha SET pago = 1, valor_registrado = ?, pedido_id = NULL WHERE id = ?',
            [valorAtual, rodada.getId()]
          );
        } else {
          await db.runAsync('UPDATE rodadas_purrinha SET pedido_id = NULL WHERE id = ?', [
            rodada.getId(),
          ]);
        }
      }

      await db.runAsync('DELETE FROM pedidos WHERE id = ?', [pedidoId]);
    });
  }

  private async buscarItensPorPedidoId(
    db: SQLite.SQLiteDatabase,
    pedidoId: number
  ): Promise<ItemPedido[]> {
    const itensRows = await db.getAllAsync<ItemProdutoRow>(
      `
      SELECT
        ip.id AS item_id,
        ip.pedido_id AS pedido_id,
        ip.quantidade AS item_quantidade,
        pr.id AS produto_id,
        pr.nome AS produto_nome,
        pr.preco AS produto_preco,
        pr.quantidade_estoque AS produto_estoque,
        pr.qtd_promocao AS produto_qtd_promo,
        pr.preco_promocao AS produto_preco_promo
      FROM itens_pedido ip
      INNER JOIN produtos pr ON ip.produto_id = pr.id
      WHERE ip.pedido_id = ?
      ORDER BY ip.id ASC
      `,
      [pedidoId]
    );

    return itensRows.map((row) => this.mapRowToItemPedido(row));
  }

  private async buscarRodadasPorPedidoId(
    db: SQLite.SQLiteDatabase,
    pedidoId: number
  ): Promise<RodadaPurrinha[]> {
    const rows = await db.getAllAsync<RodadaPurrinhaRow>(
      `
      SELECT
        rp.id AS rodada_id,
        rp.pedido_id AS pedido_id,
        rp.cliente_nome AS cliente_nome,
        rp.produto_id AS produto_id,
        rp.produto_nome AS rodada_produto_nome,
        rp.quantidade AS quantidade,
        rp.valor_registrado AS valor_registrado,
        rp.pago AS pago,
        rp.data AS data,
        pr.id AS produto_atual_id,
        pr.nome AS produto_atual_nome,
        pr.preco AS produto_atual_preco,
        pr.quantidade_estoque AS produto_atual_estoque,
        pr.qtd_promocao AS produto_atual_qtd_promo,
        pr.preco_promocao AS produto_atual_preco_promo
      FROM rodadas_purrinha rp
      LEFT JOIN produtos pr ON rp.produto_id = pr.id
      WHERE rp.pedido_id = ?
      ORDER BY rp.id DESC
      `,
      [pedidoId]
    );

    return rows.map((row) => this.mapRowToRodadaPurrinha(row));
  }
}
