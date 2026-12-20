import * as SQLite from 'expo-sqlite';
import { executarEmTransacao, getDatabaseConnection } from '../database/database';
import { Cliente } from '../../domain/entities/Cliente';
import { Pedido } from '../../domain/entities/Pedido';
import { ItemPedido } from '../../domain/entities/ItemPedido';
import { PagamentoParcial } from '../../domain/entities/PagamentoParcial';
import { Produto } from '../../domain/entities/Produto';
import { RodadaPurrinha } from '../../domain/entities/RodadaPurrinha';
import {
  IClienteRepository,
  ResultadoMovimentacaoEstoque,
} from '../../domain/repositories/IClienteRepository';

interface ClientePedidoRow {
  cliente_id: number;
  cliente_nome: string;
  pedido_id: number;
  pedido_data: string;
  pedido_status_pagamento: number;
  pedido_pendurado: number;
  pedido_data_pendurado: string | null;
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
  produto_estoque_minimo?: number;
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
  estoque_baixado: number | null;
  produto_atual_id: number | null;
  produto_atual_nome: string | null;
  produto_atual_preco: number | null;
  produto_atual_estoque: number | null;
  produto_atual_qtd_promo: number | null;
  produto_atual_preco_promo: number | null;
  produto_atual_estoque_minimo?: number | null;
}

interface PagamentoParcialRow {
  id: number;
  pedido_id: number;
  valor: number;
  data: string;
}

interface ProdutoRow {
  id: number;
  nome: string;
  preco: number;
  quantidade_estoque: number;
  qtd_promocao: number;
  preco_promocao: number;
}

export type { ResultadoMovimentacaoEstoque };

export class ClienteRepository implements IClienteRepository {
  private mapRowToItemPedido(row: ItemProdutoRow): ItemPedido {
    const produto = new Produto(
      row.produto_id,
      row.produto_nome,
      row.produto_preco,
      row.produto_estoque,
      row.produto_qtd_promo || 0,
      row.produto_preco_promo || 0,
      row.produto_estoque_minimo ?? 0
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
            row.produto_atual_preco_promo || 0,
            row.produto_atual_estoque_minimo ?? 0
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
      produtoAtual,
      row.estoque_baixado ?? null
    );
  }

  private mapRowToPagamentoParcial(row: PagamentoParcialRow): PagamentoParcial {
    return new PagamentoParcial(row.id, row.pedido_id, row.valor, new Date(row.data));
  }

