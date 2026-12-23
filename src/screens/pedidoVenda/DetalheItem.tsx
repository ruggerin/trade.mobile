import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { arredondarAoPasso, avisosDaLinha } from '../../lib/conferenciaPedido';
import { mascararMoeda, numeroParaMoeda } from '../../lib/mascaraMoeda';
import { formatarMoeda, haQuantoTempo, numeroDigitado, paraCampo, precoMinimo } from '../../lib/pedidoVenda';
import { cores, espaco, raio, tipografia } from '../../theme';
import type { RegrasComerciais } from '../../types/api';
import { comEmbalagem, paraConferir, passoDaLinha, somarPasso, unidadesDaLinha, type LinhaItem } from './linhas';
import { Aviso, Miniatura } from './ui';
import type { SimulacaoItem } from '../../lib/pedidoCampanhaFlex';
import { avisosFlexDoItem, CampanhaDoItem, SaldoFlexDoItem } from './flex/ItemCampanhaFlex';

const ORIGEM = { REGIAO: 'Tabela da região do cliente', GERAL: 'Tabela geral', PRODUTO: 'Cadastro do produto' } as const;

// Detalhe do item em tela cheia (docs/121): embalagem, quantidade grande, preço e desconto, e
// tudo o que o vendedor precisa para decidir — preço do plano, estoque da filial, última compra.
export function DetalheItem({
  linha: original,
  existe,
  editavel,
  regras,
  mostrarEstoque,
  filialNome,
  filialVendeSemEstoque,
  planoNome,
  coluna,
  ultimaCompra,
  simular,
  onConfirmar,
  onTirar,
  onFechar,
}: {
  linha: LinhaItem | null;
  existe: boolean;
  editavel: boolean;
  regras: RegrasComerciais | undefined;
  mostrarEstoque: boolean;
  filialNome: string | null;
  filialVendeSemEstoque: boolean;
  planoNome: string | null;
  coluna: number | null;
  ultimaCompra: number | undefined;
  // Campanhas de venda e saldo flex (docs/160): simula o pedido com a linha como está na tela.
  // Ausente (parâmetros desligados) = como antes.
  simular?: (linha: LinhaItem) => SimulacaoItem | null;
  onConfirmar: (linha: LinhaItem) => void;
  onTirar: () => void;
  onFechar: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [l, setL] = useState<LinhaItem | null>(original);
  const [desconto, setDesconto] = useState<string | null>(null);
  useEffect(() => {
    setL(original);
    setDesconto(null);
  }, [original]);
  if (!l) return null;

  const passo = passoDaLinha(l, regras);
  const un = unidadesDaLinha(l);
  const preco = numeroDigitado(l.preco);
  const sim = simular ? simular(l) : null;
  const precoAplicado = sim ? sim.situacao.precoAplicado : preco;
  const pisoEfetivo = sim ? sim.situacao.pisoEfetivo : l.piso;
  const subtotal = un * precoAplicado;
  const descontoAtual = l.precoTabela > 0 ? (1 - preco / l.precoTabela) * 100 : 0;
  const avisos = [
    ...avisosDaLinha(paraConferir(l, sim ? { precoAplicado, pisoEfetivo } : null), {
      regras,
      filialNome,
      filialVendeSemEstoque,
      flex: sim?.flex ? { coberto: sim.flex.coberto, semSaldo: sim.flex.impedeEnvio ? 'IMPEDE' : 'AUTORIZA', liquido: 0, disponivel: 0, saldoConhecido: sim.flex.saldoConhecido } : null,
    }),
    ...avisosFlexDoItem(sim),
  ];
  // Estouro do limite com IMPEDE: o item não entra assim (protótipo V3); AUTORIZA vai para o gestor.
  const flexImpede = !!sim?.flex?.impedeEnvio;
  const vaiParaAutorizacao = !!sim && ((precoAplicado < pisoEfetivo - 1e-9 && !sim.flex?.coberto) || !!sim.flex?.requerAutorizacao);
  const emb = l.embalagens.find((e) => e.codigo_barras === l.embalagem);
  const rotuloEmb = emb ? `${emb.unidade ?? 'UN'}${l.fator > 1 ? ` ${paraCampo(l.fator)}` : ''}` : l.fator > 1 ? `× ${paraCampo(l.fator)}` : 'UN';
  const pisoDesconto = precoMinimo(l.precoTabela, l.descontoMaximoPct);
  const quantidadeOk = numeroDigitado(l.quantidade) > 0;

  function fecharQuantidade() {
    if (!l) return;
    const q = arredondarAoPasso(Math.max(0, numeroDigitado(l.quantidade)), passo);
    setL({ ...l, quantidade: paraCampo(Math.round(q * 1000) / 1000) });
  }
  function aplicarDesconto() {
    if (!l || desconto === null) return;
    const d = Math.min(100, Math.max(0, numeroDigitado(desconto.replace('%', ''))));
    setL({ ...l, preco: numeroParaMoeda(Math.round(l.precoTabela * (1 - d / 100) * 100) / 100) });
    setDesconto(null);
  }

  return (
    <Modal visible animationType="slide" onRequestClose={onFechar} presentationStyle="fullScreen">
      <KeyboardAvoidingView style={[s.tela, { paddingTop: insets.top }]} behavior="padding">
        <View style={s.cabeca}>
          <Miniatura descricao={l.descricao} tamanho={48} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.nome} numberOfLines={2}>
              {l.descricao}
            </Text>
            <Text style={s.codigo} numberOfLines={1}>
              {[l.codigo, l.marca].filter(Boolean).join(' · ')}
            </Text>
            {l.produto?.novo === true && (
              <View style={s.seloNovo} accessibilityLabel="Produto novo">
                <MaterialCommunityIcons name="star-four-points-outline" size={11} color={cores.sucessoTexto} />
                <Text style={s.seloNovoTexto}>NOVO</Text>
              </View>
            )}
          </View>
          <Pressable onPress={onFechar} hitSlop={12} accessibilityRole="button" accessibilityLabel="Fechar o item">
            <MaterialCommunityIcons name="close" size={24} color={cores.texto} />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={{ paddingBottom: espaco.xl }} keyboardShouldPersistTaps="handled">
          <View style={s.entrada}>
            {editavel && l.embalagens.length > 1 && (
              <View style={s.embalagens} accessibilityRole="radiogroup">
                {l.embalagens.map((e) => {
                  const sim = e.codigo_barras === l.embalagem;
                  return (
                    <Pressable
                      key={e.codigo_barras}
                      style={[s.embalagem, sim && s.embalagemMarcada]}
                      onPress={() => setL(comEmbalagem(l, e, regras))}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: sim }}
                    >
                      <Text style={[s.embalagemTexto, sim && { color: cores.primaria }]}>
                        {e.unidade ?? e.descricao ?? 'UN'}
                        {e.fator > 1 ? ` ${paraCampo(e.fator)}` : ''}
                      </Text>
                      <Text style={s.embalagemSub}>{e.padrao ? 'padrão' : e.fator > 1 ? `${paraCampo(e.fator)} un` : 'unidade'}</Text>
                    </Pressable>
                  );
                })}
              </View>
            )}

            <View style={s.quantidade}>
              {editavel && (
                <Pressable
                  style={s.passo}
                  onPress={() => setL({ ...l, quantidade: paraCampo(somarPasso(l, -1, regras)) })}
                  accessibilityRole="button"
                  accessibilityLabel={`Diminuir ${paraCampo(passo)}`}
                >
                  <MaterialCommunityIcons name="minus" size={26} color={cores.primaria} />
                </Pressable>
              )}
              <View style={{ flex: 1, alignItems: 'center' }}>
                <TextInput
                  style={s.qtd}
                  value={l.quantidade}
                  onChangeText={(v) => setL({ ...l, quantidade: v })}
                  onEndEditing={fecharQuantidade}
                  keyboardType="decimal-pad"
                  selectTextOnFocus
                  editable={editavel}
                  accessibilityLabel={`Quantidade em ${rotuloEmb}`}
                />
                <Text style={s.qtdSub}>
                  {rotuloEmb}
                  {l.fator > 1 ? ` · ${paraCampo(un)} unidades` : ''}
                </Text>
              </View>
              {editavel && (
                <Pressable
                  style={s.passo}
                  onPress={() => setL({ ...l, quantidade: paraCampo(somarPasso(l, 1, regras)) })}
                  accessibilityRole="button"
                  accessibilityLabel={`Somar ${paraCampo(passo)}`}
                >
                  <MaterialCommunityIcons name="plus" size={26} color={cores.primaria} />
                </Pressable>
              )}
            </View>
            {passo > 1 && <Text style={s.dica}>Anda de {paraCampo(passo)} em {paraCampo(passo)} para fechar no múltiplo da filial.</Text>}

            <View style={s.precos}>
              <View style={[s.campo, precoAplicado > 0 && precoAplicado < pisoEfetivo - 1e-9 && s.campoAbaixo]}>
                <Text style={s.campoRotulo}>Preço por {l.fator > 1 ? 'unidade' : (emb?.unidade ?? 'UN').toLowerCase()}</Text>
                <TextInput
                  style={s.campoValor}
                  value={l.preco}
                  onChangeText={(v) => setL({ ...l, preco: mascararMoeda(v) })}
                  keyboardType="number-pad"
                  selectTextOnFocus
                  editable={editavel}
                  accessibilityLabel="Preço por unidade"
                />
              </View>
              <View style={s.campo}>
                <Text style={s.campoRotulo}>Desconto{l.descontoMaximoPct !== null ? ` (máx. ${paraCampo(l.descontoMaximoPct)}%)` : ''}</Text>
                <TextInput
                  style={s.campoValor}
                  value={desconto ?? `${descontoAtual.toFixed(1).replace('.', ',')}%`}
                  onFocus={() => setDesconto('')}
                  onChangeText={setDesconto}
                  onEndEditing={aplicarDesconto}
                  keyboardType="decimal-pad"
                  editable={editavel}
                  accessibilityLabel="Desconto em porcentagem"
                />
              </View>
            </View>

            {sim && <CampanhaDoItem sim={sim} fator={l.fator} />}
            {sim?.flex && (
              <SaldoFlexDoItem
                sim={sim}
                quantidadeTexto={`${paraCampo(un)} un`}
                diferencaTexto={formatarMoeda(Math.max(0, (sim.situacao.precoCampanha ?? l.precoTabela) - precoAplicado))}
              />
            )}

            {avisos.length > 0 && (
              <View style={{ gap: espaco.sm }}>
                {avisos.map((a, i) => (
                  <Aviso key={i} nivel={a.nivel}>
                    {a.texto}
                  </Aviso>
                ))}
              </View>
            )}

            {editavel && sim?.flex && Math.abs(preco - l.precoTabela) > 0.004 && (
              <Pressable style={s.tabela} onPress={() => setL({ ...l, preco: numeroParaMoeda(l.precoTabela) })} accessibilityRole="button">
                <Text style={s.tabelaTexto}>Usar preço de tabela {formatarMoeda(l.precoTabela * (l.fator > 1 ? l.fator : 1))}{l.fator > 1 ? ` (${rotuloEmb})` : ''}</Text>
              </Pressable>
            )}
          </View>

          <Secao titulo={`Preço${planoNome ? ` · ${planoNome}` : ''}`}>
            <Linha rotulo={`Tabela${coluna ? ` (coluna ${coluna})` : ''}`} valor={formatarMoeda(l.precoTabela)} />
            <Linha rotulo="Mínimo sem autorização" valor={formatarMoeda(pisoEfetivo)} />
            {l.precoMinimoErp !== null && l.precoMinimoErp > pisoDesconto + 1e-9 && (
              <Linha rotulo="De onde vem o mínimo" valor={`Piso do ERP (o desconto daria ${formatarMoeda(pisoDesconto)})`} />
            )}
            {l.fator > 1 && <Linha rotulo={`Por ${rotuloEmb}`} valor={formatarMoeda(preco * l.fator)} />}
            {l.origemPreco && <Linha rotulo="Origem" valor={ORIGEM[l.origemPreco]} />}
          </Secao>

          {(l.bloqueado || l.multiplo || l.aceitaFracao !== null || (mostrarEstoque && l.estoque !== null)) && (
            <Secao titulo={`Estoque${filialNome ? ` · ${filialNome}` : ''}`}>
              {l.bloqueado && <Linha rotulo="Venda" valor="Bloqueada nesta filial" cor={cores.erroTexto} />}
              {mostrarEstoque && l.estoque !== null && (
                <Linha
                  rotulo="Disponível"
                  valor={`${l.estoque <= 0 ? 'Sem estoque' : `${paraCampo(l.estoque)} un`}${l.estoqueEm ? ` · ${haQuantoTempo(l.estoqueEm)}` : ''}`}
                  cor={l.estoque <= 0 ? cores.erroTexto : undefined}
                />
              )}
              <Linha rotulo="Múltiplo de venda" valor={l.multiplo && l.multiplo > 1 ? `${paraCampo(l.multiplo)} un` : 'Livre'} />
              {l.aceitaFracao !== null && <Linha rotulo="Fração" valor={l.aceitaFracao ? 'Aceita' : 'Não aceita'} />}
              <Linha rotulo="Venda sem estoque" valor={filialVendeSemEstoque ? 'A filial aceita' : 'A filial não aceita'} />
            </Secao>
          )}

          {ultimaCompra !== undefined && (
            <Secao titulo="Última compra do cliente">
              <Linha rotulo="Quantidade" valor={`${paraCampo(ultimaCompra)} un`} />
            </Secao>
          )}

          {l.embalagens.length > 0 && (
            <Secao titulo="Cadastro">
              {l.embalagens.map((e) => (
                <Linha key={e.codigo_barras} rotulo={`${e.unidade ?? 'UN'}${e.fator > 1 ? ` ${paraCampo(e.fator)}` : ''}`} valor={`EAN ${e.codigo_barras}`} />
              ))}
            </Secao>
          )}
        </ScrollView>

        {editavel && (
          <View style={[s.rodape, { paddingBottom: Math.max(insets.bottom, espaco.md) }]}>
            {existe && (
              <Pressable style={s.tirar} onPress={onTirar} accessibilityRole="button">
                <Text style={s.tirarTexto}>Remover</Text>
              </Pressable>
            )}
            <Pressable
              style={[s.confirmar, (!quantidadeOk || l.bloqueado || flexImpede) && { opacity: 0.45 }]}
              disabled={!quantidadeOk || l.bloqueado || flexImpede}
              onPress={() => {
                const q = arredondarAoPasso(Math.max(0, numeroDigitado(l.quantidade)), passo);
                onConfirmar({ ...l, quantidade: paraCampo(Math.round(q * 1000) / 1000) });
              }}
              accessibilityRole="button"
            >
              <Text style={s.confirmarTexto}>
                {flexImpede
                  ? 'Preço passa do limite do flex'
                  : `${existe ? 'Atualizar' : 'Incluir'} · ${formatarMoeda(subtotal)}${vaiParaAutorizacao ? ' (vai para autorização)' : ''}`}
              </Text>
            </Pressable>
          </View>
        )}
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <View style={s.secao}>
      <Text style={s.secaoTitulo}>{titulo}</Text>
      {children}
    </View>
  );
}

