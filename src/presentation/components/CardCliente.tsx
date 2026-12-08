import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Cliente } from '../../domain/entities/Cliente';
import { formatarMoeda } from '../../domain/utils/moeda';

interface CardClienteProps {
  cliente: Cliente;
  rotuloBotaoPurrinha?: string;
  desabilitado?: boolean;
  aoClicarNoCard: (cliente: Cliente) => void;
  aoMarcarComoPago: (cliente: Cliente) => void;
  aoPerderPurrinha: (cliente: Cliente) => void;
}

export const CardCliente: React.FC<CardClienteProps> = ({
  cliente,
  rotuloBotaoPurrinha = '🎲 Purrinha',
  desabilitado = false,
  aoClicarNoCard,
  aoMarcarComoPago,
  aoPerderPurrinha,
}) => {
  const pedido = cliente.getPedido();
  const saldoRestante = cliente.getSaldoRestante();
  const valorPagoParcial = cliente.getTotalPagoParcial();
  const pendurado = cliente.isPendurado();
  const diasEmAtraso = cliente.getDiasEmAtraso();
  const emAtraso = diasEmAtraso >= 1;
  const penduradoHoje = pendurado && !emAtraso;

  const totalUnidades = pedido.getTotalUnidadesItens();
  const derrotasPendentes = pedido.getDerrotasPurrinhaPendentes();

  const partesResumo: string[] = [];
  if (totalUnidades > 0) {
    partesResumo.push(`${totalUnidades} un.`);
  }
  if (derrotasPendentes > 0) {
    partesResumo.push(
      `${derrotasPendentes} ${derrotasPendentes === 1 ? 'purrinha' : 'purrinhas'}`
    );
  }

  const textoResumo = partesResumo.length > 0 ? partesResumo.join(' • ') : 'Sem consumo';

  const textoEtiqueta = pendurado
    ? emAtraso
      ? `⏰ PAGAR DEPOIS • ${diasEmAtraso} ${diasEmAtraso === 1 ? 'dia em atraso' : 'dias em atraso'}`
      : '⏳ PAGAR DEPOIS • Hoje'
    : emAtraso
      ? `⏰ ${diasEmAtraso} ${diasEmAtraso === 1 ? 'dia em atraso' : 'dias em atraso'}`
      : null;

  return (
    <TouchableOpacity
      style={[
        styles.card,
        emAtraso && styles.cardAtrasado,
        penduradoHoje && styles.cardPenduradoHoje,
      ]}
      activeOpacity={0.8}
      disabled={desabilitado}
      onPress={() => aoClicarNoCard(cliente)}
    >
      <View
        style={[
          styles.cabecalho,
          emAtraso && styles.cabecalhoAtrasado,
          penduradoHoje && styles.cabecalhoPenduradoHoje,
        ]}
      >
        <Text
          style={[
            styles.nomeCliente,
            emAtraso && styles.nomeClienteAtrasado,
            penduradoHoje && styles.nomeClientePenduradoHoje,
          ]}
          numberOfLines={1}
        >
          {cliente.getNome()}
        </Text>

        <TouchableOpacity
          style={styles.areaToqueBolinha}
          disabled={desabilitado}
          onPress={() => aoMarcarComoPago(cliente)}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityLabel={`Marcar conta de ${cliente.getNome()} como paga`}
        >
          <View
            style={[
              styles.bolinhaPagamento,
              emAtraso && styles.bolinhaPagamentoAtrasado,
              penduradoHoje && styles.bolinhaPagamentoPenduradoHoje,
            ]}
          />
        </TouchableOpacity>
      </View>

      <View style={styles.corpo}>
        {textoEtiqueta && (
          <View
            style={[
              styles.badgeStatus,
              emAtraso ? styles.badgeAtraso : styles.badgePenduradoHoje,
            ]}
          >
            <Text
              style={[
                styles.textoBadgeStatus,
                emAtraso ? styles.textoBadgeAtraso : styles.textoBadgePenduradoHoje,
              ]}
              numberOfLines={2}
            >
              {textoEtiqueta}
            </Text>
          </View>
        )}

        <Text style={styles.resumoItens} numberOfLines={1}>
          {textoResumo}
        </Text>

        <Text
          style={[
            styles.valorSubtotal,
            emAtraso && styles.valorSubtotalAtrasado,
            penduradoHoje && styles.valorSubtotalPenduradoHoje,
          ]}
        >
          {formatarMoeda(saldoRestante)}
        </Text>

        {valorPagoParcial > 0 && (
          <Text style={styles.textoPagoParcial} numberOfLines={1}>
            Já pago: {formatarMoeda(valorPagoParcial)}
          </Text>
        )}

        <TouchableOpacity
          style={[styles.botaoPurrinha, desabilitado && styles.botaoDesabilitado]}
          disabled={desabilitado}
          onPress={() => aoPerderPurrinha(cliente)}
        >
          <Text style={styles.textoBotaoPurrinha}>{rotuloBotaoPurrinha}</Text>
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    flex: 1,
    margin: 6,
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#C8E6C9',
    overflow: 'hidden',
    elevation: 2,
    minHeight: 142,
    justifyContent: 'space-between',
  },
  cardAtrasado: {
    borderColor: '#E53935',
    borderWidth: 1.5,
  },
  cardPenduradoHoje: {
    borderColor: '#FB8C00',
    borderWidth: 1.5,
  },
  cabecalho: {
    backgroundColor: '#E8F5E9',
    paddingVertical: 8,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#C8E6C9',
  },
  cabecalhoAtrasado: {
    backgroundColor: '#FFEBEE',
    borderBottomColor: '#FFCDD2',
  },
  cabecalhoPenduradoHoje: {
    backgroundColor: '#FFF3E0',
    borderBottomColor: '#FFCC80',
  },
  nomeCliente: {
    fontWeight: 'bold',
    fontSize: 15,
    color: '#2E7D32',
    flex: 1,
    marginRight: 8,
    textTransform: 'uppercase',
  },
  nomeClienteAtrasado: {
    color: '#C62828',
  },
  nomeClientePenduradoHoje: {
    color: '#E65100',
  },
  areaToqueBolinha: {
    padding: 2,
  },
  bolinhaPagamento: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: '#2E7D32',
    backgroundColor: '#FFFFFF',
  },
  bolinhaPagamentoAtrasado: {
    borderColor: '#C62828',
  },
  bolinhaPagamentoPenduradoHoje: {
    borderColor: '#E65100',
  },
  corpo: {
    padding: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
  },
  badgeStatus: {
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
    marginBottom: 5,
    alignSelf: 'stretch',
    alignItems: 'center',
  },
  badgeAtraso: {
    backgroundColor: '#FFEBEE',
    borderColor: '#EF9A9A',
  },
  badgePenduradoHoje: {
    backgroundColor: '#FFF3E0',
    borderColor: '#FFB74D',
  },
  textoBadgeStatus: {
    fontSize: 10,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  textoBadgeAtraso: {
    color: '#C62828',
  },
  textoBadgePenduradoHoje: {
    color: '#E65100',
  },
  resumoItens: {
    fontSize: 12,
    color: '#757575',
    marginBottom: 4,
  },
  valorSubtotal: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#212121',
  },
  valorSubtotalAtrasado: {
    color: '#B71C1C',
  },
  valorSubtotalPenduradoHoje: {
    color: '#E65100',
  },
  textoPagoParcial: {
    fontSize: 11,
    fontWeight: '600',
    color: '#2E7D32',
    marginTop: 2,
  },
  botaoPurrinha: {
    marginTop: 8,
    backgroundColor: '#FFF3E0',
    borderWidth: 1,
    borderColor: '#FFB74D',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 12,
  },
  botaoDesabilitado: {
    opacity: 0.5,
  },
  textoBotaoPurrinha: {
    fontSize: 11,
    fontWeight: 'bold',
    color: '#E65100',
  },
});
