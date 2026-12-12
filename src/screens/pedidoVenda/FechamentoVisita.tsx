import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ColherAssinatura, DesenhoAssinatura } from '../../components/QuadroAssinatura';
import { enderecoEscolhido, rotuloEndereco } from '../../lib/assinatura';
import type { ModoAssinaturaPedido } from '../../lib/api/parametros';
import { cores, espaco, raio, tipografia } from '../../theme';
import type { AssinaturaPayload, EnderecoEntrega } from '../../types/api';
import { EscolhaCondicao } from './EscolhaCondicao';
import { Celula, Grupo } from './ui';

// Fechamento na visita (docs/170, Praxis #456), na aba Fechar: endereço de entrega (os do cliente,
// vindos do ERP) e a assinatura do comprador. Cada parte só aparece com o seu parâmetro ligado.

const DO_CADASTRO = 'cadastro';

export interface PropsFechamentoVisita {
  editavel: boolean;
  /** null = PEDIDO_VENDA_ENDERECO_ENTREGA desligado (a linha não aparece). */
  enderecos: EnderecoEntrega[] | null;
  enderecoId: string | null;
  /** Texto do endereço que o pedido já tem (quando a lista do aparelho não o traz). */
  enderecoDoPedido: string | null;
  onEndereco: (id: string | null) => void;
  modoAssinatura: ModoAssinaturaPedido;
  /** Assinatura colhida agora (ainda não gravada). */
  assinaturaNova: AssinaturaPayload | null;
  /** Assinatura que o pedido já tem no servidor. */
  assinaturaSalva: { nome: string; assinado_em: string | null } | null;
  /** Os itens mudaram depois da assinatura: ela não vale mais e precisa ser colhida de novo. */
  assinaturaVencida?: boolean;
  onAssinar: (assinatura: AssinaturaPayload) => void;
  onRemoverAssinatura: () => void;
  /** Orçamento não pede assinatura obrigatória. */
  orcamento: boolean;
}

