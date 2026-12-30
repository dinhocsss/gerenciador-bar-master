import React from 'react';
import { StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { isAmbienteDesenvolvimento } from '../../data/supabase/supabaseClient';
import { colors } from '../../theme/colors';

interface SeloAmbienteDevProps {
  variante?: 'selo' | 'faixa';
  style?: StyleProp<ViewStyle>;
}

export const SeloAmbienteDev: React.FC<SeloAmbienteDevProps> = ({
  variante = 'selo',
  style,
}) => {
  if (!isAmbienteDesenvolvimento()) {
    return null;
  }

  if (variante === 'faixa') {
    return (
      <View style={[styles.faixa, style]} accessibilityRole="text">
        <MaterialCommunityIcons name="flask-outline" size={14} color={colors.primary} />
        <Text style={styles.textoFaixa}>AMBIENTE DEV • BANCO DE TESTES</Text>
      </View>
    );
  }

  return (
    <View style={[styles.selo, style]} accessibilityRole="text">
      <MaterialCommunityIcons name="flask-outline" size={14} color={colors.warning} />
      <Text style={styles.textoSelo}>AMBIENTE DEV</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  selo: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: 6,
    backgroundColor: colors.warningSoft,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  textoSelo: {
    fontSize: 11,
    fontWeight: 'bold',
    letterSpacing: 0.8,
    color: colors.warning,
  },
  faixa: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.toastBackground,
    paddingVertical: 4,
    paddingHorizontal: 12,
  },
  textoFaixa: {
    fontSize: 11,
    fontWeight: 'bold',
    letterSpacing: 0.7,
    color: colors.primary,
  },
});
