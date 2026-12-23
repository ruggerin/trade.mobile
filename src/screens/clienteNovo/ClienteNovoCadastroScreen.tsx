import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, FlatList, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View, type KeyboardTypeOptions } from 'react-native';
import { Text, TextInput } from '../../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  buscarCadastroFotoCnpjLigado,
  buscarCadastroRedeLigado,
  buscarClienteNovo,
  buscarOrcamentoParaPendente,
  consultarCnpj,
  corrigirClienteNovo,
  criarClienteNovo,
  enviarCartaoCnpjClienteNovo,
  enviarFachadaClienteNovo,
  lerCartaoCnpj,
  listarRamosAtividade,
  listarRedesClienteNovo,
  type ClienteNovo,
} from '../../lib/api/clientesNovos';
import { buscarCondicoesPagamento } from '../../lib/api/condicoesPagamento';
import { useAuth } from '../../lib/auth/AuthContext';
import {
  aplicarLeituraCartao,
  DIAS_RECEBIMENTO,
  documentoValido,
  lerConsulta,
  mascararDocumento,
  mascararHora,
  montarPayload,
  pendenciasDoPasso,
  PASSOS,
  preencherDaReceita,
  rascunhoVazio,
  textoRecebimento,
  type DiaRecebimento,
  type Passo,
  type RascunhoClienteNovo,
  type ResultadoConsulta,
} from '../../lib/clienteNovo';
import { comprimirFoto } from '../../lib/compressaoFoto';
import { ehErroTransitorio } from '../../lib/db/database';
import { copiarImagemParaArmazenamentoPersistente } from '../../lib/db/filaRegistros';
import { criarClienteNovoLocal } from '../../lib/db/filaClientesNovos';
import { processarFilaEnvio } from '../../lib/filaEnvio';
import { obterLocalizacaoAtual, PermissaoLocalizacaoNegadaError } from '../../lib/location/useLocalizacaoAtual';
import { useEstaOnline } from '../../lib/network';
import { mensagemErroPedido } from '../../lib/pedidoVenda';
import { gerarUuidLocal } from '../../lib/uuid';
import type { NavegacaoClienteNovo } from '../../navigation/rotasClienteNovo';
import { cores, espaco, raio, tipografia } from '../../theme';
import { Aviso, Botao, Cartao, dataHora, LinhaValor, moedaBR, Rodape, TopoTicket, ui } from '../posVenda/ui';

type Props = NativeStackScreenProps<NavegacaoClienteNovo, 'ClienteNovoCadastro'>;

/** GPS acima disso: o check-in vai medir mal; o vendedor é avisado para marcar de novo na porta. */
const PRECISAO_BOA_M = 30;

