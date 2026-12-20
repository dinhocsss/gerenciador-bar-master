import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Cliente } from '../../domain/entities/Cliente';
import { ResumoCreditoCliente } from '../../domain/entities/Credito';
import { formatarMoeda } from '../../domain/utils/moeda';
import { colors } from '../../theme/colors';

interface CardClienteProps {
  cliente: Cliente;
  resumoCredito?: ResumoCreditoCliente | null;
  rotuloBotaoPurrinha?: string;
  desabilitado?: boolean;
  aoClicarNoCard: (cliente: Cliente) => void;
  aoMarcarComoPago: (cliente: Cliente) => void;
  aoPerderPurrinha: (cliente: Cliente) => void;
}

export const CardCliente: React.FC<CardClienteProps> = ({
  cliente,
  resumoCredito = null,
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

  const partesCredito: string[] = [];
  if (resumoCredito && resumoCredito.saldoDinheiro > 0) {
    partesCredito.push(formatarMoeda(resumoCredito.saldoDinheiro));
  }
  if (resumoCredito && resumoCredito.totalUnidadesItens > 0) {
    partesCredito.push(`${resumoCredito.totalUnidadesItens} un.`);
  }
  const textoCreditoCard = partesCredito.length > 0 ? `💳 Crédito: ${partesCredito.join(' + ')}` : null;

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

        {textoCreditoCard && (
          <View style={styles.badgeCredito}>
            <Text style={styles.textoBadgeCredito} numberOfLines={1}>
              {textoCreditoCard}
            </Text>
          </View>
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
    backgroundColor: colors.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    elevation: 2,
    minHeight: 142,
    justifyContent: 'space-between',
  },
  cardAtrasado: {
    borderColor: colors.danger,
    borderWidth: 1.5,
  },
  cardPenduradoHoje: {
    borderColor: colors.warning,
    borderWidth: 1.5,
  },
  cabecalho: {
    backgroundColor: colors.primarySoft,
    paddingVertical: 8,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  cabecalhoAtrasado: {
    backgroundColor: colors.dangerSoft,
    borderBottomColor: colors.dangerBorder,
  },
  cabecalhoPenduradoHoje: {
    backgroundColor: colors.warningSoft,
    borderBottomColor: colors.warningBorder,
  },
  nomeCliente: {
    fontWeight: 'bold',
    fontSize: 15,
    color: colors.onPrimary,
    flex: 1,
    marginRight: 8,
    textTransform: 'uppercase',
  },
  nomeClienteAtrasado: {
    color: colors.danger,
  },
  nomeClientePenduradoHoje: {
    color: colors.warning,
  },
  areaToqueBolinha: {
    padding: 2,
  },
  bolinhaPagamento: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: colors.onPrimary,
    backgroundColor: colors.surface,
  },
  bolinhaPagamentoAtrasado: {
    borderColor: colors.danger,
  },
  bolinhaPagamentoPenduradoHoje: {
    borderColor: colors.warning,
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
    backgroundColor: colors.dangerSoft,
    borderColor: colors.dangerBorder,
  },
  badgePenduradoHoje: {
    backgroundColor: colors.warningSoft,
    borderColor: colors.warningBorder,
  },
  textoBadgeStatus: {
    fontSize: 10,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  textoBadgeAtraso: {
    color: colors.danger,
  },
  textoBadgePenduradoHoje: {
    color: colors.warning,
  },
  resumoItens: {
    fontSize: 12,
    color: colors.textSecondary,
    marginBottom: 4,
  },
  valorSubtotal: {
    fontSize: 18,
    fontWeight: 'bold',
    color: colors.textPrimary,
  },
  valorSubtotalAtrasado: {
    color: colors.danger,
  },
  valorSubtotalPenduradoHoje: {
    color: colors.warning,
  },
  textoPagoParcial: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.success,
    marginTop: 2,
  },
  badgeCredito: {
    marginTop: 5,
    backgroundColor: colors.successSoft,
    borderWidth: 1,
    borderColor: colors.successBorder,
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 2,
    maxWidth: '100%',
  },
  textoBadgeCredito: {
    fontSize: 10,
    fontWeight: 'bold',
    color: colors.success,
  },
  botaoPurrinha: {
    marginTop: 8,
    backgroundColor: colors.primarySoft,
    borderWidth: 1,
    borderColor: colors.primary,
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
    color: colors.onPrimary,
  },
});
