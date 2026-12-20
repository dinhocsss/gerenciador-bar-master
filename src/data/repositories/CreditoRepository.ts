import {
  Credito,
  MovimentacaoCredito,
  TipoCredito,
  TipoMovimentacaoCredito,
} from '../../domain/entities/Credito';
import {
  ICreditoRepository,
  ResultadoConversaoItemCredito,
  ResultadoResgateCreditoItem,
  ResultadoUsoCreditoDinheiro,
} from '../../domain/repositories/ICreditoRepository';
import { normalizarChaveCliente } from '../../domain/utils/clienteChave';
import { arredondarMoeda } from '../../domain/utils/moeda';
import { executarEmTransacao, getDatabaseConnection } from '../database/database';

interface CreditoSqliteRow {
  id: number;
  chave_cliente: string;
  cliente_nome: string;
  tipo: TipoCredito;
  saldo_valor: number;
  produto_id: number | null;
  produto_nome: string | null;
  produto_atual_nome: string | null;
  quantidade_disponivel: number;
  atualizado_em: string;
}

interface MovimentacaoSqliteRow {
  id: number;
  credito_id: number;
  tipo_movimentacao: TipoMovimentacaoCredito;
  valor: number;
  quantidade: number;
  estoque_movimentado: number;
  pedido_id: number | null;
  item_pedido_id: number | null;
  pagamento_parcial_id: number | null;
  observacao: string | null;
  estornada: number;
  data: string;
}

export class CreditoRepository implements ICreditoRepository {
  public async listarTodos(): Promise<Credito[]> {
    const db = await getDatabaseConnection();
    const [creditosRows, movsRows] = await Promise.all([
      db.getAllAsync<CreditoSqliteRow>(`
        SELECT
          c.id,
          c.chave_cliente,
          c.cliente_nome,
          c.tipo,
          c.saldo_valor,
          c.produto_id,
          c.produto_nome,
          pr.nome AS produto_atual_nome,
          c.quantidade_disponivel,
          c.atualizado_em
        FROM creditos c
        LEFT JOIN produtos pr ON pr.id = c.produto_id
        ORDER BY c.atualizado_em DESC, c.id DESC
      `),
      db.getAllAsync<MovimentacaoSqliteRow>(`
        SELECT
          id,
          credito_id,
          tipo_movimentacao,
          valor,
          quantidade,
          estoque_movimentado,
          pedido_id,
          item_pedido_id,
          pagamento_parcial_id,
          observacao,
          estornada,
          data
        FROM movimentacoes_credito
        ORDER BY id DESC
      `),
    ]);

    const produtoNomePorCredito = new Map<number, string | null>();
    for (const row of creditosRows) {
      produtoNomePorCredito.set(row.id, row.produto_atual_nome ?? row.produto_nome ?? null);
    }

    const movsPorCredito = new Map<number, MovimentacaoCredito[]>();
    for (const m of movsRows) {
      const lista = movsPorCredito.get(m.credito_id) ?? [];
      lista.push(
        new MovimentacaoCredito(
          m.id,
          m.credito_id,
          m.tipo_movimentacao,
          m.valor,
          m.quantidade,
          m.estoque_movimentado,
          m.pedido_id,
          m.item_pedido_id,
          m.pagamento_parcial_id,
          m.observacao,
          m.estornada === 1,
          new Date(m.data),
          produtoNomePorCredito.get(m.credito_id) ?? null
        )
      );
      movsPorCredito.set(m.credito_id, lista);
    }

    return creditosRows.map(
      (row) =>
        new Credito(
          row.id,
          row.chave_cliente,
          row.cliente_nome,
          row.tipo,
          row.saldo_valor,
          row.produto_id,
          row.produto_atual_nome ?? row.produto_nome ?? null,
          row.quantidade_disponivel,
          new Date(row.atualizado_em),
          movsPorCredito.get(row.id) ?? []
        )
    );
  }

