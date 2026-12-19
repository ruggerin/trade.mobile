import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../../components/base/Texto';
import { resumoContagem, tituloContagem, type ContagemAlertas, type GrupoAlerta } from '../../../lib/alertasPedido';
import { formatarMoeda } from '../../../lib/pedidoVenda';
import { cores, espaco, raio, tipografia } from '../../../theme';
import type { PedidoVendaHistorico } from '../../../types/api';
import { Celula, Grupo } from '../ui';
import { COR_GRUPO } from './PainelAlertas';
import { CampanhasEFlexFechar, ValoresCampanhasFlex, type PropsCampanhasFlex } from '../flex/ResumoCampanhasFlex';

const numero = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const pct = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });

export interface AcaoFechar {
  rotulo: string;
  icone: keyof typeof MaterialCommunityIcons.glyphMap;
  perigo?: boolean;
  onPress: () => void;
  desabilitada?: boolean;
}

// Aba Fechar do vendedor (docs/140, #442; protótipo "12 · Fechar pedido"): o cartão dos pontos para
// ver antes de enviar, o resumo com tabela e desconto, as observações e os botões "Salvar como
// orçamento" e "Salvar rascunho". O "Revisar e enviar" fica no rodapé da tela.
export function AbaFecharVendedor({
  situacao,
  editavel,
  contagem,
  onAlertas,
  condicoes,
  onCondicoes,
  itens,
  volumes,
  valores,
  campanhasFlex,
  observacao,
  observacaoEntrega,
  onTexto,
  historico,
  orcamento,
  onSalvarOrcamento,
  onSalvarRascunho,
  rascunhoDesabilitado,
  outrasAcoes,
  comissao = null,
  rupturas = null,
}: {
  situacao: ReactNode;
  editavel: boolean;
  contagem: ContagemAlertas;
  onAlertas: () => void;
  condicoes: { valor: string; sub: string };
  onCondicoes: () => void;
  itens: number;
  volumes: number;
  valores: { tabela: number; total: number; desconto: number; descontoPct: number };
  // Campanhas de venda e saldo flex (docs/160); null com os dois parâmetros desligados = como antes.
  campanhasFlex?: PropsCampanhasFlex | null;
  observacao: string;
  observacaoEntrega: string;
  onTexto: (campo: 'obs' | 'entrega', valor: string) => void;
  historico: PedidoVendaHistorico[];
  // Pedido que já é orçamento: a validade aparece no topo.
  orcamento: { validade: string; vencido: boolean } | null;
  onSalvarOrcamento: (() => void) | null;
  onSalvarRascunho: (() => void) | null;
  rascunhoDesabilitado: boolean;
  outrasAcoes: AcaoFechar[];
  // Comissão prevista (docs/163): null = PEDIDO_VENDA_COMISSAO desligado, a linha não aparece.
  comissao?: { valor: string; sub: string } | null;
  // Bloco "Rupturas do trade · X de Y no pedido" (docs/168), logo abaixo dos pontos antes de enviar.
  rupturas?: ReactNode;
}) {
  const grupos: GrupoAlerta[] = ['impede', 'atencao', 'autorizacao'];
  // Com o saldo flex no pedido, a comissão prevista vira o cartão ao lado do "Saldo flex", como no
  // protótipo V3 (PedidoFechar); sem o flex, segue como linha do Resumo (integração V3, docs/164).
  const comissaoNoCartao = Boolean(comissao && campanhasFlex?.resumo.flex);
  const pior: GrupoAlerta | null = contagem.impede ? 'impede' : contagem.autorizacao ? 'autorizacao' : contagem.atencao ? 'atencao' : null;

  return (
    <ScrollView contentContainerStyle={{ padding: espaco.lg, gap: espaco.xl }} keyboardShouldPersistTaps="handled">
      {situacao}

      {orcamento && (
        <View style={[s.orcamento, orcamento.vencido && { backgroundColor: cores.erroFundo, borderColor: cores.erroBorda }]}>
          <MaterialCommunityIcons name="file-document-edit-outline" size={20} color={orcamento.vencido ? cores.erroTexto : cores.primaria} />
          <View style={{ flex: 1 }}>
            <Text style={[s.orcamentoTitulo, orcamento.vencido && { color: cores.erroTexto }]}>{orcamento.vencido ? 'Orçamento vencido' : 'Orçamento'}</Text>
            <Text style={s.orcamentoSub}>{orcamento.validade}. O orçamento não vai ao ERP: para enviar, transforme em pedido.</Text>
          </View>
        </View>
      )}

      {editavel && (
        <Pressable
          style={[s.cartao, pior && { borderColor: COR_GRUPO[pior].borda }]}
          onPress={onAlertas}
          accessibilityRole="button"
          accessibilityLabel={`${tituloContagem(contagem)}. ${resumoContagem(contagem)}`}
        >
          <View style={s.cartaoTopo}>
            <View style={[s.cartaoIcone, { backgroundColor: pior ? COR_GRUPO[pior].fundo : cores.sucessoFundo }]}>
              <MaterialCommunityIcons name={pior ? 'alert-outline' : 'check'} size={20} color={pior ? COR_GRUPO[pior].forte : cores.sucesso} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.cartaoTitulo}>{tituloContagem(contagem)}</Text>
              <Text style={s.cartaoSub}>{contagem.total ? resumoContagem(contagem) : 'Tudo certo. O pedido pode ser enviado.'}</Text>
            </View>
            <MaterialCommunityIcons name="chevron-right" size={20} color={cores.textoSecundario} />
          </View>
          {contagem.total > 0 && (
            <View style={s.chips}>
              {grupos
                .filter((g) => contagem[g] > 0)
                .map((g) => (
                  <View key={g} style={[s.chip, { backgroundColor: COR_GRUPO[g].fundo }]}>
                    <Text style={[s.chipTexto, { color: COR_GRUPO[g].forte }]}>
                      {contagem[g]} {g === 'impede' ? 'Impede' : g === 'atencao' ? 'Atenção' : 'Autorização'}
                    </Text>
                  </View>
                ))}
            </View>
          )}
        </Pressable>
      )}

      {rupturas}

      <Grupo titulo="Resumo">
        <Celula primeira rotulo="Itens e volumes" valor={`${itens} ${itens === 1 ? 'item' : 'itens'} · ${numero(volumes)} ${volumes === 1 ? 'volume' : 'volumes'}`} />
        <Celula rotulo="Condição" sub={condicoes.sub || null} valor={condicoes.valor} onPress={editavel ? onCondicoes : undefined} />
        {campanhasFlex ? (
          <ValoresCampanhasFlex resumo={campanhasFlex.resumo} />
        ) : (
          <>
            <Celula rotulo="Valor de tabela" valor={formatarMoeda(valores.tabela)} />
            {valores.desconto !== 0 && (
              <Celula
                rotulo={valores.desconto > 0 ? `Desconto (−${pct(valores.descontoPct)}%)` : `Acréscimo (+${pct(-valores.descontoPct)}%)`}
                valor={`${valores.desconto > 0 ? '−' : '+'}${formatarMoeda(Math.abs(valores.desconto))}`}
              />
            )}
            <Celula rotulo="Total" valor={formatarMoeda(valores.total)} />
          </>
        )}
        {comissao && !comissaoNoCartao && <Celula rotulo="Comissão prevista" sub={comissao.sub} valor={comissao.valor} />}
      </Grupo>

      {campanhasFlex && (
        <CampanhasEFlexFechar
          {...campanhasFlex}
          onCompletar={editavel ? campanhasFlex.onCompletar : null}
          cartoesExtras={
            comissao && comissaoNoCartao ? (
              <View style={s.comissao} accessible accessibilityLabel={`Comissão prevista: ${comissao.valor}, ${comissao.sub}`}>
                <Text style={s.comissaoRotulo}>Comissão prevista</Text>
                <Text style={s.comissaoValor}>{comissao.valor}</Text>
                <Text style={s.comissaoSub}>{comissao.sub}</Text>
              </View>
            ) : undefined
          }
        />
      )}

      <Grupo titulo="Observação do pedido">
        {editavel ? (
          <TextInput
            style={s.texto}
            value={observacao}
            onChangeText={(v) => onTexto('obs', v)}
            placeholder="Vai junto com o pedido para o ERP"
            placeholderTextColor={cores.textoTerciario}
            multiline
            maxLength={2000}
            accessibilityLabel="Observação do pedido"
          />
        ) : (
          <Text style={s.leitura}>{observacao || '—'}</Text>
        )}
      </Grupo>

      <Grupo titulo="Entrega">
        {editavel ? (
          <TextInput
            style={[s.texto, { minHeight: 64 }]}
            value={observacaoEntrega}
            onChangeText={(v) => onTexto('entrega', v)}
            placeholder="Ex.: receber até as 11 h, falar com o Sr. João"
            placeholderTextColor={cores.textoTerciario}
            multiline
            maxLength={500}
            accessibilityLabel="Observação de entrega"
          />
        ) : (
          <Text style={s.leitura}>{observacaoEntrega || '—'}</Text>
        )}
      </Grupo>

      {(onSalvarOrcamento || onSalvarRascunho) && (
        <View style={s.linhaBotoes}>
          {onSalvarOrcamento && (
            <Pressable style={s.botao} onPress={onSalvarOrcamento} accessibilityRole="button">
              <MaterialCommunityIcons name="file-document-edit-outline" size={18} color={cores.primaria} />
              <Text style={s.botaoTexto}>{orcamento ? 'Mudar a validade' : 'Salvar como orçamento'}</Text>
            </Pressable>
          )}
          {onSalvarRascunho && (
            <Pressable style={[s.botao, rascunhoDesabilitado && { opacity: 0.45 }]} onPress={onSalvarRascunho} disabled={rascunhoDesabilitado} accessibilityRole="button">
              <MaterialCommunityIcons name="content-save-outline" size={18} color={cores.primaria} />
              <Text style={s.botaoTexto}>{orcamento ? 'Salvar orçamento' : 'Salvar rascunho'}</Text>
            </Pressable>
          )}
        </View>
      )}

      {historico.length > 0 && (
        <Grupo titulo="Histórico">
          {historico.map((h, i) => (
            <View key={h.id} style={[s.historico, i > 0 && s.divisor]}>
              <Text style={s.historicoTexto}>{h.descricao}</Text>
              <Text style={s.historicoData}>
                {new Date(h.created_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                {h.usuario ? ` · ${h.usuario.nome}` : h.acao.includes('_ERP') ? ' · ERP' : ''}
              </Text>
              {h.motivo && h.acao !== 'MENSAGEM_ERP' && <Text style={[s.historicoData, { fontStyle: 'italic' }]}>Motivo: {h.motivo}</Text>}
            </View>
          ))}
        </Grupo>
      )}

      {outrasAcoes.length > 0 && (
        <View style={{ gap: espaco.sm }}>
          {outrasAcoes.map((a) => (
            <Pressable
              key={a.rotulo}
              style={[s.acao, a.perigo && s.acaoPerigo, a.desabilitada && { opacity: 0.45 }]}
              onPress={a.onPress}
              disabled={a.desabilitada}
              accessibilityRole="button"
            >
              <MaterialCommunityIcons name={a.icone} size={18} color={a.perigo ? cores.erroTexto : cores.primaria} />
              <Text style={[s.acaoTexto, a.perigo && { color: cores.erroTexto }]}>{a.rotulo}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  comissao: { flex: 1, backgroundColor: cores.fundoCard, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.borda, padding: espaco.md, gap: 2 },
  comissaoRotulo: { ...tipografia.legenda, color: cores.textoSecundario },
  comissaoValor: { ...tipografia.subtitulo, color: cores.texto, fontVariant: ['tabular-nums'] },
  comissaoSub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  orcamento: { flexDirection: 'row', gap: espaco.md, alignItems: 'flex-start', padding: espaco.md, borderRadius: raio.lg, borderWidth: 1, borderColor: cores.primariaBorda, backgroundColor: cores.primariaClara },
  orcamentoTitulo: { ...tipografia.destaque, color: cores.primaria },
  orcamentoSub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.texto },
  cartao: { backgroundColor: cores.fundoCard, borderRadius: raio.lg, borderWidth: 1.5, borderColor: cores.borda, padding: espaco.md, gap: espaco.sm },
  cartaoTopo: { flexDirection: 'row', alignItems: 'center', gap: espaco.md },
  cartaoIcone: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  cartaoTitulo: { ...tipografia.destaque, color: cores.texto },
  cartaoSub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  chips: { flexDirection: 'row', gap: espaco.sm, flexWrap: 'wrap', paddingLeft: 52 },
  chip: { paddingHorizontal: espaco.sm, height: 24, justifyContent: 'center', borderRadius: raio.pill },
  chipTexto: { ...tipografia.legenda, fontSize: 12 },
  texto: { ...tipografia.corpo, color: cores.texto, minHeight: 88, padding: espaco.md, textAlignVertical: 'top' },
  leitura: { ...tipografia.corpo, color: cores.texto, padding: espaco.md },
  linhaBotoes: { flexDirection: 'row', gap: espaco.sm },
  botao: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espaco.xs, minHeight: 48, paddingHorizontal: espaco.sm, borderRadius: raio.md, borderWidth: 1, borderColor: cores.primariaBorda, backgroundColor: cores.fundoCard },
  botaoTexto: { ...tipografia.legenda, fontSize: 14, color: cores.primaria, textAlign: 'center', flexShrink: 1 },
  historico: { padding: espaco.md, gap: 2 },
  historicoTexto: { ...tipografia.corpoSecundario, color: cores.texto, lineHeight: 19 },
  historicoData: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  divisor: { borderTopWidth: 1, borderTopColor: cores.divisor },
  acao: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espaco.sm, height: 48, borderRadius: raio.md, backgroundColor: cores.primariaClara },
  acaoPerigo: { backgroundColor: cores.erroFundo },
  acaoTexto: { ...tipografia.botao, color: cores.primaria },
});