  public async criarClienteComPedido(nomeCliente: string): Promise<Cliente> {
    const nomeLimpo = nomeCliente.trim();
    const dataAtual = new Date();

    const { novoPedidoId, novoClienteId } = await executarEmTransacao(async (db) => {
      const resultadoPedido = await db.runAsync(
        'INSERT INTO pedidos (data, status_pagamento, derrotas_purrinha, total_purrinha, pendurado, data_pendurado) VALUES (?, 0, 0, 0, 0, NULL)',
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

    const novoPedido = new Pedido(novoPedidoId, dataAtual, false, [], [], [], false, null);
    return new Cliente(novoClienteId, nomeLimpo, novoPedido);
  }

  /**
   * Busca todos os clientes ativos, seus itens, rodadas de Purrinha e pagamentos parciais
   * em 4 consultas em lote (eliminando N+1 queries).
   */
  public async listarClientesAtivos(): Promise<Cliente[]> {
    const db = await getDatabaseConnection();

    const clientesRows = await db.getAllAsync<ClientePedidoRow>(`
      SELECT
        c.id AS cliente_id,
        c.nome AS cliente_nome,
        p.id AS pedido_id,
        p.data AS pedido_data,
        p.status_pagamento AS pedido_status_pagamento,
        p.pendurado AS pedido_pendurado,
        p.data_pendurado AS pedido_data_pendurado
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

    const [itensRows, rodadasRows, pagamentosRows] = await Promise.all([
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
          pr.preco_promocao AS produto_preco_promo,
          pr.estoque_minimo AS produto_estoque_minimo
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
          rp.estoque_baixado AS estoque_baixado,
          pr.id AS produto_atual_id,
          pr.nome AS produto_atual_nome,
          pr.preco AS produto_atual_preco,
          pr.quantidade_estoque AS produto_atual_estoque,
          pr.qtd_promocao AS produto_atual_qtd_promo,
          pr.preco_promocao AS produto_atual_preco_promo,
          pr.estoque_minimo AS produto_atual_estoque_minimo
        FROM rodadas_purrinha rp
        LEFT JOIN produtos pr ON rp.produto_id = pr.id
        WHERE rp.pedido_id IN (${placeholders})
        ORDER BY rp.id DESC
        `,
        pedidoIds
      ),
      db.getAllAsync<PagamentoParcialRow>(
        `
        SELECT id, pedido_id, valor, data
        FROM pagamentos_parciais
        WHERE pedido_id IN (${placeholders})
        ORDER BY id DESC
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

    const pagamentosPorPedido = new Map<number, PagamentoParcial[]>();
    for (const row of pagamentosRows) {
      const lista = pagamentosPorPedido.get(row.pedido_id) ?? [];
      lista.push(this.mapRowToPagamentoParcial(row));
      pagamentosPorPedido.set(row.pedido_id, lista);
    }

    return clientesRows.map((row) => {
      const pedido = new Pedido(
        row.pedido_id,
        new Date(row.pedido_data),
        row.pedido_status_pagamento === 1,
        itensPorPedido.get(row.pedido_id) ?? [],
        rodadasPorPedido.get(row.pedido_id) ?? [],
        pagamentosPorPedido.get(row.pedido_id) ?? [],
        row.pedido_pendurado === 1,
        row.pedido_data_pendurado ? new Date(row.pedido_data_pendurado) : null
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
        p.status_pagamento AS pedido_status_pagamento,
        p.pendurado AS pedido_pendurado,
        p.data_pendurado AS pedido_data_pendurado
      FROM clientes c
      INNER JOIN pedidos p ON c.pedido_id = p.id
      WHERE c.id = ?
      `,
      [clienteId]
    );

    if (!row) return null;

    const [itens, rodadas, pagamentos] = await Promise.all([
      this.buscarItensPorPedidoId(db, row.pedido_id),
      this.buscarRodadasPorPedidoId(db, row.pedido_id),
      this.buscarPagamentosPorPedidoId(db, row.pedido_id),
    ]);

    const pedido = new Pedido(
      row.pedido_id,
      new Date(row.pedido_data),
      row.pedido_status_pagamento === 1,
      itens,
      rodadas,
      pagamentos,
      row.pedido_pendurado === 1,
      row.pedido_data_pendurado ? new Date(row.pedido_data_pendurado) : null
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
      const estoqueBaixado = Math.min(estoqueAnterior, quantidade);
      produto.decrementarEstoque(quantidade);
      const estoqueAtual = produto.getQuantidadeEstoque();

      const itemExistente = await db.getFirstAsync<{
        id: number;
        quantidade: number;
        estoque_baixado: number;
      }>(
        'SELECT id, quantidade, estoque_baixado FROM itens_pedido WHERE pedido_id = ? AND produto_id = ?',
        [pedidoId, produtoId]
      );

      if (itemExistente) {
        await db.runAsync(
          'UPDATE itens_pedido SET quantidade = ?, estoque_baixado = ? WHERE id = ?',
          [
            itemExistente.quantidade + quantidade,
            itemExistente.estoque_baixado + estoqueBaixado,
            itemExistente.id,
          ]
        );
      } else {
        await db.runAsync(
          'INSERT INTO itens_pedido (pedido_id, produto_id, quantidade, estoque_baixado) VALUES (?, ?, ?, ?)',
          [pedidoId, produtoId, quantidade, estoqueBaixado]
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
        estoque_baixado: number;
      }>(
        'SELECT id, produto_id, quantidade, estoque_baixado FROM itens_pedido WHERE id = ? AND pedido_id = ?',
        [itemId, pedidoId]
      );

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
        const qtdDevolver = Math.min(itemRow.estoque_baixado, itemRow.quantidade);
        if (qtdDevolver > 0) {
          produto.incrementarEstoque(qtdDevolver);
        }
      } else if (delta > 0) {
        const baixadoAgora = Math.min(estoqueAnterior, delta);
        await db.runAsync(
          'UPDATE itens_pedido SET quantidade = ?, estoque_baixado = ? WHERE id = ?',
          [novaQuantidade, itemRow.estoque_baixado + baixadoAgora, itemRow.id]
        );
        produto.decrementarEstoque(delta);
      } else {
        const qtdDevolver = Math.min(itemRow.estoque_baixado, Math.abs(delta));
        await db.runAsync(
          'UPDATE itens_pedido SET quantidade = ?, estoque_baixado = ? WHERE id = ?',
          [novaQuantidade, Math.max(0, itemRow.estoque_baixado - qtdDevolver), itemRow.id]
        );
        if (qtdDevolver > 0) {
          produto.incrementarEstoque(qtdDevolver);
        }
      }

      const estoqueAtual = produto.getQuantidadeEstoque();
      await db.runAsync('UPDATE produtos SET quantidade_estoque = ? WHERE id = ?', [
        estoqueAtual,
        produto.getId(),
      ]);

      await this.limparPenduradoSeSaldoZerado(db, pedidoId);

      return {
        produtoNome: produto.getNome(),
        estoqueAnterior,
        estoqueAtual,
      };
    });
  }

  /**
   * Marca ou desmarca explicitamente a conta como "Pagar depois" (pendurada).
   */
  public async atualizarStatusPagarDepois(pedidoId: number, pendurado: boolean): Promise<void> {
    await executarEmTransacao(async (db) => {
      const pedidoRow = await db.getFirstAsync<{
        id: number;
        data: string;
        status_pagamento: number;
        pendurado: number;
        data_pendurado: string | null;
      }>(
        'SELECT id, data, status_pagamento, pendurado, data_pendurado FROM pedidos WHERE id = ?',
        [pedidoId]
      );

      if (!pedidoRow || pedidoRow.status_pagamento === 1) {
        throw new Error('Comanda não encontrada ou já finalizada.');
      }

      if (!pendurado) {
        await db.runAsync('UPDATE pedidos SET pendurado = 0, data_pendurado = NULL WHERE id = ?', [
          pedidoId,
        ]);
        return;
      }

      const saldoAtual = await this.calcularSaldoRestanteNoBanco(db, pedidoId, pedidoRow.data);
      if (saldoAtual <= 0) {
        throw new Error('Só é possível marcar "Pagar depois" quando houver saldo em aberto.');
      }

      const dataPendurado = pedidoRow.data_pendurado ?? new Date().toISOString();
      await db.runAsync('UPDATE pedidos SET pendurado = 1, data_pendurado = ? WHERE id = ?', [
        dataPendurado,
        pedidoId,
      ]);
    });
  }

  /**
   * Registra um pagamento parcial na conta única do cliente.
   */
  public async registrarPagamentoParcial(
    pedidoId: number,
    valor: number
  ): Promise<PagamentoParcial> {
    const dataAtual = new Date();

    return await executarEmTransacao(async (db) => {
      const pedidoRow = await db.getFirstAsync<{ id: number; status_pagamento: number }>(
        'SELECT id, status_pagamento FROM pedidos WHERE id = ?',
        [pedidoId]
      );

      if (!pedidoRow || pedidoRow.status_pagamento === 1) {
        throw new Error('Comanda não encontrada ou já finalizada.');
      }

      const resultado = await db.runAsync(
        'INSERT INTO pagamentos_parciais (pedido_id, valor, data) VALUES (?, ?, ?)',
        [pedidoId, valor, dataAtual.toISOString()]
      );

      await this.limparPenduradoSeSaldoZerado(db, pedidoId);

      return new PagamentoParcial(resultado.lastInsertRowId, pedidoId, valor, dataAtual);
    });
  }

  /**
   * Estorna um pagamento parcial registrado anteriormente.
   */
  public async estornarPagamentoParcial(pagamentoId: number): Promise<void> {
    await executarEmTransacao(async (db) => {
      const movCredito = await db.getFirstAsync<{
        id: number;
        credito_id: number;
        valor: number;
      }>(
        `SELECT id, credito_id, valor
         FROM movimentacoes_credito
         WHERE pagamento_parcial_id = ? AND tipo_movimentacao = 'USO_DINHEIRO' AND estornada = 0`,
        [pagamentoId]
      );

      if (movCredito) {
        await db.runAsync(
          'UPDATE creditos SET saldo_valor = ROUND(saldo_valor + ?, 2), atualizado_em = ? WHERE id = ?',
          [movCredito.valor, new Date().toISOString(), movCredito.credito_id]
        );
        await db.runAsync('UPDATE movimentacoes_credito SET estornada = 1 WHERE id = ?', [
          movCredito.id,
        ]);
        await db.runAsync('DELETE FROM pagamentos_parciais WHERE id = ?', [pagamentoId]);
        return;
      }

      const existente = await db.getFirstAsync<{ id: number }>(
        'SELECT id FROM pagamentos_parciais WHERE id = ?',
        [pagamentoId]
      );

      if (!existente) {
        throw new Error('Pagamento parcial não encontrado.');
      }

      await db.runAsync('DELETE FROM pagamentos_parciais WHERE id = ?', [pagamentoId]);
    });
  }

  /**
   * Registra uma derrota na Purrinha de forma atômica:
   * 1. Insere a rodada pendente em rodadas_purrinha (compõe a conta única do cliente)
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
      const estoqueBaixado = Math.min(estoqueAnterior, qtdCombo);
      produto.decrementarEstoque(qtdCombo);
      const estoqueAtual = produto.getQuantidadeEstoque();

      await db.runAsync(
        `INSERT INTO rodadas_purrinha
          (pedido_id, cliente_nome, produto_id, produto_nome, quantidade, valor_registrado, pago, data, estoque_baixado)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`,
        [
          pedidoId,
          clienteRow.nome,
          produto.getId(),
          produto.getNome(),
          qtdCombo,
          valorCombo,
          new Date().toISOString(),
          estoqueBaixado,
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
        pedido_id: number | null;
        produto_id: number | null;
        quantidade: number;
        estoque_baixado: number | null;
        pago: number;
      }>(
        'SELECT id, pedido_id, produto_id, quantidade, estoque_baixado, pago FROM rodadas_purrinha WHERE id = ?',
        [rodadaId]
      );

      if (!rodada) {
        throw new Error('Rodada de Purrinha não encontrada.');
      }

      if (rodada.pago === 1) {
        throw new Error('Não é possível estornar uma rodada de Purrinha já encerrada.');
      }

      await db.runAsync('DELETE FROM rodadas_purrinha WHERE id = ?', [rodadaId]);

      const qtdDevolver = rodada.estoque_baixado ?? rodada.quantidade;
      if (rodada.produto_id !== null && qtdDevolver > 0) {
        await db.runAsync(
          'UPDATE produtos SET quantidade_estoque = quantidade_estoque + ? WHERE id = ?',
          [qtdDevolver, rodada.produto_id]
        );
      }

      if (rodada.pedido_id !== null) {
        await this.limparPenduradoSeSaldoZerado(db, rodada.pedido_id);
      }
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
        rp.estoque_baixado AS estoque_baixado,
        pr.id AS produto_atual_id,
        pr.nome AS produto_atual_nome,
        pr.preco AS produto_atual_preco,
        pr.quantidade_estoque AS produto_atual_estoque,
        pr.qtd_promocao AS produto_atual_qtd_promo,
        pr.preco_promocao AS produto_atual_preco_promo,
        pr.estoque_minimo AS produto_atual_estoque_minimo
      FROM rodadas_purrinha rp
      LEFT JOIN produtos pr ON rp.produto_id = pr.id
      ORDER BY rp.id DESC
    `);

    return rows.map((row) => this.mapRowToRodadaPurrinha(row));
  }

  /**
   * Remove do placar todas as rodadas de um jogador cuja conta já foi fechada.
   * Nunca apaga rodadas vinculadas a uma comanda ainda aberta.
   */
  public async removerJogadorDoPlacar(chaveClienteNormalizada: string): Promise<void> {
    await executarEmTransacao(async (db) => {
      const abertas = await db.getFirstAsync<{ total: number }>(
        'SELECT COUNT(*) AS total FROM rodadas_purrinha WHERE LOWER(TRIM(cliente_nome)) = ? AND pedido_id IS NOT NULL',
        [chaveClienteNormalizada]
      );

      if ((abertas?.total ?? 0) > 0) {
        throw new Error(
          'Este jogador está com a comanda aberta. Feche a conta dele primeiro ou estorne a rodada na comanda.'
        );
      }

      await db.runAsync(
        'DELETE FROM rodadas_purrinha WHERE LOWER(TRIM(cliente_nome)) = ? AND pedido_id IS NULL',
        [chaveClienteNormalizada]
      );
    });
  }

  /**
   * Remove do placar todos os registros de Purrinha de contas já fechadas.
   */
  public async limparPlacarContasFechadas(): Promise<number> {
    return await executarEmTransacao(async (db) => {
      const res = await db.runAsync('DELETE FROM rodadas_purrinha WHERE pedido_id IS NULL');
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
   * e remove o pedido, cliente, itens_pedido e pagamentos_parciais (via CASCADE).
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

  private async calcularSaldoRestanteNoBanco(
    db: SQLite.SQLiteDatabase,
    pedidoId: number,
    dataPedidoIso: string
  ): Promise<number> {
    const [itens, rodadas, pagamentos] = await Promise.all([
      this.buscarItensPorPedidoId(db, pedidoId),
      this.buscarRodadasPorPedidoId(db, pedidoId),
      this.buscarPagamentosPorPedidoId(db, pedidoId),
    ]);

    const pedido = new Pedido(pedidoId, new Date(dataPedidoIso), false, itens, rodadas, pagamentos);
    return pedido.calcularSaldoRestante();
  }

  private async limparPenduradoSeSaldoZerado(
    db: SQLite.SQLiteDatabase,
    pedidoId: number
  ): Promise<void> {
    const pedidoRow = await db.getFirstAsync<{ data: string; pendurado: number }>(
      'SELECT data, pendurado FROM pedidos WHERE id = ?',
      [pedidoId]
    );

    if (!pedidoRow || pedidoRow.pendurado !== 1) return;

    const saldoRestante = await this.calcularSaldoRestanteNoBanco(db, pedidoId, pedidoRow.data);
    if (saldoRestante <= 0) {
      await db.runAsync('UPDATE pedidos SET pendurado = 0, data_pendurado = NULL WHERE id = ?', [
        pedidoId,
      ]);
    }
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
        pr.preco_promocao AS produto_preco_promo,
        pr.estoque_minimo AS produto_estoque_minimo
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
        rp.estoque_baixado AS estoque_baixado,
        pr.id AS produto_atual_id,
        pr.nome AS produto_atual_nome,
        pr.preco AS produto_atual_preco,
        pr.quantidade_estoque AS produto_atual_estoque,
        pr.qtd_promocao AS produto_atual_qtd_promo,
        pr.preco_promocao AS produto_atual_preco_promo,
        pr.estoque_minimo AS produto_atual_estoque_minimo
      FROM rodadas_purrinha rp
      LEFT JOIN produtos pr ON rp.produto_id = pr.id
      WHERE rp.pedido_id = ?
      ORDER BY rp.id DESC
      `,
      [pedidoId]
    );

    return rows.map((row) => this.mapRowToRodadaPurrinha(row));
  }

  private async buscarPagamentosPorPedidoId(
    db: SQLite.SQLiteDatabase,
    pedidoId: number
  ): Promise<PagamentoParcial[]> {
    const rows = await db.getAllAsync<PagamentoParcialRow>(
      `
      SELECT id, pedido_id, valor, data
      FROM pagamentos_parciais
      WHERE pedido_id = ?
      ORDER BY id DESC
      `,
      [pedidoId]
    );

    return rows.map((row) => this.mapRowToPagamentoParcial(row));
  }
}
