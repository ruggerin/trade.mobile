import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../base/Texto';
import { ImagemAutenticada } from '../ImagemAutenticada';
import type { ConferenciaLocal, RespostaConferencia } from '../../lib/db/filaConferencias';
import { ROTULO_TIPO, type GrupoDePendencias, type Pendencia } from '../../lib/pendencias';
import type { TipoAlerta } from '../../lib/encerramentoVisita';
import { amber, cores, espaco, neutro, primaria, raio, vermelho } from '../../theme';

// Aba Pendências da visita do promotor (docs/186): os alertas abertos da loja para conferir, com
// "Chegou mercadoria" no topo, e os "Ainda está lá?" (docs/83) no fim. Não bloqueia o encerramento.

const CHIP: Record<TipoAlerta, { fundo: string; texto: string }> = {
  RUPTURA: { fundo: vermelho[50], texto: vermelho[700] },
  VALIDADE: { fundo: amber[50], texto: amber[800] },
  ESTOQUE_GONDOLA: { fundo: primaria[50], texto: primaria[700] },
  ALERTA: { fundo: neutro[100], texto: neutro[700] },
};

export function AbaPendencias({
  grupos,
  conferencias,
  carregando,
  semLista,
  aindaEstaLa,
  onResponder,
  onDesfazer,
}: {
  grupos: GrupoDePendencias[];
  /** Respostas desta visita, por id do alerta. */
  conferencias: Map<string, ConferenciaLocal>;
  carregando: boolean;
  /** Sem internet e sem lista guardada da loja. */
  semLista: boolean;
  /** Bloco "Ainda está lá?" (docs/83), quando a loja tem. */
  aindaEstaLa: ReactNode;
  onResponder: (p: Pendencia, resposta: RespostaConferencia) => void;
  onDesfazer: (c: ConferenciaLocal) => void;
}) {
  const total = grupos.reduce((n, g) => n + g.itens.length, 0);
  const abertas = grupos.reduce((n, g) => n + g.itens.filter((p) => conferencias.get(p.alerta.id)?.resposta !== 'RESOLVIDO').length, 0);

  return (
    <ScrollView contentContainerStyle={styles.lista}>
      <View style={styles.cabecalho}>
        <Text style={styles.titulo}>{abertas === 1 ? '1 pendência aberta' : `${abertas} pendências abertas`}</Text>
        <Text style={styles.sub}>O que ficou registrado nesta loja e ainda não foi resolvido. Confira e responda.</Text>
      </View>

      {carregando && total === 0 ? (
        <View style={styles.centro}>
          <ActivityIndicator color={cores.primaria} />
        </View>
      ) : semLista && total === 0 ? (
        <Text style={styles.vazio}>Sem internet e sem a lista desta loja no aparelho. Ela aparece quando a conexão voltar.</Text>
      ) : total === 0 && !aindaEstaLa ? (
        <Text style={styles.vazio}>Nenhuma pendência aberta nesta loja.</Text>
      ) : null}

      {grupos.map((g) => (
        <View key={g.grupo} style={styles.grupo}>
          <Text style={[styles.grupoTitulo, g.grupo === 'ENTREGUE' && styles.grupoTituloEntregue]}>{g.titulo}</Text>
          <Text style={styles.grupoSub}>{g.sub}</Text>
          {g.itens.map((p) => (
            <CartaoPendencia
              key={p.alerta.id}
              pendencia={p}
              conferencia={conferencias.get(p.alerta.id) ?? null}
              onResponder={(r) => onResponder(p, r)}
              onDesfazer={onDesfazer}
            />
          ))}
        </View>
      ))}

      {aindaEstaLa}

      {total > 0 && <Text style={styles.rodape}>Responder não é obrigatório para encerrar a visita.</Text>}
    </ScrollView>
  );
}