// Cliente novo em 4 passos (docs/147, protótipo V2 "CadastroCnpj/Contato/Local/Revisar"): CNPJ com a
// consulta do servidor, contato e condições pedidas, GPS na porta e foto da fachada, revisar e enviar.
// Sem internet, o cadastro vai para a fila do aparelho (uuid_aparelho) e sobe sozinho. Com
// `corrigirId`, os mesmos passos corrigem o que o escritório pediu (CNPJ travado, só com internet).
// docs/195: "Fotografar cartão CNPJ" no passo CNPJ (PEDIDO_VENDA_CADASTRO_FOTO_CNPJ; com internet e a
// IA da empresa, a foto preenche CNPJ e razão social para conferir; sem, vai só como anexo) e a Rede
// no passo Contato (PEDIDO_VENDA_CADASTRO_REDE).
export function ClienteNovoCadastroScreen({ navigation, route }: Props) {
  const corrigirId = route.params?.corrigirId;
  const { usuario } = useAuth();
  const online = useEstaOnline();
  const queryClient = useQueryClient();
  const [passo, setPasso] = useState<Passo>(0);
  const [r, setR] = useState<RascunhoClienteNovo>(rascunhoVazio);
  const [consulta, setConsulta] = useState<ResultadoConsulta | 'semRede' | 'semReceita' | null>(null);
  const [consultando, setConsultando] = useState(false);
  const [marcando, setMarcando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erroEnvio, setErroEnvio] = useState<string | null>(null);
  const [fotoTrocada, setFotoTrocada] = useState(false);
  const [cartaoTrocado, setCartaoTrocado] = useState(false);
  const [lendoCartao, setLendoCartao] = useState(false);
  const uuidAparelho = useRef(gerarUuidLocal()).current;
  const scroll = useRef<ScrollView>(null);

  const original = useQuery({ queryKey: ['clientes-novos', corrigirId], queryFn: () => buscarClienteNovo(corrigirId!), enabled: !!corrigirId });
  const orcamentoQuery = useQuery({ queryKey: ['cliente-novo-orcamento-pendente'], queryFn: buscarOrcamentoParaPendente });
  const redeQuery = useQuery({ queryKey: ['cliente-novo-rede'], queryFn: buscarCadastroRedeLigado });
  const fotoCnpjQuery = useQuery({ queryKey: ['cliente-novo-foto-cnpj'], queryFn: buscarCadastroFotoCnpjLigado });
  const comRede = redeQuery.data === true;
  const comFotoCnpj = fotoCnpjQuery.data === true;
  useEffect(() => {
    if (original.data) setR(rascunhoDoCadastro(original.data));
  }, [original.data]);

  const mudar = (campos: Partial<RascunhoClienteNovo>) => setR((atual) => ({ ...atual, ...campos }));
  const bloqueado = consulta !== null && typeof consulta === 'object' && consulta.tipo !== 'livre';
  const falta = pendenciasDoPasso(r, passo);
  const precisaConsultar = !corrigirId && passo === 0 && online && consulta === null;

  async function consultar() {
    if (!documentoValido(r.cnpj)) return Alert.alert('CNPJ inválido', 'Confira os números: o dígito verificador não bate.');
    setConsultando(true);
    try {
      const c = await consultarCnpj(r.cnpj.replace(/\D/g, ''));
      const comReceita = c.consulta_disponivel ? preencherDaReceita(r, c.receita) : r;
      setR(comReceita);
      const lido = lerConsulta(c, comReceita.situacaoCadastral);
      setConsulta(lido.tipo === 'livre' && !c.consulta_disponivel ? 'semReceita' : lido);
    } catch (err) {
      if (ehErroTransitorio(err) || !online) setConsulta('semRede');
      else Alert.alert('Não foi possível consultar', mensagemErroPedido(err, 'Tente de novo.'));
    } finally {
      setConsultando(false);
    }
  }

  async function marcarPosicao() {
    setMarcando(true);
    try {
      const p = await obterLocalizacaoAtual();
      mudar({ gps: { latitude: p.latitude, longitude: p.longitude, precisao: p.precisaoMetros != null ? Math.round(p.precisaoMetros) : null, em: new Date().toISOString() } });
    } catch (err) {
      Alert.alert(
        'Não foi possível marcar',
        err instanceof PermissaoLocalizacaoNegadaError ? 'Sem permissão de localização. Ative nas configurações do aparelho.' : 'O GPS não respondeu. Vá para a frente da loja, longe de teto, e tente de novo.',
      );
    } finally {
      setMarcando(false);
    }
  }

  async function fotografar() {
    const permissao = await ImagePicker.requestCameraPermissionsAsync();
    if (!permissao.granted) return Alert.alert('Sem permissão da câmera', 'Ative nas configurações do aparelho.');
    const foto = await ImagePicker.launchCameraAsync({ quality: 0.7 });
    if (foto.canceled || !foto.assets[0]) return;
    // Copiada para a pasta do app: a fila pode ficar horas sem rede e o cache do sistema é limpo.
    const persistente = await copiarImagemParaArmazenamentoPersistente(await comprimirFoto(foto.assets[0]));
    mudar({ fotoUri: persistente, fotoEm: new Date().toISOString() });
    setFotoTrocada(true);
  }

  /** Cartão CNPJ (docs/195): a foto fica no aparelho; com internet, a IA da empresa tenta ler. */
  async function fotografarCartao() {
    const permissao = await ImagePicker.requestCameraPermissionsAsync();
    if (!permissao.granted) return Alert.alert('Sem permissão da câmera', 'Ative nas configurações do aparelho.');
    const foto = await ImagePicker.launchCameraAsync({ quality: 0.8 });
    if (foto.canceled || !foto.assets[0]) return;
    const persistente = await copiarImagemParaArmazenamentoPersistente(await comprimirFoto(foto.assets[0]));
    mudar({ cartaoUri: persistente, cartaoEm: new Date().toISOString(), cartaoLeitura: null });
    setCartaoTrocado(true);
    if (!online || corrigirId) return;
    setLendoCartao(true);
    try {
      const leitura = await lerCartaoCnpj(persistente);
      setR((atual) => {
        const { rascunho, mudouCnpj } = aplicarLeituraCartao(atual, leitura);
        if (mudouCnpj) setConsulta(null);
        return rascunho;
      });
    } catch {
      mudar({
        cartaoLeitura: { lida: false, motivo: 'erro', mensagem: 'Não deu para ler o cartão agora: a foto vai como anexo. Preencha os dados.', cnpj: null, cnpj_formatado: null, razao_social: null, fantasia: null, provedor: null, modelo: null },
      });
    } finally {
      setLendoCartao(false);
    }
  }

  function irPara(p: Passo) {
    setErroEnvio(null);
    setPasso(p);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }

  function continuar() {
    if (precisaConsultar) return void consultar();
    if (bloqueado || falta.length) return;
    irPara((passo + 1) as Passo);
  }

  async function enviar() {
    if (!usuario || enviando) return;
    for (const p of [0, 1, 2] as Passo[]) {
      if (pendenciasDoPasso(r, p).length) return irPara(p);
    }
    setEnviando(true);
    setErroEnvio(null);
    const payload = montarPayload(r, uuidAparelho, new Date(), { corrigindo: !!corrigirId });
    try {
      if (corrigirId) {
        const { uuid_aparelho: _u, cnpj: _c, solicitado_em: _s, ...correcao } = payload;
        await corrigirClienteNovo(corrigirId, correcao, fotoTrocada ? r.fotoUri : null);
        if (cartaoTrocado && r.cartaoUri && r.cartaoUri !== 'servidor') await enviarCartaoCnpjClienteNovo(corrigirId, r.cartaoUri, r.cartaoLeitura);
        await queryClient.invalidateQueries({ queryKey: ['clientes-novos'] });
        navigation.goBack();
        return;
      }
      const nome = r.fantasia.trim() || r.razaoSocial.trim();
      const local = {
        id: uuidAparelho,
        usuarioId: usuario.id,
        payload,
        nome,
        cnpjFormatado: mascararDocumento(r.cnpj),
        fotoUri: r.fotoUri,
        cartaoUri: comFotoCnpj ? (r.cartaoUri ?? null) : null,
        cartaoLeitura: r.cartaoLeitura ?? null,
      };
      if (!online) {
        await criarClienteNovoLocal(local);
        Alert.alert('Guardado no aparelho', 'Sem internet agora: o cadastro vai sozinho quando o celular voltar a ter rede, e só então segue para a aprovação.');
        navigation.replace('ClientesNovos');
        return;
      }
      let criado: ClienteNovo;
      try {
        criado = await criarClienteNovo(payload);
      } catch (err) {
        if (!ehErroTransitorio(err)) throw err;
        await criarClienteNovoLocal(local);
        Alert.alert('Guardado no aparelho', 'A internet falhou no envio: o cadastro fica na fila e vai sozinho.');
        navigation.replace('ClientesNovos');
        return;
      }
      const faltaFachada = !!r.fotoUri && !criado.fachada_url;
      const faltaCartao = !!local.cartaoUri && !criado.cartao_cnpj_url;
      if (faltaFachada || faltaCartao) {
        try {
          if (faltaFachada) await enviarFachadaClienteNovo(criado.id, r.fotoUri!);
          if (faltaCartao) await enviarCartaoCnpjClienteNovo(criado.id, local.cartaoUri!, local.cartaoLeitura);
        } catch {
          // As fotos sobem pela fila (o cadastro já está no servidor).
          await criarClienteNovoLocal({ ...local, servidorId: criado.id });
          void processarFilaEnvio(usuario.id);
        }
      }
      await queryClient.invalidateQueries({ queryKey: ['clientes-novos'] });
      await queryClient.invalidateQueries({ queryKey: ['pontos-venda'] });
      navigation.replace('ClienteNovoAcompanhar', { id: criado.id });
    } catch (err) {
      setErroEnvio(axios.isAxiosError(err) ? mensagemErroPedido(err, 'O servidor recusou o cadastro.') : 'Não foi possível enviar. Tente de novo.');
    } finally {
      setEnviando(false);
    }
  }

  if (corrigirId && !original.data) {
    return (
      <View style={ui.tela}>
        <TopoTicket titulo="Corrigir cadastro" onVoltar={() => navigation.goBack()} />
        {original.isError ? <Aviso tom="erro" texto="Não foi possível abrir o cadastro. Corrigir precisa de internet." /> : <ActivityIndicator style={{ marginTop: espaco.xl }} color={cores.primaria} />}
      </View>
    );
  }

  const nomeTopo = r.fantasia.trim() || r.razaoSocial.trim();

  return (
    <KeyboardAvoidingView style={ui.tela} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <TopoTicket
        titulo={corrigirId ? 'Corrigir cadastro' : 'Cliente novo'}
        sub={`${nomeTopo ? `${nomeTopo} · ` : ''}Passo ${passo + 1} de 4`}
        onVoltar={() => (passo > 0 ? irPara((passo - 1) as Passo) : navigation.goBack())}
        rotuloVoltar={passo > 0 ? 'Passo anterior' : 'Voltar'}
      >
        <View style={s.passos} accessibilityLabel={`Passo ${passo + 1} de 4: ${PASSOS[passo]}`}>
          {PASSOS.map((nome, i) => (
            <View key={nome} style={s.passo}>
              <View style={[s.passoBarra, { backgroundColor: i <= passo ? cores.ticketMeta : cores.ticketMetaTrilho }]} />
              <Text style={[s.passoNome, { color: i === passo ? cores.ticketTexto : cores.ticketTextoSecundario }]}>{nome}</Text>
            </View>
          ))}
        </View>
      </TopoTicket>

      <ScrollView ref={scroll} contentContainerStyle={ui.corpo} keyboardShouldPersistTaps="handled">
        {corrigirId && original.data?.motivo_correcao && passo === 0 && (
          <Aviso tom="atencao" icone="pencil-outline" texto={`O escritório pediu: "${original.data.motivo_correcao}"`} />
        )}
        {passo === 0 && (
          <PassoCnpj
            r={r}
            mudar={mudar}
            travado={!!corrigirId}
            consulta={consulta}
            consultando={consultando}
            online={online}
            onConsultar={() => void consultar()}
            onMudarCnpj={() => setConsulta(null)}
            comFotoCnpj={comFotoCnpj}
            lendoCartao={lendoCartao}
            onFotografarCartao={() => void fotografarCartao()}
          />
        )}
        {passo === 1 && <PassoContato r={r} mudar={mudar} comRede={comRede} />}
        {passo === 2 && <PassoLocal r={r} marcando={marcando} onMarcar={() => void marcarPosicao()} onFotografar={() => void fotografar()} />}
        {passo === 3 && <PassoRevisar r={r} onAlterar={irPara} orcamento={!!orcamentoQuery.data} corrigindo={!!corrigirId} comRede={comRede} comFotoCnpj={comFotoCnpj} />}

        {passo < 3 && falta.length > 0 && !precisaConsultar && !bloqueado && <Text style={s.falta}>Falta: {falta.join(' · ')}</Text>}
        {erroEnvio && <Aviso tom="erro" icone="alert-circle-outline" texto={erroEnvio} />}
      </ScrollView>

      <Rodape>
        {passo < 3 ? (
          <Botao
            titulo={bloqueado ? 'Não dá para continuar' : precisaConsultar ? 'Consultar CNPJ' : `Continuar: ${['contato e condições', 'GPS e fachada', 'revisar'][passo]}`}
            icone={precisaConsultar ? 'magnify' : 'arrow-right'}
            onPress={continuar}
            ocupado={consultando}
            desabilitado={bloqueado || (!precisaConsultar && falta.length > 0)}
          />
        ) : (
          <>
            <Botao titulo={corrigirId ? 'Reenviar para aprovação' : 'Enviar para aprovação'} icone="send" onPress={() => void enviar()} ocupado={enviando} desabilitado={!!corrigirId && !online} />
            <Text style={s.notaRodape}>
              {corrigirId ? (online ? 'Volta para a fila do escritório.' : 'Corrigir precisa de internet.') : 'Sem internet, fica na fila e vai sozinho quando voltar a rede.'}
            </Text>
          </>
        )}
      </Rodape>
    </KeyboardAvoidingView>
  );
}