function Linha({ rotulo, valor, cor }: { rotulo: string; valor: string; cor?: string }) {
  return (
    <View style={s.linha}>
      <Text style={s.linhaRotulo}>{rotulo}</Text>
      <Text style={[s.linhaValor, cor ? { color: cor } : null]}>{valor}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  cabeca: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, padding: espaco.lg, backgroundColor: cores.fundoCard, borderBottomWidth: 1, borderBottomColor: cores.borda },
  nome: { ...tipografia.subtitulo, color: cores.texto },
  codigo: { ...tipografia.corpoSecundario, color: cores.textoSecundario, fontVariant: ['tabular-nums'] },
  seloNovo: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', marginTop: 4, paddingHorizontal: espaco.sm, height: 20, borderRadius: raio.pill, backgroundColor: cores.sucessoFundo },
  seloNovoTexto: { ...tipografia.legenda, fontSize: 11, color: cores.sucessoTexto },
  entrada: { backgroundColor: cores.fundoCard, padding: espaco.lg, gap: espaco.lg, borderBottomWidth: 1, borderBottomColor: cores.borda },
  embalagens: { flexDirection: 'row', gap: espaco.sm, padding: 4, borderRadius: raio.md, backgroundColor: cores.fundo },
  embalagem: { flex: 1, alignItems: 'center', paddingVertical: espaco.sm, borderRadius: raio.sm },
  embalagemMarcada: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.primariaBorda },
  embalagemTexto: { ...tipografia.destaque, color: cores.texto },
  embalagemSub: { fontSize: 11, color: cores.textoSecundario },
  quantidade: { flexDirection: 'row', alignItems: 'center', gap: espaco.md },
  passo: { width: 56, height: 56, borderRadius: raio.lg, backgroundColor: cores.primariaClara, alignItems: 'center', justifyContent: 'center' },
  qtd: { fontSize: 40, fontWeight: '800', color: cores.texto, textAlign: 'center', minWidth: 120, paddingVertical: 0, fontVariant: ['tabular-nums'] },
  qtdSub: { ...tipografia.corpoSecundario, color: cores.textoSecundario, fontVariant: ['tabular-nums'] },
  dica: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario, textAlign: 'center', marginTop: -espaco.sm },
  precos: { flexDirection: 'row', gap: espaco.md },
  campo: { flex: 1, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md, paddingHorizontal: espaco.md, paddingVertical: espaco.sm, backgroundColor: cores.fundo },
  campoAbaixo: { borderColor: cores.acento, backgroundColor: cores.acentoClaro },
  campoRotulo: { ...tipografia.legenda, color: cores.textoSecundario },
  campoValor: { ...tipografia.subtitulo, color: cores.texto, paddingVertical: 2, fontVariant: ['tabular-nums'] },
  secao: { paddingHorizontal: espaco.lg, paddingTop: espaco.xl, gap: espaco.sm },
  secaoTitulo: { ...tipografia.rotulo, color: cores.textoSecundario, marginBottom: 2 },
  linha: { flexDirection: 'row', justifyContent: 'space-between', gap: espaco.lg },
  linhaRotulo: { ...tipografia.corpoSecundario, color: cores.textoSecundario, flexShrink: 0 },
  linhaValor: { ...tipografia.corpoSecundario, color: cores.texto, fontWeight: '700', textAlign: 'right', flexShrink: 1, fontVariant: ['tabular-nums'] },
  rodape: { flexDirection: 'row', gap: espaco.md, paddingHorizontal: espaco.lg, paddingTop: espaco.md, backgroundColor: cores.fundoCard, borderTopWidth: 1, borderTopColor: cores.borda },
  tirar: { height: 52, paddingHorizontal: espaco.lg, borderRadius: raio.md, backgroundColor: cores.erroFundo, justifyContent: 'center' },
  tirarTexto: { ...tipografia.botao, color: cores.erroTexto },
  confirmar: { flex: 1, height: 52, borderRadius: raio.md, backgroundColor: cores.primaria, alignItems: 'center', justifyContent: 'center' },
  confirmarTexto: { ...tipografia.botao, color: cores.onPrimaria, fontVariant: ['tabular-nums'] },
  tabela: { height: 46, borderRadius: raio.md, borderWidth: 1, borderColor: cores.bordaForte, backgroundColor: cores.fundoCard, alignItems: 'center', justifyContent: 'center' },
  tabelaTexto: { ...tipografia.botao, fontSize: 14, color: cores.texto },
});
