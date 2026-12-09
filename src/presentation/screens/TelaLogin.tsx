import React, { useState } from 'react';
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
import { fazerLogin, traduzirErroAuth } from '../../data/supabase/authService';
import { lerConfiguracaoSupabase } from '../../data/supabase/supabaseClient';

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
    >
      <ScrollView
        contentContainerStyle={styles.scrollConteudo}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.card}>
          <Text style={styles.icone}>🍻</Text>
          <Text style={styles.titulo}>GERENCIADOR DE BAR</Text>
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
            placeholderTextColor="#9E9E9E"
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
          />

          <Text style={styles.label}>Senha</Text>
          <View style={styles.containerSenha}>
            <TextInput
              style={styles.inputSenha}
              placeholder="Digite sua senha"
              placeholderTextColor="#9E9E9E"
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
              <ActivityIndicator color="#FFFFFF" />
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
    backgroundColor: '#F5F5F5',
  },
  scrollConteudo: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 24,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    elevation: 3,
  },
  icone: {
    fontSize: 44,
    textAlign: 'center',
    marginBottom: 8,
  },
  titulo: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#2E7D32',
    textAlign: 'center',
    letterSpacing: 0.5,
  },
  subtitulo: {
    fontSize: 13,
    color: '#616161',
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 20,
    lineHeight: 19,
  },
  caixaAvisoSessao: {
    backgroundColor: '#FFF3E0',
    borderWidth: 1,
    borderColor: '#FFB74D',
    borderRadius: 8,
    padding: 10,
    marginBottom: 14,
  },
  textoAvisoSessao: {
    color: '#E65100',
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  caixaAvisoErro: {
    backgroundColor: '#FFEBEE',
    borderWidth: 1,
    borderColor: '#EF9A9A',
    borderRadius: 8,
    padding: 10,
    marginBottom: 14,
  },
  textoAvisoErro: {
    color: '#C62828',
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: '#424242',
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: '#BDBDBD',
    borderRadius: 8,
    paddingHorizontal: 12,
    height: 48,
    fontSize: 16,
    color: '#212121',
    marginBottom: 14,
    backgroundColor: '#FAFAFA',
  },
  containerSenha: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#BDBDBD',
    borderRadius: 8,
    backgroundColor: '#FAFAFA',
    marginBottom: 18,
  },
  inputSenha: {
    flex: 1,
    height: 48,
    paddingHorizontal: 12,
    fontSize: 16,
    color: '#212121',
  },
  botaoOlho: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  textoBotaoOlho: {
    fontSize: 11,
    fontWeight: 'bold',
    color: '#2E7D32',
  },
  botaoEntrar: {
    backgroundColor: '#2E7D32',
    height: 50,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  botaoDesabilitado: {
    opacity: 0.55,
  },
  textoBotaoEntrar: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: 'bold',
    letterSpacing: 0.5,
  },
  rodapeInfo: {
    marginTop: 16,
    fontSize: 12,
    color: '#757575',
    textAlign: 'center',
    lineHeight: 17,
  },
});