function rascunhoDoCadastro(c: ClienteNovo): RascunhoClienteNovo {
  const v = (x: string | null | undefined) => x ?? '';
  return {
    ...rascunhoVazio(),
    cnpj: mascararDocumento(c.cnpj),
    razaoSocial: c.razao_social,
    fantasia: v(c.fantasia),
    inscricaoEstadual: v(c.inscricao_estadual),
    situacaoCadastral: c.situacao_cadastral,
    endereco: v(c.endereco),
    numero: v(c.numero),
    complemento: v(c.complemento),
    bairro: v(c.bairro),
    cidade: v(c.cidade),
    uf: v(c.uf),
    cep: v(c.cep),
    pontoReferencia: v(c.ponto_referencia),
    contatoNome: v(c.contato_nome),
    contatoTelefone: v(c.contato_telefone ?? c.telefone),
    email: v(c.email),
    dias: (c.recebimento?.dias ?? []) as DiaRecebimento[],
    das: v(c.recebimento?.das),
    ate: v(c.recebimento?.ate),
    ramo: c.ramo_atividade,
    plano: c.plano_pagamento,
    cobranca: c.cobranca,
    limiteDesejado: c.limite_credito_desejado != null ? String(c.limite_credito_desejado).replace('.', ',') : '',
    observacao: v(c.observacao),
    gps: c.latitude != null && c.longitude != null ? { latitude: c.latitude, longitude: c.longitude, precisao: c.precisao_gps ?? null, em: c.solicitado_em ?? '' } : null,
    // A foto que já está no servidor vale; trocar é opcional.
    fotoUri: c.fachada_url ? 'servidor' : null,
    fotoEm: null,
    rede: c.rede_loja ?? null,
    cartaoUri: c.cartao_cnpj_url ? 'servidor' : null,
  };
}

