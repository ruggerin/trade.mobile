import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Dimensions, Image, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  itensParaIncluir,
  podeIncluir,
  rotuloEmbalagem,
  somarQuantidade,
  textoPendencias,
  textoQuantidade,
  trocarProduto,
  type CandidatoLeitura,
  type ItemConferencia,
} from '../../../lib/pedidoPorFoto';
import { numeroDigitado, paraCampo } from '../../../lib/pedidoVenda';
import { cores, espaco, raio, tipografia } from '../../../theme';
import type { ProdutoCatalogo } from '../../../types/api';
import { bloqueioDoProduto, type CondicoesDoItem } from '../linhas';
import { Aviso, Miniatura } from '../ui';
import { Botao, pf, Topo } from './comum';
import { TrocarProduto } from './TrocarProduto';
import type { PedidoPorFoto } from './usePedidoPorFoto';

// Candidato que o aparelho não achou no catálogo: só o que a leitura mandou (sem preço nem
// embalagens). Serve para a troca no item; nunca vai para o mapa de produtos (o "Incluir" busca o
// produto completo e confere se pode ser vendido antes de gravar a revisão).
function produtoMinimo(c: CandidatoLeitura): ProdutoCatalogo {
  return { id: c.produto_uuid, descricao: c.descricao, codigo_externo: c.codigo_externo, codigo_barras: null, propriedade: null, ativo: true, status_aprovacao: null, embalagens: [] };
}

function detalheDoItem(i: ItemConferencia): string {
  const partes = [i.produto?.codigo ? `Cód. ${i.produto.codigo}` : null];
  const e = i.embalagem;
  partes.push(e.fator > 1 ? `${e.unidade ? e.unidade.toLowerCase() : 'embalagem'} com ${e.fator}` : 'unidade');
  return partes.filter(Boolean).join(' · ');
}

type Troca = { modo: 'trocar'; chave: string } | { modo: 'acrescentar' } | null;

