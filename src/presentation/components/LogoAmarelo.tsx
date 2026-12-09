import React, { useState } from 'react';
import { Image, ImageSourcePropType, StyleSheet, Text, View } from 'react-native';
import { colors } from '../../theme/colors';

const LOGO_PADRAO: ImageSourcePropType = require('../../../assets/logo.png');

interface LogoAmareloProps {
  source?: ImageSourcePropType | null;
  tamanho?: number;
}

export const LogoAmarelo: React.FC<LogoAmareloProps> = ({
  source = LOGO_PADRAO,
  tamanho = 148,
}) => {
  const [falhaAoCarregar, setFalhaAoCarregar] = useState(false);
  const exibirImagem = Boolean(source) && !falhaAoCarregar;

  if (exibirImagem && source) {
    return (
      <View style={[styles.containerImagem, { width: tamanho, height: tamanho }]}>
        <Image
          source={source}
          style={styles.imagem}
          resizeMode="contain"
          onError={() => setFalhaAoCarregar(true)}
          accessibilityLabel="Logo Amarelo"
        />
      </View>
    );
  }

  return (
    <View
      style={[
        styles.containerFallback,
        { width: tamanho, height: tamanho, borderRadius: Math.round(tamanho * 0.25) },
      ]}
    >
      <View style={styles.fallback}>
        <Text style={styles.iconeFallback}>🍻</Text>
        <Text style={styles.monogramaFallback}>AMARELO</Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  containerImagem: {
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  containerFallback: {
    alignSelf: 'center',
    backgroundColor: colors.primarySoft,
    borderWidth: 1.5,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    marginBottom: 12,
    padding: 8,
  },
  imagem: {
    width: '100%',
    height: '100%',
  },
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconeFallback: {
    fontSize: 34,
    lineHeight: 38,
  },
  monogramaFallback: {
    marginTop: 2,
    fontSize: 10,
    fontWeight: 'bold',
    letterSpacing: 1,
    color: colors.onPrimary,
  },
});