// ——— Passo 1: CNPJ ———

function PassoCnpj({ r, mudar, travado, consulta, consultando, online, onConsultar, onMudarCnpj, comFotoCnpj, lendoCartao, onFotografarCartao }: {
  r: RascunhoClienteNovo;
  comFotoCnpj: boolean;
  lendoCartao: boolean;
  onFotografarCartao: () => void;
  mudar: (c: Partial<RascunhoClienteNovo>) => void;
  travado: boolean;
  consulta: ResultadoConsulta | 'semRede' | 'semReceita' | null;
  consultando: boolean;
  online: boolean;
  onConsultar: () => void;
  onMudarCnpj: () => void;
}) {
  const bloqueio = consulta && typeof consulta === 'object' && consulta.tipo !== 'livre' ? consulta : null;
  const leitura = r.cartaoLeitura ?? null;
  return (
    <>
      {comFotoCnpj && (
        <Cartao titulo="Fotografar cartão CNPJ">
          {r.cartaoUri && r.cartaoUri !== 'servidor' ? (
            <View>
              <Image source={{ uri: r.cartaoUri }} style={s.foto} resizeMode="cover" accessibilityLabel="Foto do cartão CNPJ" />
              {r.cartaoEm && <Text style={s.sub}>Tirada às {dataHora(r.cartaoEm)} · vai anexada ao cadastro</Text>}
            </View>
          ) : r.cartaoUri === 'servidor' ? (
            <Text style={s.texto}>A foto do cartão enviada antes continua valendo.</Text>
          ) : (
            <Text style={s.texto}>Foto do cartão CNPJ ou de uma nota com o CNPJ. Vai anexada ao cadastro para o escritório conferir.</Text>
          )}
          {lendoCartao && (
            <View style={s.linhaCampo}>
              <ActivityIndicator color={cores.primaria} />
              <Text style={s.sub}>Lendo o cartão...</Text>
            </View>
          )}
          {!lendoCartao && leitura?.lida && <Aviso icone="check-circle-outline" texto="CNPJ e razão social preenchidos pela foto. Confira com o cartão antes de seguir." />}
          {!lendoCartao && leitura && !leitura.lida && <Aviso tom="atencao" icone="information-outline" texto={leitura.mensagem ?? 'A foto vai só como anexo. Preencha os dados.'} />}
          {!lendoCartao && !leitura && r.cartaoUri && r.cartaoUri !== 'servidor' && !online && (
            <Aviso tom="atencao" icone="cloud-off-outline" texto="Sem internet: a foto vai como anexo quando o celular voltar a ter rede. Preencha os dados do cartão." />
          )}
          <View style={s.botaoCartao}>
            <Botao
              titulo={r.cartaoUri ? 'Tirar outra foto do cartão' : 'Fotografar cartão CNPJ'}
              icone="card-account-details-outline"
              tipo={r.cartaoUri ? 'secundario' : 'principal'}
              onPress={onFotografarCartao}
              ocupado={lendoCartao}
            />
          </View>
        </Cartao>
      )}
      <Campo rotulo="CNPJ do cliente (ou CPF)">
        <View style={s.linhaCampo}>
          <TextInput
            style={[s.input, { flex: 1 }, travado && s.inputTravado]}
            value={r.cnpj}
            editable={!travado}
            onChangeText={(t) => {
              mudar({ cnpj: mascararDocumento(t), situacaoCadastral: null });
              onMudarCnpj();
            }}
            keyboardType="number-pad"
            placeholder="00.000.000/0000-00"
            placeholderTextColor={cores.textoTerciario}
            accessibilityLabel="CNPJ do cliente"
          />
          {!travado && (
            <Pressable style={[s.botaoLateral, !online && { opacity: 0.55 }]} onPress={onConsultar} disabled={consultando || !online} accessibilityRole="button" accessibilityLabel="Consultar CNPJ">
              {consultando ? <ActivityIndicator color={cores.primaria} /> : <MaterialCommunityIcons name="magnify" size={22} color={cores.primaria} />}
              <Text style={s.botaoLateralTexto}>Consultar</Text>
            </Pressable>
          )}
        </View>
      </Campo>

      {bloqueio && <Aviso tom="erro" icone="cancel" texto={bloqueio.mensagem} />}
      {consulta === 'semRede' || (!online && !travado) ? (
        <Aviso tom="atencao" icone="cloud-off-outline" texto="Sem internet agora. Continue o cadastro: o servidor confere o CNPJ quando o celular voltar a ter rede, antes de ir para a aprovação." />
      ) : null}
      {consulta === 'semReceita' && (
        <Aviso texto="CNPJ livre: ainda não é cliente. A consulta à Receita não está ligada no servidor; preencha com o cartão CNPJ ou uma nota do cliente." icone="check-circle-outline" />
      )}
      {consulta && typeof consulta === 'object' && consulta.tipo === 'livre' && <Aviso texto="CNPJ livre. Confira os dados da Receita abaixo." icone="check-circle-outline" />}

      {!bloqueio && (
        <Cartao titulo="Dados da empresa">
          <CampoTexto rotulo="Razão social" valor={r.razaoSocial} onMudar={(t) => mudar({ razaoSocial: t })} />
          <CampoTexto rotulo="Nome na fachada (pode ajustar)" valor={r.fantasia} onMudar={(t) => mudar({ fantasia: t })} />
          <CampoTexto rotulo="Inscrição estadual (obrigatória para a nota)" valor={r.inscricaoEstadual} onMudar={(t) => mudar({ inscricaoEstadual: t })} ajuda="Copie do cartão CNPJ ou de uma nota. O escritório confere antes de aprovar." />
          <CampoTexto rotulo="Endereço (rua)" valor={r.endereco} onMudar={(t) => mudar({ endereco: t })} />
          <View style={s.dupla}>
            <CampoTexto rotulo="Número" valor={r.numero} onMudar={(t) => mudar({ numero: t })} flex={1} />
            <CampoTexto rotulo="CEP" valor={r.cep} onMudar={(t) => mudar({ cep: t })} teclado="number-pad" flex={1.4} />
          </View>
          <CampoTexto rotulo="Bairro" valor={r.bairro} onMudar={(t) => mudar({ bairro: t })} />
          <View style={s.dupla}>
            <CampoTexto rotulo="Cidade" valor={r.cidade} onMudar={(t) => mudar({ cidade: t })} flex={3} />
            <CampoTexto rotulo="UF" valor={r.uf} onMudar={(t) => mudar({ uf: t.toUpperCase().slice(0, 2) })} flex={1} />
          </View>
          <CampoTexto rotulo="Complemento (opcional)" valor={r.complemento} onMudar={(t) => mudar({ complemento: t })} />
          <CampoTexto rotulo="Ponto de referência (opcional)" valor={r.pontoReferencia} onMudar={(t) => mudar({ pontoReferencia: t })} />
        </Cartao>
      )}
    </>
  );
}

