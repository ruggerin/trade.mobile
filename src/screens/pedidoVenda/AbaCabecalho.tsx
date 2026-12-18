import { StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../components/base/Texto';
import { formatarMoeda } from '../../lib/pedidoVenda';
import { cores, espaco, raio, tipografia } from '../../theme';
import type { ChaveCondicao } from './TicketPedido';
import { Celula, Etiqueta, Grupo } from './ui';

export interface CelulaCondicao {
  chave: ChaveCondicao;
  rotulo: string;
  valor: string;
  sub?: string | null;
}

export interface CreditoCliente {
  limite: number | null;
  disponivel: number | null;
  titulos_vencidos: number | null;
  titulos_vencidos_qtd?: number | null;
}

// Cabeçalho do pedido (docs/121): condições, a situação do cliente no ERP e a identificação.
export function AbaCabecalho({
  editavel,
  condicoes,
  onCondicao,
  credito,
  total,
  bloqueado,
  motivoBloqueio,
  ultimaCompra,
  numeroPedidoCliente,
  previsaoEntrega,
  onTexto,
}: {
  editavel: boolean;
  condicoes: CelulaCondicao[];
  onCondicao: (chave: ChaveCondicao) => void;
  credito: CreditoCliente | null;
  total: number;
  bloqueado: boolean | null;
  motivoBloqueio: string | null;
  ultimaCompra: string | null;
  numeroPedidoCliente: string;
  previsaoEntrega: string;
  onTexto: (campo: 'numero' | 'previsao', valor: string) => void;
}) {
  const limite = credito?.limite ?? null;
  const disponivel = credito?.disponivel ?? null;
  const usado = limite !== null && disponivel !== null ? Math.max(0, limite - disponivel) : 0;
  const passa = disponivel !== null && total > disponivel;

  return (
    <View style={{ gap: espaco.xl }}>
      {condicoes.length > 0 && (
        <Grupo titulo="Condições">
          {condicoes.map((c, i) => (
            <Celula key={c.chave} primeira={i === 0} rotulo={c.rotulo} sub={c.sub} valor={c.valor} onPress={editavel ? () => onCondicao(c.chave) : undefined} />
          ))}
        </Grupo>
      )}

      <Grupo titulo="Cliente">
        {disponivel !== null && (
          <View style={s.credito}>
            <View style={s.creditoTopo}>
              <Text style={s.creditoRotulo}>Crédito disponível</Text>
              <Text style={[s.creditoValor, passa && { color: cores.erroTexto }]}>{formatarMoeda(disponivel)}</Text>
            </View>
            {limite !== null && limite > 0 && (
              <>
                <View style={s.medidor}>
                  <View style={{ width: `${Math.min(100, (usado / limite) * 100)}%`, backgroundColor: cores.bordaForte }} />
                  <View style={{ width: `${Math.min(100 - Math.min(100, (usado / limite) * 100), (total / limite) * 100)}%`, backgroundColor: passa ? cores.erro : cores.primaria }} />
                </View>
                <Text style={s.creditoSub}>
                  Limite {formatarMoeda(limite)} · este pedido usa {formatarMoeda(total)}
                </Text>
              </>
            )}
          </View>
        )}
        {!!credito?.titulos_vencidos && (
          <Celula
            primeira={disponivel === null}
            rotulo="Títulos vencidos"
            sub={credito.titulos_vencidos_qtd ? `${credito.titulos_vencidos_qtd} ${credito.titulos_vencidos_qtd === 1 ? 'título' : 'títulos'}` : null}
            valor={formatarMoeda(credito.titulos_vencidos)}
            corValor={cores.acentoTexto}
          />
        )}
        {bloqueado !== null && (
          <Celula primeira={disponivel === null && !credito?.titulos_vencidos} rotulo="Situação no ERP" sub={bloqueado ? motivoBloqueio : null}>
            <Etiqueta nivel={bloqueado ? 'impede' : 'ok'}>{bloqueado ? 'Bloqueado' : 'Liberado'}</Etiqueta>
          </Celula>
        )}
        <Celula primeira={disponivel === null && !credito?.titulos_vencidos && bloqueado === null} rotulo="Última compra" valor={ultimaCompra ?? '—'} />
      </Grupo>

      <Grupo titulo="Identificação">
        <View style={s.campo}>
          <Text style={s.campoRotulo}>Nº do pedido do cliente</Text>
          {editavel ? (
            <TextInput
              style={s.input}
              value={numeroPedidoCliente}
              onChangeText={(v) => onTexto('numero', v)}
              placeholder="Ordem de compra do comprador (opcional)"
              placeholderTextColor={cores.textoTerciario}
              maxLength={40}
              autoCapitalize="characters"
            />
          ) : (
            <Text style={s.leitura}>{numeroPedidoCliente || '—'}</Text>
          )}
        </View>
        <View style={[s.campo, s.divisor]}>
          <Text style={s.campoRotulo}>Previsão de entrega</Text>
          {editavel ? (
            <TextInput
              style={s.input}
              value={previsaoEntrega}
              onChangeText={(v) => onTexto('previsao', v)}
              placeholder="dd/mm/aaaa"
              placeholderTextColor={cores.textoTerciario}
              keyboardType="number-pad"
              maxLength={10}
            />
          ) : (
            <Text style={s.leitura}>{previsaoEntrega || '—'}</Text>
          )}
        </View>
      </Grupo>
    </View>
  );
}

const s = StyleSheet.create({
  credito: { padding: espaco.lg, gap: espaco.sm },
  creditoTopo: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: espaco.md },
  creditoRotulo: { ...tipografia.corpo, color: cores.texto, fontWeight: '600' },
  creditoValor: { ...tipografia.subtitulo, color: cores.texto, fontVariant: ['tabular-nums'] },
  medidor: { flexDirection: 'row', height: 8, borderRadius: raio.pill, backgroundColor: cores.divisor, overflow: 'hidden' },
  creditoSub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario, fontVariant: ['tabular-nums'] },
  campo: { paddingHorizontal: espaco.lg, paddingVertical: espaco.md, gap: 6 },
  divisor: { borderTopWidth: 1, borderTopColor: cores.divisor },
  campoRotulo: { ...tipografia.legenda, color: cores.textoSecundario },
  input: { ...tipografia.corpo, color: cores.texto, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.md, paddingHorizontal: espaco.md, paddingVertical: 10, backgroundColor: cores.fundo },
  leitura: { ...tipografia.corpo, color: cores.texto },
});