function CartaoPendencia({
  pendencia: p,
  conferencia,
  onResponder,
  onDesfazer,
}: {
  pendencia: Pendencia;
  conferencia: ConferenciaLocal | null;
  onResponder: (r: RespostaConferencia) => void;
  onDesfazer: (c: ConferenciaLocal) => void;
}) {
  const chip = CHIP[p.alerta.tipo];
  const comEntrega = !!p.entrega;
  const podeDesfazer = conferencia?.status === 'PENDENTE';

  return (
    <View style={[styles.cartao, comEntrega && !conferencia && styles.cartaoEntregue]}>
      <View style={styles.topo}>
        <View style={styles.textos}>
          <View style={[styles.chip, { backgroundColor: chip.fundo }]}>
            <Text style={[styles.chipTexto, { color: chip.texto }]}>{ROTULO_TIPO[p.alerta.tipo]}</Text>
          </View>
          <Text style={styles.cartaoTitulo} numberOfLines={2}>
            {p.titulo}
          </Text>
          {!!p.detalhe && (
            <Text style={styles.detalhe} numberOfLines={2}>
              {p.detalhe}
            </Text>
          )}
          <Text style={styles.quando}>{p.quando}</Text>
        </View>
        {p.alerta.foto_url ? (
          <ImagemAutenticada uri={p.alerta.foto_url} style={styles.miniatura} />
        ) : (
          <View style={[styles.miniatura, styles.semFoto]}>
            <MaterialCommunityIcons name="camera-outline" size={22} color={primaria[500]} />
          </View>
        )}
      </View>

      {comEntrega && (
        <View style={styles.entrega}>
          <MaterialCommunityIcons name="truck-delivery-outline" size={18} color={amber[800]} />
          <Text style={styles.entregaTexto}>{p.entrega}</Text>
        </View>
      )}

      {!conferencia ? (
        <>
          <Text style={styles.pergunta}>{p.pergunta}</Text>
          <View style={styles.botoes}>
            <Pressable
              style={({ pressed }) => [styles.botao, styles.botaoContinua, pressed && styles.pressionado]}
              onPress={() => onResponder('CONTINUA')}
              accessibilityRole="button"
            >
              <Text style={styles.botaoContinuaTexto} numberOfLines={1}>
                {p.rotuloContinua}
              </Text>
            </Pressable>
            <Pressable
              style={({ pressed }) => [styles.botao, styles.botaoResolvido, pressed && styles.pressionado]}
              onPress={() => onResponder('RESOLVIDO')}
              accessibilityRole="button"
            >
              <Text style={styles.botaoResolvidoTexto} numberOfLines={1}>
                {p.rotuloResolvido}
              </Text>
            </Pressable>
          </View>
          <Pressable style={styles.naoVi} onPress={() => onResponder('NAO_VIU')} hitSlop={6} accessibilityRole="button">
            <Text style={styles.naoViTexto}>Não consegui ver</Text>
          </Pressable>
        </>
      ) : (
        <View
          style={[
            styles.resposta,
            conferencia.resposta === 'RESOLVIDO'
              ? styles.respostaOk
              : conferencia.resposta === 'CONTINUA'
                ? comEntrega
                  ? styles.respostaFalhou
                  : styles.respostaAberta
                : styles.respostaNaoViu,
          ]}
        >
          <MaterialCommunityIcons
            name={
              conferencia.resposta === 'RESOLVIDO'
                ? 'check-circle'
                : conferencia.resposta === 'CONTINUA'
                  ? 'alert-circle-outline'
                  : 'eye-off-outline'
            }
            size={18}
            color={
              conferencia.resposta === 'RESOLVIDO'
                ? cores.sucesso
                : conferencia.resposta === 'CONTINUA'
                  ? comEntrega
                    ? vermelho[800]
                    : primaria[700]
                  : neutro[700]
            }
          />
          <Text
            style={[
              styles.respostaTexto,
              {
                color:
                  conferencia.resposta === 'RESOLVIDO'
                    ? cores.sucesso
                    : conferencia.resposta === 'CONTINUA'
                      ? comEntrega
                        ? vermelho[800]
                        : primaria[700]
                      : neutro[700],
              },
            ]}
          >
            {conferencia.resposta === 'RESOLVIDO'
              ? p.resolvidoTexto
              : conferencia.resposta === 'CONTINUA'
                ? p.continuaTexto
                : 'Não conferido. Volta na próxima visita.'}
          </Text>
          {podeDesfazer && (
            <Pressable onPress={() => onDesfazer(conferencia)} hitSlop={8} accessibilityRole="button">
              <Text style={styles.desfazer}>Desfazer</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  lista: { padding: espaco.md, paddingBottom: espaco.xl, gap: espaco.sm },
  cabecalho: { gap: 2, marginBottom: espaco.xs },
  titulo: { fontSize: 18, fontWeight: '700', color: cores.marca },
  sub: { fontSize: 13, color: neutro[600] },
  centro: { paddingVertical: espaco.xl, alignItems: 'center' },
  vazio: {
    fontSize: 14,
    color: cores.textoSecundario,
    textAlign: 'center',
    paddingVertical: espaco.lg,
  },
  grupo: { gap: espaco.sm, marginTop: espaco.xs },
  grupoTitulo: { fontSize: 14, fontWeight: '700', color: cores.marca },
  grupoTituloEntregue: { color: amber[700] },
  grupoSub: { fontSize: 12, color: cores.textoSecundario, marginTop: -6 },
  cartao: {
    backgroundColor: cores.fundoCard,
    borderRadius: raio.lg,
    borderWidth: 1,
    borderColor: cores.borda,
    padding: espaco.md,
    gap: espaco.sm,
  },
  cartaoEntregue: { borderColor: amber[300] },
  topo: { flexDirection: 'row', gap: espaco.sm, alignItems: 'flex-start' },
  textos: { flex: 1, minWidth: 0, gap: 3 },
  chip: {
    alignSelf: 'flex-start',
    borderRadius: raio.sm,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  chipTexto: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  cartaoTitulo: { fontSize: 15, fontWeight: '700', color: cores.texto },
  detalhe: { fontSize: 13, color: neutro[700] },
  quando: { fontSize: 12, color: cores.textoSecundario },
  miniatura: { width: 52, height: 52, borderRadius: raio.md },
  semFoto: {
    backgroundColor: primaria[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  entrega: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.sm,
    backgroundColor: amber[50],
    borderWidth: 1,
    borderColor: amber[200],
    borderRadius: raio.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  entregaTexto: { flex: 1, fontSize: 13, fontWeight: '600', color: amber[800] },
  pergunta: { fontSize: 14, fontWeight: '600', color: cores.marca },
  botoes: { flexDirection: 'row', gap: espaco.sm },
  botao: {
    flex: 1,
    minHeight: 44,
    borderRadius: raio.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: espaco.sm,
  },
  botaoContinua: {
    borderWidth: 1,
    borderColor: cores.bordaForte,
    backgroundColor: cores.fundoCard,
  },
  botaoContinuaTexto: { fontSize: 14, fontWeight: '700', color: neutro[700] },
  botaoResolvido: { backgroundColor: cores.primaria },
  botaoResolvidoTexto: { fontSize: 14, fontWeight: '700', color: cores.branco },
  naoVi: { alignSelf: 'center', minHeight: 32, justifyContent: 'center' },
  naoViTexto: {
    fontSize: 13,
    fontWeight: '600',
    color: cores.primaria,
    textDecorationLine: 'underline',
  },
  resposta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: espaco.sm,
    borderRadius: raio.md,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  respostaOk: { backgroundColor: cores.sucessoFundo },
  respostaFalhou: { backgroundColor: vermelho[50] },
  respostaAberta: { backgroundColor: primaria[50] },
  respostaNaoViu: { backgroundColor: neutro[100] },
  respostaTexto: { flex: 1, fontSize: 13, fontWeight: '600' },
  desfazer: {
    fontSize: 13,
    fontWeight: '600',
    color: neutro[700],
    textDecorationLine: 'underline',
  },
  rodape: {
    fontSize: 12,
    color: cores.textoSecundario,
    textAlign: 'center',
    marginTop: espaco.sm,
  },
  pressionado: { opacity: 0.85 },
});