// ——— Passo 2: contato e condições ———

/** "Nenhuma": o cliente é loja única (docs/195). */
const SEM_REDE = { id: '', descricao: 'Nenhuma (loja única)' };

function PassoContato({ r, mudar, comRede }: { r: RascunhoClienteNovo; mudar: (c: Partial<RascunhoClienteNovo>) => void; comRede: boolean }) {
  const ramos = useQuery({ queryKey: ['clientes-novos', 'ramos'], queryFn: listarRamosAtividade, retry: false });
  const redes = useQuery({ queryKey: ['clientes-novos', 'redes'], queryFn: listarRedesClienteNovo, retry: false, enabled: comRede });
  const condicoes = useQuery({ queryKey: ['condicoes-pagamento'], queryFn: buscarCondicoesPagamento, retry: false });
  const [escolhendo, setEscolhendo] = useState<'ramo' | 'rede' | 'plano' | 'cobranca' | null>(null);
  const opcoes = useMemo(() => {
    if (escolhendo === 'ramo') return ramos.data ?? [];
    if (escolhendo === 'rede') return [SEM_REDE, ...(redes.data ?? [])];
    if (escolhendo === 'plano') return (condicoes.data?.planos_pagamento ?? []).map((p) => ({ id: p.id, descricao: p.descricao }));
    if (escolhendo === 'cobranca') return (condicoes.data?.cobrancas ?? []).map((c) => ({ id: c.id, descricao: c.descricao }));
    return [];
  }, [escolhendo, ramos.data, redes.data, condicoes.data]);

  function alternarDia(d: DiaRecebimento) {
    mudar({ dias: r.dias.includes(d) ? r.dias.filter((x) => x !== d) : [...r.dias, d] });
  }

  return (
    <>
      <Cartao titulo="Quem compra">
        <CampoTexto rotulo="Nome do comprador" valor={r.contatoNome} onMudar={(t) => mudar({ contatoNome: t })} />
        <CampoTexto rotulo="Celular / WhatsApp" valor={r.contatoTelefone} onMudar={(t) => mudar({ contatoTelefone: t })} teclado="phone-pad" />
        <CampoTexto rotulo="E-mail (opcional)" valor={r.email} onMudar={(t) => mudar({ email: t })} teclado="email-address" />
      </Cartao>

      <Cartao titulo="Quando recebe mercadoria">
        <View style={s.dias}>
          {DIAS_RECEBIMENTO.map((d) => {
            const marcado = r.dias.includes(d.id);
            return (
              <Pressable
                key={d.id}
                style={[s.dia, marcado && s.diaMarcado]}
                onPress={() => alternarDia(d.id)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: marcado }}
                accessibilityLabel={d.nome}
              >
                <Text style={[s.diaTexto, marcado && { color: cores.onPrimaria }]}>{d.nome}</Text>
              </Pressable>
            );
          })}
        </View>
        <View style={s.dupla}>
          <CampoTexto rotulo="Das" valor={r.das} onMudar={(t) => mudar({ das: mascararHora(t) })} teclado="number-pad" flex={1} placeholder="07:00" />
          <CampoTexto rotulo="Até" valor={r.ate} onMudar={(t) => mudar({ ate: mascararHora(t) })} teclado="number-pad" flex={1} placeholder="11:30" />
        </View>
      </Cartao>

      <Cartao titulo={comRede ? 'Ramo, rede e cobrança' : 'Ramo e cobrança'}>
        <LinhaEscolha rotulo="Ramo" valor={r.ramo?.descricao} onPress={() => setEscolhendo('ramo')} primeira />
        {comRede && <LinhaEscolha rotulo="Rede" valor={r.rede ? r.rede.descricao : 'Nenhuma (loja única)'} onPress={() => setEscolhendo('rede')} />}
        <LinhaEscolha rotulo="Plano de pagamento desejado" valor={r.plano?.descricao} onPress={() => setEscolhendo('plano')} />
        <LinhaEscolha rotulo="Cobrança desejada" valor={r.cobranca?.descricao} onPress={() => setEscolhendo('cobranca')} />
        <CampoTexto rotulo="Limite de crédito desejado (R$)" valor={r.limiteDesejado} onMudar={(t) => mudar({ limiteDesejado: t })} teclado="decimal-pad" placeholder="5.000,00" />
        <Text style={s.ajuda}>Plano e limite são pedidos: o escritório confirma ou ajusta na aprovação.</Text>
      </Cartao>

      <Cartao titulo="Observação para o escritório (opcional)">
        <TextInput style={[s.input, s.inputLongo]} value={r.observacao} onChangeText={(t) => mudar({ observacao: t })} multiline maxLength={2000} accessibilityLabel="Observação" />
      </Cartao>

      <Escolha
        visivel={escolhendo !== null}
        titulo={escolhendo === 'ramo' ? 'Ramo' : escolhendo === 'rede' ? 'Rede do cliente' : escolhendo === 'plano' ? 'Plano de pagamento' : 'Cobrança'}
        opcoes={opcoes}
        carregando={escolhendo === 'ramo' ? ramos.isLoading : escolhendo === 'rede' ? redes.isLoading : condicoes.isLoading}
        onFechar={() => setEscolhendo(null)}
        onEscolher={(o) => {
          if (escolhendo === 'ramo') mudar({ ramo: o });
          if (escolhendo === 'rede') mudar({ rede: o.id ? o : null });
          if (escolhendo === 'plano') mudar({ plano: o });
          if (escolhendo === 'cobranca') mudar({ cobranca: o });
          setEscolhendo(null);
        }}
      />
    </>
  );
}

