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
  const subtotal = cliente.getTotalConsumo();
  const totalUnidades = pedido.getTotalUnidadesItens();
  const derrotasPendentes = pedido.getDerrotasPurrinhaPendentes();
  const derrotasPagas = pedido.getDerrotasPurrinhaPagas();

  const partesResumo: string[] = [];
  if (totalUnidades > 0) {
    partesResumo.push(`${totalUnidades} un.`);
  }
  if (derrotasPendentes > 0) {
    partesResumo.push(
      `${derrotasPendentes} ${derrotasPendentes === 1 ? 'purrinha' : 'purrinhas'}`
    );
  }

  let textoResumo = 'Sem consumo';
  if (partesResumo.length > 0) {
    textoResumo = partesResumo.join(' • ');
  } else if (derrotasPagas > 0) {
    textoResumo = 'Purrinha quitada';
  }

  return (
    <TouchableOpacity
      style={styles.card}
      activeOpacity={0.8}
      disabled={desabilitado}
      onPress={() => aoClicarNoCard(cliente)}
    >
      <View style={styles.cabecalho}>
        <Text style={styles.nomeCliente} numberOfLines={1}>
          {cliente.getNome()}
        </Text>

        <TouchableOpacity
          style={styles.areaToqueBolinha}
          disabled={desabilitado}
          onPress={() => aoMarcarComoPago(cliente)}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityLabel={`Marcar conta de ${cliente.getNome()} como paga`}
        >
          <View style={styles.bolinhaPagamento} />
        </TouchableOpacity>
      </View>

      <View style={styles.corpo}>
        <Text style={styles.resumoItens} numberOfLines={1}>
          {textoResumo}
        </Text>

        <Text style={styles.valorSubtotal}>{formatarMoeda(subtotal)}</Text>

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
    minHeight: 132,
    justifyContent: 'space-between',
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
  nomeCliente: {
    fontWeight: 'bold',
    fontSize: 15,
    color: '#2E7D32',
    flex: 1,
    marginRight: 8,
    textTransform: 'uppercase',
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
  corpo: {
    padding: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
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