  public async adicionarCreditoDinheiro(
    clienteNome: string,
    valor: number,
    observacao?: string
  ): Promise<void> {
    const nomeLimpo = clienteNome.trim();
    const chave = normalizarChaveCliente(nomeLimpo);
    const valorArredondado = arredondarMoeda(valor);
    const obsLimpa = observacao?.trim() || null;
    const agora = new Date().toISOString();

    await executarEmTransacao(async (db) => {
      const existente = await db.getFirstAsync<{ id: number; saldo_valor: number }>(
        "SELECT id, saldo_valor FROM creditos WHERE chave_cliente = ? AND tipo = 'DINHEIRO'",
        [chave]
      );

      let creditoId: number;
      if (existente) {
        creditoId = existente.id;
        await db.runAsync(
          'UPDATE creditos SET saldo_valor = ?, cliente_nome = ?, atualizado_em = ? WHERE id = ?',
          [arredondarMoeda(existente.saldo_valor + valorArredondado), nomeLimpo, agora, creditoId]
        );
      } else {
        const res = await db.runAsync(
          `INSERT INTO creditos (chave_cliente, cliente_nome, tipo, saldo_valor, produto_id, produto_nome, quantidade_disponivel, criado_em, atualizado_em)
           VALUES (?, ?, 'DINHEIRO', ?, NULL, NULL, 0, ?, ?)`,
          [chave, nomeLimpo, valorArredondado, agora, agora]
        );
        creditoId = res.lastInsertRowId;
      }

      await db.runAsync(
        `INSERT INTO movimentacoes_credito
          (credito_id, tipo_movimentacao, valor, quantidade, estoque_movimentado, observacao, estornada, data)
         VALUES (?, 'ADICAO_DINHEIRO', ?, 0, 0, ?, 0, ?)`,
        [creditoId, valorArredondado, obsLimpa, agora]
      );
    });
  }

  public async usarCreditoDinheiroNaComanda(
    pedidoId: number,
    creditoId: number,
    valor: number
  ): Promise<ResultadoUsoCreditoDinheiro> {
    const valorArredondado = arredondarMoeda(valor);
    const agora = new Date().toISOString();

    return await executarEmTransacao(async (db) => {
      const pedidoRow = await db.getFirstAsync<{ id: number; status_pagamento: number }>(
        'SELECT id, status_pagamento FROM pedidos WHERE id = ?',
        [pedidoId]
      );
      if (!pedidoRow || pedidoRow.status_pagamento === 1) {
        throw new Error('Comanda não encontrada ou já finalizada.');
      }

      const creditoRow = await db.getFirstAsync<{
        id: number;
        tipo: string;
        saldo_valor: number;
      }>('SELECT id, tipo, saldo_valor FROM creditos WHERE id = ?', [creditoId]);

      if (!creditoRow || creditoRow.tipo !== 'DINHEIRO') {
        throw new Error('Crédito em dinheiro não encontrado.');
      }

      if (valorArredondado > creditoRow.saldo_valor) {
        throw new Error('Valor excede o saldo de crédito disponível.');
      }

      const novoSaldo = arredondarMoeda(creditoRow.saldo_valor - valorArredondado);
      await db.runAsync('UPDATE creditos SET saldo_valor = ?, atualizado_em = ? WHERE id = ?', [
        novoSaldo,
        agora,
        creditoId,
      ]);

      const pagRes = await db.runAsync(
        'INSERT INTO pagamentos_parciais (pedido_id, valor, data) VALUES (?, ?, ?)',
        [pedidoId, valorArredondado, agora]
      );

      await db.runAsync(
        `INSERT INTO movimentacoes_credito
          (credito_id, tipo_movimentacao, valor, quantidade, estoque_movimentado, pedido_id, pagamento_parcial_id, observacao, estornada, data)
         VALUES (?, 'USO_DINHEIRO', ?, 0, 0, ?, ?, 'Abatido na comanda', 0, ?)`,
        [creditoId, valorArredondado, pedidoId, pagRes.lastInsertRowId, agora]
      );

      return {
        pagamentoParcialId: pagRes.lastInsertRowId,
        valorUsado: valorArredondado,
        saldoCreditoRestante: novoSaldo,
      };
    });
  }