// Conferência da leitura (protótipo Revisao): todo item passa por aqui. Os em dúvida vêm primeiro,
// com o motivo e o que estava escrito; o botão só libera quando todos têm produto e quantidade.
export function TelaConferir({
  porFoto,
  condicoes,
  exigeCodigoErp,
}: {
  porFoto: PedidoPorFoto;
  condicoes: CondicoesDoItem;
  exigeCodigoErp: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { conferencia, leitura, folhas, produtos } = porFoto;
  const [prontosAbertos, setProntosAbertos] = useState(true);
  const [expandidos, setExpandidos] = useState<Set<string>>(new Set());
  const [troca, setTroca] = useState<Troca>(null);
  const [verFotos, setVerFotos] = useState(false);

  // Item que não pode entrar no pedido (bloqueio) volta para "Confira estes" até trocar ou remover.
  const emDuvida = (i: ItemConferencia) => i.duvidoso || !!i.bloqueio;
  const duvidosos = conferencia.filter((i) => !i.acrescentado && emDuvida(i) && !i.removido);
  const prontos = conferencia.filter((i) => !i.acrescentado && !emDuvida(i) && !i.removido);
  const bloqueio = (p: ProdutoCatalogo) => bloqueioDoProduto(p, condicoes, exigeCodigoErp);
  const acrescentados = conferencia.filter((i) => i.acrescentado && !i.removido);
  const removidos = conferencia.filter((i) => i.removido);
  const pendencia = textoPendencias(conferencia);
  const qtd = itensParaIncluir(conferencia);
  const lidos = conferencia.filter((i) => !i.acrescentado).length;
  const origem = leitura?.tipo === 'texto' ? 'no texto' : `em ${leitura?.fotos ?? folhas.length} ${(leitura?.fotos ?? folhas.length) === 1 ? 'folha' : 'folhas'}`;

  const itemTroca = troca?.modo === 'trocar' ? conferencia.find((i) => i.chave === troca.chave) : undefined;
  const sugeridos: ProdutoCatalogo[] = itemTroca
    ? [
        ...(itemTroca.sugeridoUuid ? [produtos.get(itemTroca.sugeridoUuid)] : []),
        ...itemTroca.candidatos.map((c) => produtos.get(c.produto_uuid) ?? produtoMinimo(c)),
      ].filter((p, k, todos): p is ProdutoCatalogo => !!p && todos.findIndex((x) => x?.id === p.id) === k)
    : [];

  function escolherNaTroca(p: ProdutoCatalogo) {
    porFoto.lembrarProduto(p);
    if (troca?.modo === 'trocar') porFoto.atualizarItem(troca.chave, (i) => trocarProduto(i, p));
    else porFoto.acrescentar(p);
    setTroca(null);
  }

  /** Por que o candidato não pode ser escolhido (null = pode; desconhecido é conferido no "Incluir"). */
  function bloqueioDoCandidato(c: CandidatoLeitura): string | null {
    const conhecido = produtos.get(c.produto_uuid);
    if (conhecido) return bloqueio(conhecido);
    return exigeCodigoErp && !c.codigo_externo ? 'Sem código do ERP' : null;
  }

  function escolherCandidato(chave: string, c: CandidatoLeitura) {
    if (bloqueioDoCandidato(c)) return;
    const p = produtos.get(c.produto_uuid) ?? produtoMinimo(c);
    porFoto.atualizarItem(chave, (i) => trocarProduto(i, p));
  }

  // Função (não componente): um componente definido aqui remontaria a cada letra e o campo de
  // quantidade perderia o foco.
  function cartao(i: ItemConferencia) {
    const q = textoQuantidade(i);
    return (
      <View key={i.chave} style={[s.cartao, i.duvidoso && s.cartaoDuvida]}>
        {!!i.motivo && (
          <View style={s.motivo}>
            <MaterialCommunityIcons name="alert-outline" size={14} color={cores.acentoTexto} />
            <Text style={s.motivoTexto}>{i.motivo}</Text>
          </View>
        )}
        {!!i.bloqueio && (
          <View style={[s.motivo, { backgroundColor: cores.erroFundo }]}>
            <MaterialCommunityIcons name="block-helper" size={14} color={cores.erroTexto} accessibilityLabel="Não pode entrar no pedido" />
            <Text style={[s.motivoTexto, { color: cores.erroTexto }]}>{i.bloqueio}: troque o produto ou remova</Text>
          </View>
        )}
        {!!i.escrito && <Text style={s.escrito}>Escrito: “{i.escrito}”</Text>}
        {i.acrescentado && <Text style={s.escrito}>Você acrescentou</Text>}

        {i.produto ? (
          <View style={s.produto}>
            <Miniatura descricao={i.produto.descricao} tamanho={40} />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text style={s.nome} numberOfLines={2}>
                {i.produto.descricao}
              </Text>
              <Text style={s.detalhe}>{detalheDoItem(i)}</Text>
            </View>
          </View>
        ) : i.candidatos.length > 0 ? (
          <View style={{ gap: espaco.sm }}>
            <Text style={pf.rotulo}>Qual destes?</Text>
            {i.candidatos.map((c) => {
              const motivo = bloqueioDoCandidato(c);
              return (
                <Pressable
                  key={c.produto_uuid}
                  style={[s.candidato, !!motivo && { opacity: 0.6 }]}
                  onPress={() => escolherCandidato(i.chave, c)}
                  disabled={!!motivo}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: false, disabled: !!motivo }}
                  accessibilityLabel={motivo ? `${c.descricao}: ${motivo}, não pode ser escolhido` : `Escolher ${c.descricao}`}
                >
                  <MaterialCommunityIcons name={motivo ? 'block-helper' : 'radiobox-blank'} size={20} color={motivo ? cores.erroTexto : cores.bordaForte} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={s.nome} numberOfLines={2}>
                      {c.descricao}
                    </Text>
                    {!!c.codigo_externo && <Text style={s.detalhe}>Cód. {c.codigo_externo}</Text>}
                    {!!motivo && <Text style={[s.detalhe, { color: cores.erroTexto }]}>{motivo}</Text>}
                  </View>
                </Pressable>
              );
            })}
          </View>
        ) : (
          <Text style={[s.detalhe, { color: cores.acentoTexto }]}>Nenhum produto escolhido. Toque em “Buscar produto”.</Text>
        )}

        {i.produto && (
          <View style={s.quantidade}>
            <Pressable
              style={s.passo}
              onPress={() => porFoto.atualizarItem(i.chave, (x) => somarQuantidade(x, -1))}
              disabled={!i.quantidade}
              accessibilityRole="button"
              accessibilityLabel="Diminuir a quantidade"
            >
              <MaterialCommunityIcons name="minus" size={20} color={cores.primariaEscura} />
            </Pressable>
            <View style={s.qtdCentro}>
              <View style={s.qtdLinha}>
                <TextInput
                  style={[s.qtdInput, i.quantidade === null && { color: cores.acentoEscuro }]}
                  value={i.quantidade === null ? '' : paraCampo(i.quantidade)}
                  placeholder="?"
                  placeholderTextColor={cores.acentoEscuro}
                  keyboardType="decimal-pad"
                  onChangeText={(v) =>
                    porFoto.atualizarItem(i.chave, (x) => {
                      const n = numeroDigitado(v);
                      return { ...x, quantidade: Number.isFinite(n) ? n : null };
                    })
                  }
                  accessibilityLabel={`Quantidade em ${rotuloEmbalagem(i.embalagem)}`}
                />
                <Text style={s.qtdUnidade}>{rotuloEmbalagem(i.embalagem)}</Text>
              </View>
              {!!q.equivale && <Text style={[s.equivale, i.quantidade === null && { color: cores.acentoTexto }]}>{q.equivale}</Text>}
            </View>
            <Pressable style={s.passo} onPress={() => porFoto.atualizarItem(i.chave, (x) => somarQuantidade(x, 1))} accessibilityRole="button" accessibilityLabel="Aumentar a quantidade">
              <MaterialCommunityIcons name="plus" size={20} color={cores.primariaEscura} />
            </Pressable>
          </View>
        )}

        <View style={s.acoes}>
          <Pressable style={s.acao} onPress={() => setTroca({ modo: 'trocar', chave: i.chave })} accessibilityRole="button">
            <MaterialCommunityIcons name="swap-horizontal" size={18} color={cores.primaria} />
            <Text style={s.acaoTexto}>{i.produto ? 'Trocar produto' : 'Buscar produto'}</Text>
          </Pressable>
          <Pressable style={s.acao} onPress={() => porFoto.atualizarItem(i.chave, (x) => ({ ...x, removido: true }))} accessibilityRole="button" accessibilityLabel={`Remover ${i.produto?.descricao ?? i.escrito ?? 'item'}`}>
            <MaterialCommunityIcons name="delete-outline" size={18} color={cores.erroTexto} />
            <Text style={[s.acaoTexto, { color: cores.erroTexto }]}>Remover</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <>
      <Topo
        titulo="Conferir a leitura"
        sub={`${lidos} ${lidos === 1 ? 'item lido' : 'itens lidos'} ${origem}`}
        topo={insets.top}
        onFechar={porFoto.fechar}
        rotuloFechar="Voltar ao pedido (a conferência fica guardada)"
        icone="arrow-left"
        direita={
          folhas.length > 0 ? (
            <Pressable style={s.verFotos} onPress={() => setVerFotos(true)} accessibilityRole="button" accessibilityLabel="Ver as fotos das folhas">
              <MaterialCommunityIcons name="image-multiple-outline" size={18} color={cores.primaria} />
              <Text style={s.acaoTexto}>Ver fotos</Text>
            </Pressable>
          ) : null
        }
      />
      <ScrollView contentContainerStyle={s.conteudo} keyboardShouldPersistTaps="handled">
        {!!leitura?.aviso && <Aviso nivel="avisa">{leitura.aviso}</Aviso>}

        {lidos === 0 && (
          <View style={{ gap: espaco.sm }}>
            <Aviso nivel="info">A leitura não encontrou itens. Envie de novo ou acrescente os itens à mão.</Aviso>
            <Botao rotulo={leitura?.tipo === 'texto' ? 'Corrigir o texto' : 'Trocar as fotos'} icone="camera-outline" tipo="suave" onPress={porFoto.voltarParaFolhas} />
          </View>
        )}

        {duvidosos.length > 0 && (
          <View style={s.grupo}>
            <Text style={s.grupoTitulo}>Confira estes ({duvidosos.length})</Text>
            <Text style={pf.ajuda}>A leitura ficou em dúvida. Compare com a foto e ajuste.</Text>
            {duvidosos.map(cartao)}
          </View>
        )}

        {prontos.length > 0 && (
          <View style={s.grupo}>
            <View style={s.grupoTopo}>
              <Text style={s.grupoTitulo}>Prontos ({prontos.length})</Text>
              <Pressable onPress={() => setProntosAbertos((v) => !v)} accessibilityRole="button" hitSlop={8}>
                <Text style={s.acaoTexto}>{prontosAbertos ? 'Esconder' : 'Mostrar'}</Text>
              </Pressable>
            </View>
            {prontosAbertos && (
              <View style={s.lista}>
                {prontos.map((i, k) =>
                  expandidos.has(i.chave) ? (
                    <View key={i.chave} style={[k > 0 && s.divisor, { padding: espaco.sm }]}>
                      {cartao(i)}
                    </View>
                  ) : (
                    <Pressable
                      key={i.chave}
                      style={[s.linha, k > 0 && s.divisor]}
                      onPress={() => setExpandidos((atual) => new Set(atual).add(i.chave))}
                      accessibilityRole="button"
                      accessibilityLabel={`${i.produto?.descricao}, ${textoQuantidade(i).texto}. Toque para ajustar`}
                    >
                      <MaterialCommunityIcons name="check-circle" size={20} color={cores.sucesso} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={s.nome} numberOfLines={1}>
                          {i.produto?.descricao}
                        </Text>
                        {!!i.escrito && (
                          <Text style={s.detalhe} numberOfLines={1}>
                            Escrito “{i.escrito}”
                          </Text>
                        )}
                      </View>
                      <Text style={s.qtdPronto}>{textoQuantidade(i).texto}</Text>
                    </Pressable>
                  ),
                )}
              </View>
            )}
          </View>
        )}

        {acrescentados.length > 0 && (
          <View style={s.grupo}>
            <Text style={s.grupoTitulo}>Você acrescentou ({acrescentados.length})</Text>
            {acrescentados.map(cartao)}
          </View>
        )}

        <Pressable style={s.adicionar} onPress={() => setTroca({ modo: 'acrescentar' })} accessibilityRole="button">
          <MaterialCommunityIcons name="plus" size={20} color={cores.primaria} />
          <Text style={s.acaoTexto}>Adicionar item que a leitura não pegou</Text>
        </Pressable>

        {removidos.length > 0 && (
          <View style={s.grupo}>
            <Text style={s.grupoTitulo}>Removidos ({removidos.length})</Text>
            {removidos.map((i) => (
              <View key={i.chave} style={s.removido}>
                <Text style={[s.detalhe, { flex: 1 }]} numberOfLines={1}>
                  {i.produto?.descricao ?? i.escrito ?? 'Item'}
                </Text>
                <Pressable onPress={() => porFoto.atualizarItem(i.chave, (x) => ({ ...x, removido: false }))} accessibilityRole="button" hitSlop={8}>
                  <Text style={s.acaoTexto}>Desfazer</Text>
                </Pressable>
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      <View style={[pf.rodape, { paddingBottom: Math.max(insets.bottom, espaco.lg) }]}>
        {!!pendencia && (
          <View style={s.pendencia}>
            <MaterialCommunityIcons name="alert-outline" size={16} color={cores.acentoTexto} />
            <Text style={s.pendenciaTexto}>{pendencia}</Text>
          </View>
        )}
        {!!porFoto.erroIncluir && <Aviso nivel="impede">{porFoto.erroIncluir}</Aviso>}
        <Botao
          rotulo={`Incluir ${qtd} ${qtd === 1 ? 'item' : 'itens'} no pedido`}
          icone="cart-arrow-down"
          onPress={() => void porFoto.incluir(bloqueio)}
          desabilitado={!podeIncluir(conferencia)}
          carregando={porFoto.incluindo}
        />
      </View>

      <TrocarProduto
        visivel={troca !== null}
        titulo={troca?.modo === 'acrescentar' ? 'Adicionar item' : 'Trocar produto'}
        escrito={itemTroca?.escrito ?? null}
        sugeridos={sugeridos}
        condicoes={condicoes}
        exigeCodigoErp={exigeCodigoErp}
        onEscolher={escolherNaTroca}
        onFechar={() => setTroca(null)}
      />

      <Modal visible={verFotos} animationType="fade" onRequestClose={() => setVerFotos(false)}>
        <View style={[s.fotos, { paddingTop: insets.top }]}>
          <Topo titulo="Fotos do pedido" topo={0} onFechar={() => setVerFotos(false)} />
          <ScrollView horizontal pagingEnabled>
            {folhas.map((f, k) => (
              <View key={f.uri} style={{ width: Dimensions.get('window').width, padding: espaco.md, gap: espaco.sm }}>
                <Text style={[pf.rotulo, { color: cores.branco }]}>
                  Folha {k + 1} de {folhas.length}
                </Text>
                <Image source={{ uri: f.uri }} style={{ flex: 1 }} resizeMode="contain" accessibilityLabel={`Foto da folha ${k + 1}`} />
              </View>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}

const s = StyleSheet.create({
  conteudo: { padding: espaco.lg, gap: espaco.lg, paddingBottom: espaco.xxl },
  grupo: { gap: espaco.sm },
  grupoTopo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  grupoTitulo: { ...tipografia.subtitulo, color: cores.texto },
  cartao: { gap: espaco.sm, padding: espaco.md, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.fundoCard },
  cartaoDuvida: { borderColor: cores.acentoBorda },
  motivo: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingHorizontal: espaco.sm, paddingVertical: 3, borderRadius: raio.pill, backgroundColor: cores.acentoMedio },
  motivoTexto: { ...tipografia.legenda, color: cores.acentoTexto },
  escrito: { ...tipografia.corpoSecundario, color: cores.textoSecundario, fontStyle: 'italic' },
  produto: { flexDirection: 'row', alignItems: 'center', gap: espaco.md },
  nome: { ...tipografia.destaque, fontSize: 14, color: cores.texto },
  detalhe: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  candidato: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, padding: espaco.md, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.fundoCard },
  quantidade: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  passo: { width: 48, height: 48, borderRadius: raio.md, backgroundColor: cores.primariaClara, alignItems: 'center', justifyContent: 'center' },
  qtdCentro: { flex: 1, alignItems: 'center' },
  qtdLinha: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  qtdInput: { ...tipografia.titulo, color: cores.texto, minWidth: 48, textAlign: 'right', paddingVertical: 0, fontVariant: ['tabular-nums'] },
  qtdUnidade: { ...tipografia.destaque, color: cores.textoSecundario },
  equivale: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  acoes: { flexDirection: 'row', gap: espaco.sm, borderTopWidth: 1, borderTopColor: cores.divisor, paddingTop: espaco.sm },
  acao: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44 },
  acaoTexto: { ...tipografia.destaque, fontSize: 14, color: cores.primaria },
  lista: { backgroundColor: cores.fundoCard, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.borda, overflow: 'hidden' },
  linha: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, padding: espaco.md, minHeight: 56 },
  divisor: { borderTopWidth: 1, borderTopColor: cores.divisor },
  qtdPronto: { ...tipografia.destaque, color: cores.texto, fontVariant: ['tabular-nums'] },
  adicionar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espaco.sm, minHeight: 48, borderRadius: raio.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: cores.primariaBorda },
  removido: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, padding: espaco.md, borderRadius: raio.md, backgroundColor: cores.divisor },
  pendencia: { flexDirection: 'row', gap: 6, alignItems: 'flex-start' },
  pendenciaTexto: { ...tipografia.corpoSecundario, color: cores.acentoTexto, fontWeight: '600', flex: 1 },
  verFotos: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: espaco.sm, minHeight: 40 },
  fotos: { flex: 1, backgroundColor: cores.preto },
});
