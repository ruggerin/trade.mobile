import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import type { MudancaPedido } from '../../lib/api/posVendaPedido';
import { motivoDaSaida, resumirMudancas, variacao } from '../../lib/mudancasPedido';
import type { NavegacaoPosVenda } from '../../navigation/rotasPosVenda';
import { cores, espaco, raio, tipografia } from '../../theme';
import { Botao, dataHora, moedaBR, Rodape, TopoTicket, ui } from './ui';

type Props = NativeStackScreenProps<NavegacaoPosVenda, 'OQueMudou'>;

// "O que mudou" (docs/137 §4, protótipo "Mudou"): depois de duplicar ou de transformar o orçamento, o
// pedido novo já existe em rascunho no servidor; aqui o vendedor vê o que o recálculo de hoje mudou
// (docs/136 §1.3) antes de abrir o pedido.
export function OQueMudouScreen({ navigation, route }: Props) {
  const { origem, pedido, mudancas, anterior } = route.params;
  const itensNovos = pedido.itens?.length ?? pedido.total_itens ?? 0;
  const r = resumirMudancas(mudancas, itensNovos);
  const feitoEm = dataHora(anterior.criadoEm).slice(0, 5);
  const orcamento = origem === 'orcamento';

  return (
    <View style={ui.tela}>
      <TopoTicket
        titulo="O que mudou"
        sub={orcamento ? `${anterior.titulo} · ${anterior.cliente} · feito em ${feitoEm}` : `Duplicando: ${anterior.titulo} de ${feitoEm} · ${pedido.ponto_venda?.fantasia ?? anterior.cliente}`}
        onVoltar={() => navigation.goBack()}
      />
      <ScrollView contentContainerStyle={ui.corpo}>
        <View style={s.resumo}>
          <Numero rotulo="Antes" valor={moedaBR(anterior.total)} />
          <Numero rotulo="Agora" valor={moedaBR(pedido.total)} forte />
          <Numero rotulo="Itens" valor={`${itensNovos} de ${anterior.itens}`} />
        </View>

        {mudancas.length === 0 && <Text style={s.semNada}>Nada mudou: os mesmos itens, com os mesmos preços.</Text>}

        {r.sairam.length > 0 && (
          <Grupo titulo={`Saíram do pedido (${r.sairam.length})`} cor={cores.erroTexto}>
            {r.sairam.map((m, i) => (
              <Linha key={chave(m, i)} primeira={i === 0} nome={m.produto?.descricao ?? 'Produto'} sub={motivoDaSaida(m)} />
            ))}
          </Grupo>
        )}
        {r.subiu.length > 0 && (
          <Grupo titulo={`Preço subiu (${r.subiu.length})`} cor={cores.acentoTexto}>
            {r.subiu.map((m, i) => (
              <LinhaPreco key={chave(m, i)} primeira={i === 0} m={m} />
            ))}
          </Grupo>
        )}
        {r.caiu.length > 0 && (
          <Grupo titulo={`Preço caiu (${r.caiu.length})`} cor={cores.sucessoTexto}>
            {r.caiu.map((m, i) => (
              <LinhaPreco key={chave(m, i)} primeira={i === 0} m={m} />
            ))}
          </Grupo>
        )}
        {r.ajustes.length > 0 && (
          <Grupo titulo={`Outros ajustes (${r.ajustes.length})`} cor={cores.primariaEscura}>
            {r.ajustes.map((m, i) => (
              <Linha key={chave(m, i)} primeira={i === 0} nome={m.produto?.descricao ?? 'Pedido'} sub={m.mensagem} />
            ))}
          </Grupo>
        )}

        {mudancas.length > 0 && (
          <Text style={s.semMudanca}>
            = {r.semMudanca} {r.semMudanca === 1 ? 'item sem mudança' : 'itens sem mudança'}
            {orcamento ? '' : ' · descontos negociados não são copiados'}
          </Text>
        )}
      </ScrollView>
      <Rodape>
        <Botao titulo="Abrir pedido em rascunho" icone="file-document-edit-outline" onPress={() => navigation.replace('PedidoVenda', { pedidoId: pedido.id })} />
        <Text style={s.nota}>
          {orcamento ? 'O orçamento virou pedido em rascunho e saiu da aba Orçamentos. Ele só vai ao ERP depois de enviado.' : `${anterior.titulo} não muda. O novo nasce como rascunho.`}
        </Text>
      </Rodape>
    </View>
  );
}

const chave = (m: MudancaPedido, i: number) => `${m.tipo}:${m.produto?.id ?? i}:${i}`;

function Numero({ rotulo, valor, forte }: { rotulo: string; valor: string; forte?: boolean }) {
  return (
    <View style={{ flex: 1 }}>
      <Text style={s.numeroRotulo}>{rotulo}</Text>
      <Text style={[s.numeroValor, forte && { color: cores.primaria }]} numberOfLines={1} adjustsFontSizeToFit>
        {valor}
      </Text>
    </View>
  );
}

function Grupo({ titulo, cor, children }: { titulo: string; cor: string; children: ReactNode }) {
  return (
    <View style={{ gap: espaco.xs }}>
      <Text style={[s.grupoTitulo, { color: cor }]} accessibilityRole="header">
        {titulo}
      </Text>
      <View style={s.grupo}>{children}</View>
    </View>
  );
}

function Linha({ nome, sub, primeira }: { nome: string; sub: string; primeira: boolean }) {
  return (
    <View style={[s.linha, !primeira && s.divisor]}>
      <Text style={s.nome}>{nome}</Text>
      <Text style={s.sub}>{sub}</Text>
    </View>
  );
}

function LinhaPreco({ m, primeira }: { m: MudancaPedido; primeira: boolean }) {
  const de = Number(m.de);
  const para = Number(m.para);
  return (
    <View style={[s.linha, s.linhaPreco, !primeira && s.divisor]}>
      <Text style={[s.nome, { flex: 1 }]}>{m.produto?.descricao ?? 'Produto'}</Text>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={s.de}>{moedaBR(de)}</Text>
        <Text style={s.para}>
          {moedaBR(para)} <Text style={s.pct}>{variacao(de, para)}</Text>
        </Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  resumo: { flexDirection: 'row', gap: espaco.md, backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, padding: espaco.lg },
  numeroRotulo: { ...tipografia.rotulo, color: cores.textoSecundario },
  numeroValor: { ...tipografia.subtitulo, color: cores.texto, fontVariant: ['tabular-nums'] },
  semNada: { ...tipografia.corpo, color: cores.textoSecundario, textAlign: 'center', padding: espaco.lg },
  grupoTitulo: { ...tipografia.destaque, fontSize: 14 },
  grupo: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, paddingHorizontal: espaco.lg },
  linha: { paddingVertical: espaco.md, gap: 2 },
  linhaPreco: { flexDirection: 'row', alignItems: 'center', gap: espaco.md },
  divisor: { borderTopWidth: 1, borderTopColor: cores.divisor },
  nome: { ...tipografia.destaque, fontSize: 14, color: cores.texto },
  sub: { ...tipografia.corpoSecundario, fontSize: 12.5, color: cores.textoSecundario },
  de: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoTerciario, textDecorationLine: 'line-through' },
  para: { ...tipografia.destaque, fontSize: 14, color: cores.texto, fontVariant: ['tabular-nums'] },
  pct: { fontSize: 12, fontWeight: '700', color: cores.textoSecundario },
  semMudanca: { ...tipografia.corpoSecundario, color: cores.textoSecundario, textAlign: 'center' },
  nota: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario, textAlign: 'center' },
});