  public async adicionarCreditoItem(
    clienteNome: string,
    produtoId: number,
    quantidade: number,
    observacao?: string
  ): Promise<void> {
    const nomeLimpo = clienteNome.trim();
    const chave = normalizarChaveCliente(nomeLimpo);
    const obsLimpa = observacao?.trim() || null;
    const agora = new Date().toISOString();

    await executarEmTransacao(async (db) => {
      const produto = await db.getFirstAsync<{ id: number; nome: string }>(
        'SELECT id, nome FROM produtos WHERE id = ?',
        [produtoId]
      );
      if (!produto) {
        throw new Error('Produto não encontrado no cardápio.');
      }

      const existente = await db.getFirstAsync<{ id: number; quantidade_disponivel: number }>(
        "SELECT id, quantidade_disponivel FROM creditos WHERE chave_cliente = ? AND tipo = 'ITEM' AND produto_id = ?",
        [chave, produtoId]
      );

      let creditoId: number;
      if (existente) {
        creditoId = existente.id;
        await db.runAsync(
          'UPDATE creditos SET quantidade_disponivel = ?, cliente_nome = ?, produto_nome = ?, atualizado_em = ? WHERE id = ?',
          [existente.quantidade_disponivel + quantidade, nomeLimpo, produto.nome, agora, creditoId]
        );
      } else {
        const res = await db.runAsync(
          `INSERT INTO creditos (chave_cliente, cliente_nome, tipo, saldo_valor, produto_id, produto_nome, quantidade_disponivel, criado_em, atualizado_em)
           VALUES (?, ?, 'ITEM', 0, ?, ?, ?, ?, ?)`,
          [chave, nomeLimpo, produto.id, produto.nome, quantidade, agora, agora]
        );
        creditoId = res.lastInsertRowId;
      }

      await db.runAsync(
        `INSERT INTO movimentacoes_credito
          (credito_id, tipo_movimentacao, valor, quantidade, estoque_movimentado, observacao, estornada, data)
         VALUES (?, 'ADICAO_ITEM', 0, ?, 0, ?, 0, ?)`,
        [creditoId, quantidade, obsLimpa, agora]
      );
    });
  }

  public async converterItemComandaEmCredito(
    pedidoId: number,
    itemId: number,
    quantidade: number
  ): Promise<ResultadoConversaoItemCredito> {
    const agora = new Date().toISOString();

    return await executarEmTransacao(async (db) => {
      const pedidoCliente = await db.getFirstAsync<{ nome: string; status_pagamento: number }>(
        'SELECT c.nome, p.status_pagamento FROM clientes c INNER JOIN pedidos p ON p.id = c.pedido_id WHERE c.pedido_id = ?',
        [pedidoId]
      );
      if (!pedidoCliente || pedidoCliente.status_pagamento === 1) {
        throw new Error('Comanda não encontrada ou já finalizada.');
      }

      const item = await db.getFirstAsync<{
        id: number;
        produto_id: number;
        quantidade: number;
        estoque_baixado: number;
      }>(
        'SELECT id, produto_id, quantidade, estoque_baixado FROM itens_pedido WHERE id = ? AND pedido_id = ?',
        [itemId, pedidoId]
      );
      if (!item) {
        throw new Error('Item não encontrado na comanda.');
      }

      const jaConvRow = await db.getFirstAsync<{ total: number }>(
        `SELECT COALESCE(SUM(quantidade), 0) AS total
         FROM movimentacoes_credito
         WHERE item_pedido_id = ? AND tipo_movimentacao = 'CONVERSAO_ITEM_COMANDA' AND estornada = 0`,
        [item.id]
      );
      if ((jaConvRow?.total ?? 0) + quantidade > item.quantidade) {
        throw new Error(
          'A quantidade convertida em crédito não pode ultrapassar a quantidade lançada no item.'
        );
      }

      const produto = await db.getFirstAsync<{
        id: number;
        nome: string;
        quantidade_estoque: number;
      }>('SELECT id, nome, quantidade_estoque FROM produtos WHERE id = ?', [item.produto_id]);
      if (!produto) {
        throw new Error('Produto vinculado ao item não foi encontrado.');
      }

      const qtdDevolver = Math.min(item.estoque_baixado, quantidade);
      if (qtdDevolver > 0) {
        await db.runAsync('UPDATE itens_pedido SET estoque_baixado = ? WHERE id = ?', [
          Math.max(0, item.estoque_baixado - qtdDevolver),
          item.id,
        ]);
        await db.runAsync('UPDATE produtos SET quantidade_estoque = quantidade_estoque + ? WHERE id = ?', [
          qtdDevolver,
          produto.id,
        ]);
      }

      const chave = normalizarChaveCliente(pedidoCliente.nome);
      const existente = await db.getFirstAsync<{ id: number; quantidade_disponivel: number }>(
        "SELECT id, quantidade_disponivel FROM creditos WHERE chave_cliente = ? AND tipo = 'ITEM' AND produto_id = ?",
        [chave, produto.id]
      );

      let creditoId: number;
      let novaQtd: number;
      if (existente) {
        creditoId = existente.id;
        novaQtd = existente.quantidade_disponivel + quantidade;
        await db.runAsync(
          'UPDATE creditos SET quantidade_disponivel = ?, cliente_nome = ?, produto_nome = ?, atualizado_em = ? WHERE id = ?',
          [novaQtd, pedidoCliente.nome, produto.nome, agora, creditoId]
        );
      } else {
        novaQtd = quantidade;
        const res = await db.runAsync(
          `INSERT INTO creditos (chave_cliente, cliente_nome, tipo, saldo_valor, produto_id, produto_nome, quantidade_disponivel, criado_em, atualizado_em)
           VALUES (?, ?, 'ITEM', 0, ?, ?, ?, ?, ?)`,
          [chave, pedidoCliente.nome, produto.id, produto.nome, quantidade, agora, agora]
        );
        creditoId = res.lastInsertRowId;
      }

      await db.runAsync(
        `INSERT INTO movimentacoes_credito
          (credito_id, tipo_movimentacao, valor, quantidade, estoque_movimentado, pedido_id, item_pedido_id, observacao, estornada, data)
         VALUES (?, 'CONVERSAO_ITEM_COMANDA', 0, ?, ?, ?, ?, 'Guardado da comanda', 0, ?)`,
        [creditoId, quantidade, qtdDevolver, pedidoId, item.id, agora]
      );

      return {
        creditoId,
        produtoNome: produto.nome,
        quantidadeDisponivel: novaQtd,
        estoqueDevolvido: qtdDevolver,
      };
    });
  }