// ——— Passo 3: GPS e fachada ———

function PassoLocal({ r, marcando, onMarcar, onFotografar }: { r: RascunhoClienteNovo; marcando: boolean; onMarcar: () => void; onFotografar: () => void }) {
  const precisaoRuim = r.gps?.precisao != null && r.gps.precisao > PRECISAO_BOA_M;
  return (
    <>
      <Cartao titulo="Posição da loja">
        <Text style={s.texto}>Fique na porta da loja e marque. É daqui que o check-in vai medir a distância.</Text>
        {r.gps && (
          <View style={s.gps}>
            <Text style={[s.gpsPrecisao, { color: precisaoRuim ? cores.acentoTexto : cores.sucessoTexto }]}>
              {r.gps.precisao != null ? `${precisaoRuim ? '' : '✓ '}Precisão de ${r.gps.precisao} m` : 'Posição marcada'}
            </Text>
            <Text style={s.sub}>
              Marcada às {dataHora(r.gps.em)} · {r.gps.latitude.toFixed(5).replace('.', ',')}, {r.gps.longitude.toFixed(5).replace('.', ',')}
            </Text>
            {precisaoRuim && <Aviso tom="atencao" icone="crosshairs-question" texto="Precisão fraca. Saia de baixo de teto, espere alguns segundos e marque de novo." />}
          </View>
        )}
        <View style={s.botaoCartao}>
          <Botao titulo={r.gps ? 'Marcar de novo' : 'Marcar posição aqui'} icone="crosshairs-gps" tipo={r.gps ? 'secundario' : 'principal'} onPress={onMarcar} ocupado={marcando} />
        </View>
      </Cartao>

      <Cartao titulo="Foto da fachada">
        {r.fotoUri && r.fotoUri !== 'servidor' ? (
          <View>
            <Image source={{ uri: r.fotoUri }} style={s.foto} resizeMode="cover" accessibilityLabel="Foto da fachada" />
            {r.fotoEm && <Text style={s.sub}>Tirada às {dataHora(r.fotoEm)}</Text>}
          </View>
        ) : r.fotoUri === 'servidor' ? (
          <Text style={s.texto}>A foto enviada antes continua valendo. Tire outra só se o escritório pediu.</Text>
        ) : (
          <Text style={s.texto}>De frente, com o letreiro e a porta aparecendo.</Text>
        )}
        <View style={s.botaoCartao}>
          <Botao titulo={r.fotoUri ? 'Tirar outra foto' : 'Tirar foto da fachada'} icone="camera-outline" tipo={r.fotoUri ? 'secundario' : 'principal'} onPress={onFotografar} />
        </View>
      </Cartao>
    </>
  );
}

