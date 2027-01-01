import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  ScrollView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fazerLogin, traduzirErroAuth } from '../../data/supabase/authService';
import { lerConfiguracaoSupabase } from '../../data/supabase/supabaseClient';
import { LogoAmarelo } from '../components/LogoAmarelo';
import { SeloAmbienteDev } from '../components/SeloAmbienteDev';
import { colors } from '../../theme/colors';

interface TelaLoginProps {
  avisoSessao?: string | null;
  erroConfiguracao?: string | null;
  aoLimparAvisoSessao?: () => void;
}

export const TelaLogin: React.FC<TelaLoginProps> = ({
  avisoSessao = null,
  erroConfiguracao = null,
  aoLimparAvisoSessao,
}) => {
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [erroLogin, setErroLogin] = useState<string | null>(null);
  const insets = useSafeAreaInsets();
  const senhaInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const handleEntrar = async () => {
    if (carregando) return;

    const configAtual = lerConfiguracaoSupabase();
    if (!configAtual.configurado) {
      setErroLogin(
        configAtual.erroConfiguracao ??
          erroConfiguracao ??
          'Configuração do Supabase ausente no arquivo .env.'
      );
      return;
    }

    setErroLogin(null);
    aoLimparAvisoSessao?.();
    setCarregando(true);

    try {
      await fazerLogin(email, senha);
    } catch (erro: unknown) {
      setErroLogin(traduzirErroAuth(erro));
    } finally {
      setCarregando(false);
    }
  };

  const mensagemErroExibida = erroLogin ?? erroConfiguracao;

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={0}
    >
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollConteudo,
          { paddingBottom: Math.max(insets.bottom, 24) },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.card}>
          <SeloAmbienteDev variante="selo" style={styles.containerSeloDev} />
          <LogoAmarelo tamanho={172} />
          <Text style={styles.subtitulo}>
            Faça login para acessar as comandas, o estoque e o placar da Purrinha.
          </Text>

          {!mensagemErroExibida && avisoSessao && (
            <View style={styles.caixaAvisoSessao}>
              <Text style={styles.textoAvisoSessao}>{avisoSessao}</Text>
            </View>
          )}

          {mensagemErroExibida && (
            <View style={styles.caixaAvisoErro}>
              <Text style={styles.textoAvisoErro}>{mensagemErroExibida}</Text>
            </View>
          )}

          <Text style={styles.label}>E-mail</Text>
          <TextInput
            style={styles.input}
            placeholder="dono@bar.com"
            placeholderTextColor={colors.textSecondary}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            keyboardType="email-address"
            editable={!carregando}
            value={email}
            onChangeText={(texto) => {
              setEmail(texto);
              if (erroLogin) setErroLogin(null);
            }}
            returnKeyType="next"
            blurOnSubmit={false}
            onSubmitEditing={() => {
              senhaInputRef.current?.focus();
            }}
          />

          <Text style={styles.label}>Senha</Text>
          <View style={styles.containerSenha}>
            <TextInput
              ref={senhaInputRef}
              style={styles.inputSenha}
              placeholder="Digite sua senha"
              placeholderTextColor={colors.textSecondary}
              secureTextEntry={!mostrarSenha}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="password"
              editable={!carregando}
              value={senha}
              onChangeText={(texto) => {
                setSenha(texto);
                if (erroLogin) setErroLogin(null);
              }}
              returnKeyType="done"
              onSubmitEditing={() => {
                void handleEntrar();
              }}
            />
            <TouchableOpacity
              style={styles.botaoOlho}
              disabled={carregando}
              onPress={() => setMostrarSenha((prev) => !prev)}
            >
              <Text style={styles.textoBotaoOlho}>{mostrarSenha ? 'OCULTAR' : 'VER'}</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={[styles.botaoEntrar, carregando && styles.botaoDesabilitado]}
            activeOpacity={0.85}
            disabled={carregando}
            onPress={() => {
              void handleEntrar();
            }}
          >
            {carregando ? (
              <ActivityIndicator color={colors.onPrimary} />
            ) : (
              <Text style={styles.textoBotaoEntrar}>ENTRAR</Text>
            )}
          </TouchableOpacity>

          <Text style={styles.rodapeInfo}>
            Acesso restrito. Novas contas são criadas pelo administrador no painel do Supabase.
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scroll: {
    flex: 1,
  },
  scrollConteudo: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 24,
    borderWidth: 1,
    borderColor: colors.border,
    elevation: 2,
  },
  containerSeloDev: {
    marginBottom: 8,
  },
  subtitulo: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 20,
    lineHeight: 19,
  },
  caixaAvisoSessao: {
    backgroundColor: colors.warningSoft,
    borderWidth: 1,
    borderColor: colors.warningBorder,
    borderRadius: 8,
    padding: 10,
    marginBottom: 14,
  },
  textoAvisoSessao: {
    color: colors.warning,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  caixaAvisoErro: {
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: colors.dangerBorder,
    borderRadius: 8,
    padding: 10,
    marginBottom: 14,
  },
  textoAvisoErro: {
    color: colors.danger,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    height: 48,
    fontSize: 16,
    color: colors.textPrimary,
    marginBottom: 14,
    backgroundColor: colors.surface,
  },
  containerSenha: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    marginBottom: 18,
  },
  inputSenha: {
    flex: 1,
    height: 48,
    paddingHorizontal: 12,
    fontSize: 16,
    color: colors.textPrimary,
  },
  botaoOlho: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  textoBotaoOlho: {
    fontSize: 11,
    fontWeight: 'bold',
    color: colors.textSecondary,
  },
  botaoEntrar: {
    backgroundColor: colors.primary,
    height: 50,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botaoDesabilitado: {
    opacity: 0.55,
  },
  textoBotaoEntrar: {
    color: colors.onPrimary,
    fontSize: 15,
    fontWeight: 'bold',
    letterSpacing: 0.6,
  },
  rodapeInfo: {
    marginTop: 16,
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: 17,
  },
});