  public async resgatarCreditoItem(
    creditoId: number,
    quantidade: number,
    pedidoId?: number | null
  ): Promise<ResultadoResgateCreditoItem> {
    const agora = new Date().toISOString();

    return await executarEmTransacao(async (db) => {
      const credito = await db.getFirstAsync<{
        id: number;
        tipo: string;
        produto_id: number | null;
        produto_nome: string | null;
        quantidade_disponivel: number;
      }>('SELECT id, tipo, produto_id, produto_nome, quantidade_disponivel FROM creditos WHERE id = ?', [
        creditoId,
      ]);

      if (!credito || credito.tipo !== 'ITEM') {
        throw new Error('Crédito de item não encontrado.');
      }
      if (quantidade > credito.quantidade_disponivel) {
        throw new Error('Quantidade solicitada excede o crédito disponível deste item.');
      }

      let produtoNome = credito.produto_nome ?? 'Item';
      let estoqueAnterior = 0;
      let estoqueBaixado = 0;
      let estoqueAtual = 0;

      if (credito.produto_id !== null) {
        const produto = await db.getFirstAsync<{
          id: number;
          nome: string;
          quantidade_estoque: number;
        }>('SELECT id, nome, quantidade_estoque FROM produtos WHERE id = ?', [credito.produto_id]);

        if (produto) {
          produtoNome = produto.nome;
          estoqueAnterior = produto.quantidade_estoque;
          estoqueBaixado = Math.min(estoqueAnterior, quantidade);
          estoqueAtual = Math.max(0, estoqueAnterior - quantidade);

          await db.runAsync('UPDATE produtos SET quantidade_estoque = ? WHERE id = ?', [
            estoqueAtual,
            produto.id,
          ]);
        }
      }

      const novaQtd = credito.quantidade_disponivel - quantidade;
      await db.runAsync(
        'UPDATE creditos SET quantidade_disponivel = ?, produto_nome = ?, atualizado_em = ? WHERE id = ?',
        [novaQtd, produtoNome, agora, credito.id]
      );

      await db.runAsync(
        `INSERT INTO movimentacoes_credito
          (credito_id, tipo_movimentacao, valor, quantidade, estoque_movimentado, pedido_id, observacao, estornada, data)
         VALUES (?, 'RESGATE_ITEM', 0, ?, ?, ?, 'Entregue ao cliente', 0, ?)`,
        [credito.id, quantidade, estoqueBaixado, pedidoId ?? null, agora]
      );

      return {
        produtoNome,
        estoqueAnterior,
        estoqueAtual,
        quantidadeRestante: novaQtd,
      };
    });
  }