function dataHora(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} às ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function FechamentoVisita(props: PropsFechamentoVisita) {
  const { editavel, enderecos, enderecoId, enderecoDoPedido, onEndereco, modoAssinatura, assinaturaNova, assinaturaSalva, assinaturaVencida, onAssinar, onRemoverAssinatura, orcamento } = props;
  const [escolhendo, setEscolhendo] = useState(false);
  const [assinando, setAssinando] = useState(false);
  const mostrarEndereco = enderecos !== null;
  const mostrarAssinatura = modoAssinatura !== 'DESLIGADA';
  if (!mostrarEndereco && !mostrarAssinatura) return null;

  const escolhido = enderecoEscolhido(enderecos ?? [], enderecoId);
  const textoEndereco = escolhido ? escolhido.texto : enderecoId ? enderecoDoPedido : null;
  const rotulo = escolhido ? rotuloEndereco(escolhido) : enderecoId && enderecoDoPedido ? 'Endereço escolhido' : 'Endereço do cadastro';
  const assinatura = assinaturaNova ?? assinaturaSalva;
  const obrigatoria = modoAssinatura === 'OBRIGATORIA' && !orcamento;

  return (
    <>
      {mostrarEndereco && (
        <Grupo titulo="Entregar em">
          <Celula
            primeira
            rotulo={rotulo}
            sub={textoEndereco ?? (enderecos!.length ? 'O endereço principal do cliente' : 'O cliente não tem outro endereço de entrega no ERP')}
            onPress={editavel && enderecos!.length ? () => setEscolhendo(true) : undefined}
          />
        </Grupo>
      )}

      {mostrarAssinatura && (
        <Grupo titulo={obrigatoria ? 'Assinatura do comprador (obrigatória)' : 'Assinatura do comprador'}>
          {assinatura ? (
            <View style={s.assinada}>
              {assinaturaNova && (
                <View style={s.desenho}>
                  <DesenhoAssinatura tracos={assinaturaNova.tracos} proporcao={assinaturaNova.proporcao} largura={240} />
                </View>
              )}
              <View style={s.linha}>
                <MaterialCommunityIcons name="check-circle" size={18} color={cores.sucesso} />
                <Text style={s.nome} numberOfLines={2}>
                  Assinado por {assinatura.nome}
                  {assinatura.assinado_em ? ` em ${dataHora(assinatura.assinado_em)}` : ''}
                </Text>
              </View>
              {assinaturaNova && <Text style={s.legenda}>A assinatura vai junto quando o pedido for gravado ou enviado.</Text>}
              {editavel && (
                <View style={s.botoes}>
                  <Pressable style={s.botao} onPress={() => setAssinando(true)} accessibilityRole="button">
                    <MaterialCommunityIcons name="draw" size={18} color={cores.primaria} />
                    <Text style={s.botaoTexto}>Assinar de novo</Text>
                  </Pressable>
                  <Pressable style={s.botao} onPress={onRemoverAssinatura} accessibilityRole="button">
                    <MaterialCommunityIcons name="trash-can-outline" size={18} color={cores.erroTexto} />
                    <Text style={[s.botaoTexto, { color: cores.erroTexto }]}>Remover</Text>
                  </Pressable>
                </View>
              )}
            </View>
          ) : editavel ? (
            <Pressable style={s.assinar} onPress={() => setAssinando(true)} accessibilityRole="button">
              <MaterialCommunityIcons name="draw" size={20} color={cores.primaria} />
              <View style={{ flex: 1 }}>
                <Text style={s.assinarTexto}>Colher assinatura do comprador</Text>
                {assinaturaVencida ? (
                  <Text style={[s.legenda, { color: cores.acentoTexto }]}>Os itens mudaram depois da assinatura. Colha de novo com o comprador.</Text>
                ) : (
                  <Text style={s.legenda}>{obrigatoria ? 'Sua empresa exige a assinatura para enviar o pedido.' : 'Opcional. Aparece no espelho do pedido.'}</Text>
                )}
              </View>
              <MaterialCommunityIcons name="chevron-right" size={20} color={cores.textoTerciario} />
            </Pressable>
          ) : (
            <Celula primeira rotulo="Sem assinatura" sub={assinaturaVencida ? 'Os itens mudaram depois da assinatura.' : undefined} />
          )}
        </Grupo>
      )}

      {mostrarEndereco && (
        <EscolhaCondicao
          visivel={escolhendo}
          titulo="Endereço de entrega"
          ajuda="Os endereços de entrega deste cliente que vieram do ERP."
          opcoes={[
            { id: DO_CADASTRO, rotulo: 'Endereço do cadastro', sub: 'O endereço principal do cliente' },
            ...enderecos!.map((e) => ({ id: e.id, rotulo: rotuloEndereco(e) + (e.padrao ? ' (padrão)' : ''), sub: e.texto })),
          ]}
          marcada={enderecoId ?? DO_CADASTRO}
          onEscolher={(id) => {
            setEscolhendo(false);
            onEndereco(id === DO_CADASTRO ? null : id);
          }}
          onFechar={() => setEscolhendo(false)}
        />
      )}

      {mostrarAssinatura && (
        <ColherAssinatura
          visivel={assinando}
          nomeInicial={assinatura?.nome ?? ''}
          onConfirmar={(a) => {
            setAssinando(false);
            onAssinar(a);
          }}
          onFechar={() => setAssinando(false)}
        />
      )}
    </>
  );
}

const s = StyleSheet.create({
  assinada: { padding: espaco.md, gap: espaco.sm },
  desenho: { alignSelf: 'flex-start', borderBottomWidth: 1, borderColor: cores.borda },
  linha: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
  nome: { ...tipografia.corpo, color: cores.texto, flex: 1 },
  legenda: { ...tipografia.legenda, color: cores.textoSecundario },
  botoes: { flexDirection: 'row', gap: espaco.sm, flexWrap: 'wrap' },
  botao: { flexDirection: 'row', alignItems: 'center', gap: espaco.xs, minHeight: 40, paddingHorizontal: espaco.md, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda, backgroundColor: cores.fundoCard },
  botaoTexto: { ...tipografia.legenda, fontSize: 14, color: cores.primaria, fontWeight: '600' },
  assinar: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, padding: espaco.md, minHeight: 56 },
  assinarTexto: { ...tipografia.corpo, color: cores.primaria, fontWeight: '600' },
});