// ——— Passo 4: revisar ———

function PassoRevisar({ r, onAlterar, orcamento, corrigindo, comRede, comFotoCnpj }: {
  r: RascunhoClienteNovo;
  onAlterar: (p: Passo) => void;
  orcamento: boolean;
  corrigindo: boolean;
  comRede: boolean;
  comFotoCnpj: boolean;
}) {
  const limite = r.limiteDesejado.trim() ? Number(r.limiteDesejado.replace(/\./g, '').replace(',', '.')) : NaN;
  const blocos: { titulo: string; passo: Passo; linhas: [string, string][] }[] = [
    {
      titulo: 'Empresa',
      passo: 0,
      linhas: [
        ['CNPJ', r.cnpj],
        ['Razão social', r.razaoSocial],
        ['IE', r.inscricaoEstadual || 'Não informada'],
        ...(comFotoCnpj
          ? ([['Cartão CNPJ', r.cartaoUri ? (r.cartaoEm ? `1 foto · ${dataHora(r.cartaoEm)}` : 'Foto já enviada') : 'Sem foto']] as [string, string][])
          : []),
        ['Endereço', [r.endereco, r.numero, r.bairro].filter(Boolean).join(', ') + ` · ${r.cidade}/${r.uf.toUpperCase()}`],
      ],
    },
    {
      titulo: 'Contato e recebimento',
      passo: 1,
      linhas: [
        ['Comprador', [r.contatoNome, r.contatoTelefone].filter(Boolean).join(' · ')],
        ['Recebe', textoRecebimento(r.dias, r.das, r.ate)],
      ],
    },
    {
      titulo: 'Condições pedidas',
      passo: 1,
      linhas: [
        ['Ramo', r.ramo?.descricao ?? 'Não informado'],
        ...(comRede ? ([['Rede', r.rede?.descricao ?? 'Nenhuma (loja única)']] as [string, string][]) : []),
        ['Plano', [r.plano?.descricao, r.cobranca?.descricao].filter(Boolean).join(' · ') || 'Não informado'],
        ['Limite', Number.isFinite(limite) ? moedaBR(limite) : 'Não informado'],
      ],
    },
    {
      titulo: 'Local',
      passo: 2,
      linhas: [
        ['GPS', r.gps ? `Marcado na porta${r.gps.precisao != null ? ` · precisão ${r.gps.precisao} m` : ''}` : 'Não marcado'],
        ['Fachada', r.fotoUri ? (r.fotoEm ? `1 foto · ${dataHora(r.fotoEm)}` : 'Foto já enviada') : 'Sem foto'],
      ],
    },
  ];
  return (
    <>
      {blocos.map((b) => (
        <View key={b.titulo} style={s.bloco}>
          <View style={s.blocoTopo}>
            <Text style={s.blocoTitulo}>{b.titulo}</Text>
            <Pressable onPress={() => onAlterar(b.passo)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Alterar ${b.titulo}`}>
              <Text style={s.alterar}>Alterar</Text>
            </Pressable>
          </View>
          {b.linhas.map(([rotulo, valor], i) => (
            <LinhaValor key={rotulo} rotulo={rotulo} valor={valor} primeira={i === 0} />
          ))}
        </View>
      ))}
      {!corrigindo && (
        <Cartao titulo="Depois de enviar">
          <Text style={s.texto}>1. O cliente entra como Aguardando aprovação{orcamento ? ' e só você vê na carteira' : ''}.</Text>
          <Text style={s.texto}>2. O escritório aprova, recusa ou pede correção. Acompanhe em Início › Cliente novo.</Text>
          {orcamento && <Text style={s.texto}>3. Enquanto aguarda, dá para salvar um orçamento para ele. Pedido só depois de aprovado.</Text>}
        </Cartao>
      )}
    </>
  );
}

// ——— peças ———

function Campo({ rotulo, children, flex }: { rotulo: string; children: ReactNode; flex?: number }) {
  return (
    <View style={[s.campo, flex ? { flex } : null]}>
      <Text style={s.rotulo}>{rotulo}</Text>
      {children}
    </View>
  );
}

function CampoTexto({ rotulo, valor, onMudar, teclado, flex, placeholder, ajuda }: {
  rotulo: string;
  valor: string;
  onMudar: (t: string) => void;
  teclado?: KeyboardTypeOptions;
  flex?: number;
  placeholder?: string;
  ajuda?: string;
}) {
  return (
    <Campo rotulo={rotulo} flex={flex}>
      <TextInput
        style={s.input}
        value={valor}
        onChangeText={onMudar}
        keyboardType={teclado}
        placeholder={placeholder}
        placeholderTextColor={cores.textoTerciario}
        autoCapitalize={teclado === 'email-address' ? 'none' : 'sentences'}
        accessibilityLabel={rotulo}
      />
      {!!ajuda && <Text style={s.ajuda}>{ajuda}</Text>}
    </Campo>
  );
}

function LinhaEscolha({ rotulo, valor, onPress, primeira }: { rotulo: string; valor?: string; onPress: () => void; primeira?: boolean }) {
  return (
    <Pressable style={[s.escolha, !primeira && s.divisor]} onPress={onPress} accessibilityRole="button" accessibilityLabel={`${rotulo}: ${valor ?? 'escolher'}`}>
      <View style={{ flex: 1 }}>
        <Text style={s.sub}>{rotulo}</Text>
        <Text style={s.escolhaValor}>{valor ?? 'Escolher'}</Text>
      </View>
      <Text style={s.alterar}>{valor ? 'Trocar' : 'Escolher'}</Text>
    </Pressable>
  );
}

function Escolha({ visivel, titulo, opcoes, carregando, onFechar, onEscolher }: {
  visivel: boolean;
  titulo: string;
  opcoes: { id: string; descricao: string }[];
  carregando: boolean;
  onFechar: () => void;
  onEscolher: (o: { id: string; descricao: string }) => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visivel} animationType="slide" transparent onRequestClose={onFechar}>
      <Pressable style={s.veu} onPress={onFechar} accessibilityLabel="Fechar" />
      <View style={[s.folha, { paddingBottom: insets.bottom + espaco.md }]}>
        <Text style={s.folhaTitulo}>{titulo}</Text>
        {carregando ? (
          <ActivityIndicator color={cores.primaria} />
        ) : opcoes.length === 0 ? (
          <Text style={s.texto}>Nada cadastrado ainda (vem do ERP). Deixe em branco: o escritório escolhe na aprovação.</Text>
        ) : (
          <FlatList
            data={opcoes}
            keyExtractor={(o) => o.id}
            renderItem={({ item }) => (
              <Pressable style={({ pressed }) => [s.opcao, pressed && { backgroundColor: cores.primariaClara }]} onPress={() => onEscolher(item)} accessibilityRole="button">
                <Text style={s.opcaoTexto}>{item.descricao}</Text>
              </Pressable>
            )}
          />
        )}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  passos: { flexDirection: 'row', gap: espaco.sm, paddingBottom: espaco.xs },
  passo: { flex: 1, gap: espaco.xs },
  passoBarra: { height: 4, borderRadius: raio.pill },
  passoNome: { ...tipografia.legenda, fontSize: 11.5 },
  campo: { gap: espaco.xs, paddingVertical: espaco.xs },
  rotulo: { ...tipografia.legenda, color: cores.textoSecundario },
  input: { borderWidth: 1, borderColor: cores.bordaForte, borderRadius: raio.md, paddingHorizontal: espaco.md, paddingVertical: espaco.sm, minHeight: 46, ...tipografia.corpo, color: cores.texto, backgroundColor: cores.fundoCard },
  inputTravado: { backgroundColor: cores.fundo, color: cores.textoSecundario },
  inputLongo: { minHeight: 80, textAlignVertical: 'top', marginBottom: espaco.sm },
  linhaCampo: { flexDirection: 'row', gap: espaco.sm, alignItems: 'stretch' },
  botaoLateral: { flexDirection: 'row', alignItems: 'center', gap: espaco.xs, paddingHorizontal: espaco.md, borderRadius: raio.md, backgroundColor: cores.primariaClara },
  botaoLateralTexto: { ...tipografia.botao, color: cores.primaria },
  dupla: { flexDirection: 'row', gap: espaco.sm },
  dias: { flexDirection: 'row', flexWrap: 'wrap', gap: espaco.sm, paddingVertical: espaco.xs },
  dia: { minWidth: 48, alignItems: 'center', paddingVertical: espaco.sm, paddingHorizontal: espaco.sm, borderRadius: raio.md, borderWidth: 1, borderColor: cores.bordaForte, backgroundColor: cores.fundoCard },
  diaMarcado: { backgroundColor: cores.primaria, borderColor: cores.primaria },
  diaTexto: { ...tipografia.legenda, fontSize: 13, color: cores.texto },
  escolha: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm, paddingVertical: espaco.sm },
  escolhaValor: { ...tipografia.destaque, fontSize: 14, color: cores.texto },
  divisor: { borderTopWidth: 1, borderTopColor: cores.divisor },
  alterar: { ...tipografia.legenda, fontSize: 13, color: cores.primaria },
  ajuda: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario, paddingBottom: espaco.xs },
  texto: { ...tipografia.corpoSecundario, color: cores.texto, paddingVertical: espaco.xs },
  sub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  gps: { gap: espaco.xs, paddingVertical: espaco.xs },
  gpsPrecisao: { ...tipografia.destaque, fontSize: 14 },
  botaoCartao: { flexDirection: 'row', paddingVertical: espaco.sm },
  foto: { width: '100%', height: 180, borderRadius: raio.md, backgroundColor: cores.divisor, marginVertical: espaco.xs },
  bloco: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, paddingHorizontal: espaco.lg, paddingVertical: espaco.sm },
  blocoTopo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: espaco.xs },
  blocoTitulo: { ...tipografia.rotulo, color: cores.textoSecundario },
  falta: { ...tipografia.corpoSecundario, color: cores.acentoTexto },
  notaRodape: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario, textAlign: 'center' },
  veu: { flex: 1, backgroundColor: cores.veu },
  folha: { backgroundColor: cores.fundoCard, borderTopLeftRadius: raio.xl, borderTopRightRadius: raio.xl, padding: espaco.lg, gap: espaco.md, maxHeight: '70%' },
  folhaTitulo: { ...tipografia.subtitulo, color: cores.texto },
  opcao: { paddingVertical: espaco.md, paddingHorizontal: espaco.sm, borderBottomWidth: 1, borderBottomColor: cores.divisor },
  opcaoTexto: { ...tipografia.corpo, color: cores.texto },
});