  public async estornarMovimentacao(movimentacaoId: number): Promise<void> {
    const agora = new Date().toISOString();

    await executarEmTransacao(async (db) => {
      const mov = await db.getFirstAsync<MovimentacaoSqliteRow>(
        'SELECT * FROM movimentacoes_credito WHERE id = ?',
        [movimentacaoId]
      );
      if (!mov) {
        throw new Error('Movimentação de crédito não encontrada.');
      }
      if (mov.estornada === 1) {
        throw new Error('Esta movimentação já foi estornada.');
      }

      const credito = await db.getFirstAsync<{
        id: number;
        saldo_valor: number;
        produto_id: number | null;
        quantidade_disponivel: number;
      }>('SELECT id, saldo_valor, produto_id, quantidade_disponivel FROM creditos WHERE id = ?', [
        mov.credito_id,
      ]);
      if (!credito) {
        throw new Error('Registro de crédito vinculado não encontrado.');
      }

      if (mov.tipo_movimentacao === 'ADICAO_DINHEIRO') {
        if (credito.saldo_valor < mov.valor) {
          throw new Error(
            'Não é possível estornar esta adição porque parte do saldo já foi utilizada. Estorne o uso primeiro.'
          );
        }
        await db.runAsync('UPDATE creditos SET saldo_valor = ?, atualizado_em = ? WHERE id = ?', [
          arredondarMoeda(credito.saldo_valor - mov.valor),
          agora,
          credito.id,
        ]);
      } else if (mov.tipo_movimentacao === 'USO_DINHEIRO') {
        await db.runAsync('UPDATE creditos SET saldo_valor = ?, atualizado_em = ? WHERE id = ?', [
          arredondarMoeda(credito.saldo_valor + mov.valor),
          agora,
          credito.id,
        ]);
        if (mov.pagamento_parcial_id !== null) {
          await db.runAsync('DELETE FROM pagamentos_parciais WHERE id = ?', [
            mov.pagamento_parcial_id,
          ]);
        }
      } else if (mov.tipo_movimentacao === 'ADICAO_ITEM') {
        if (credito.quantidade_disponivel < mov.quantidade) {
          throw new Error(
            'Não é possível estornar porque parte dessas unidades já foi resgatada. Estorne o resgate primeiro.'
          );
        }
        await db.runAsync(
          'UPDATE creditos SET quantidade_disponivel = ?, atualizado_em = ? WHERE id = ?',
          [credito.quantidade_disponivel - mov.quantidade, agora, credito.id]
        );
      } else if (mov.tipo_movimentacao === 'CONVERSAO_ITEM_COMANDA') {
        if (credito.quantidade_disponivel < mov.quantidade) {
          throw new Error(
            'Não é possível estornar porque parte dessas unidades já foi resgatada. Estorne o resgate primeiro.'
          );
        }
        await db.runAsync(
          'UPDATE creditos SET quantidade_disponivel = ?, atualizado_em = ? WHERE id = ?',
          [credito.quantidade_disponivel - mov.quantidade, agora, credito.id]
        );
        if (credito.produto_id !== null && mov.estoque_movimentado > 0) {
          const prod = await db.getFirstAsync<{ quantidade_estoque: number }>(
            'SELECT quantidade_estoque FROM produtos WHERE id = ?',
            [credito.produto_id]
          );
          if (prod) {
            const qtdRebaixar = Math.min(prod.quantidade_estoque, mov.estoque_movimentado);
            if (qtdRebaixar > 0) {
              await db.runAsync('UPDATE produtos SET quantidade_estoque = ? WHERE id = ?', [
                Math.max(0, prod.quantidade_estoque - qtdRebaixar),
                credito.produto_id,
              ]);
              if (mov.item_pedido_id !== null) {
                await db.runAsync(
                  'UPDATE itens_pedido SET estoque_baixado = estoque_baixado + ? WHERE id = ?',
                  [qtdRebaixar, mov.item_pedido_id]
                );
              }
            }
          }
        }
      } else if (mov.tipo_movimentacao === 'RESGATE_ITEM') {
        await db.runAsync(
          'UPDATE creditos SET quantidade_disponivel = ?, atualizado_em = ? WHERE id = ?',
          [credito.quantidade_disponivel + mov.quantidade, agora, credito.id]
        );
        if (credito.produto_id !== null && mov.estoque_movimentado > 0) {
          await db.runAsync(
            'UPDATE produtos SET quantidade_estoque = quantidade_estoque + ? WHERE id = ?',
            [mov.estoque_movimentado, credito.produto_id]
          );
        }
      }

      await db.runAsync('UPDATE movimentacoes_credito SET estornada = 1 WHERE id = ?', [mov.id]);
    });
  }
}
