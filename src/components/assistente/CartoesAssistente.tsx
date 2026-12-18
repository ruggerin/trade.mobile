import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../base/Texto';
import type { CartaoAssistente, Formato, ItemRascunho, Tom } from '../../lib/api/assistente';
import type { UltimaCompra } from '../../lib/api/pedidosVenda';
import { rascunhoDoCartao, textoQuantosItens } from '../../lib/assistente';
import { formatarMoeda } from '../../lib/pedidoVenda';
import type { PontoVenda } from '../../types/api';
import { cores, espaco, raio, tipografia } from '../../theme';
import { useAcoesCliente } from '../cliente/useAcoesCliente';
import { lojaParaFicha } from '../inicio/BlocoDoTrade';

// Cartões da resposta do assistente (docs/171 §5, protótipo "RespostaMeta", "RespostaTitulos",
// "RespostaCliente"): os números e as listas vêm dos dados do servidor, não do texto do modelo.

const COR_TOM: Record<Tom, { fundo: string; texto: string }> = {
  perigo: { fundo: cores.erroFundo, texto: cores.erro },
  aviso: { fundo: cores.acentoMedio, texto: cores.acentoTexto },
  neutro: { fundo: cores.primariaClara, texto: cores.primariaTexto },
};

function formatar(valor: number | null | undefined, formato?: Formato): string {
  if (valor === null || valor === undefined) return '';
  return formato === 'percentual' ? `${Math.round(valor)}%` : formatarMoeda(valor);
}

export interface AoAbrirCliente {
  (clienteId: string): void;
}

export function CartaoDaResposta({ cartao, onAbrirCliente }: { cartao: CartaoAssistente; onAbrirCliente: AoAbrirCliente }) {
  switch (cartao.tipo) {
    case 'meta':
      return <CartaoMeta cartao={cartao} />;
    case 'numeros':
      return (
        <View style={s.cartao}>
          <Text style={s.titulo}>{cartao.titulo}</Text>
          {cartao.itens.map((i) => (
            <View key={i.rotulo} style={s.linhaNumero}>
              <Text style={s.rotulo}>{i.rotulo}</Text>
              <Text style={s.valor}>{formatar(i.valor, i.formato)}</Text>
            </View>
          ))}
          {!!cartao.aviso && <Text style={s.nota}>{cartao.aviso}</Text>}
        </View>
      );
    case 'clientes':
      return (
        <View style={s.cartao}>
          <Text style={s.titulo}>{cartao.titulo}</Text>
          {!!cartao.destaque && (
            <View style={[s.destaque, { backgroundColor: COR_TOM[cartao.destaque.tom].fundo }]}>
              <Text style={[s.destaqueValor, { color: COR_TOM[cartao.destaque.tom].texto }]}>{formatar(cartao.destaque.valor, cartao.destaque.formato)}</Text>
              <Text style={[s.destaqueRotulo, { color: COR_TOM[cartao.destaque.tom].texto }]}>{cartao.destaque.rotulo}</Text>
            </View>
          )}
          {cartao.itens.map((c, n) => (
            <View key={`${c.ponto_venda_id ?? n}`} style={s.cliente}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.clienteNome} numberOfLines={1}>
                  {c.nome}
                </Text>
                <Text style={s.clienteLinha} numberOfLines={2}>
                  {[c.linha.valor !== undefined ? formatar(c.linha.valor, c.linha.formato) : null, c.linha.texto || null].filter(Boolean).join(' · ')}
                </Text>
                {!!c.selo && (
                  <View style={[s.selo, { backgroundColor: COR_TOM[c.tom ?? 'neutro'].fundo }]}>
                    <Text style={[s.seloTexto, { color: COR_TOM[c.tom ?? 'neutro'].texto }]}>{c.selo}</Text>
                  </View>
                )}
              </View>
              {!!c.ponto_venda_id && (
                <Pressable style={({ pressed }) => [s.botaoLinha, pressed && s.pressionado]} onPress={() => onAbrirCliente(c.ponto_venda_id!)} accessibilityRole="button" accessibilityLabel={`Abrir cliente ${c.nome}`}>
                  <Text style={s.botaoLinhaTexto}>Abrir cliente</Text>
                </Pressable>
              )}
            </View>
          ))}
          {cartao.total > cartao.itens.length && <Text style={s.nota}>E mais {cartao.total - cartao.itens.length} na lista completa.</Text>}
        </View>
      );
    case 'produtos':
      return <CartaoProdutos clienteId={cartao.ponto_venda_id} cliente={cartao.cliente} itens={cartao.itens} fora={cartao.ficaram_fora.length} />;
    case 'trade':
      return (
        <View style={[s.cartao, { backgroundColor: cores.acentoClaro, borderColor: cores.acentoBorda }]}>
          <Text style={[s.titulo, { color: cores.acentoTexto }]}>{cartao.titulo}</Text>
          {cartao.itens.map((i, n) => (
            <View key={n} style={s.linhaTrade}>
              <MaterialCommunityIcons name={i.tom === 'perigo' ? 'alert-circle-outline' : 'information-outline'} size={16} color={COR_TOM[i.tom].texto} />
              <Text style={[s.corpo, { flex: 1 }]}>{i.texto}</Text>
            </View>
          ))}
        </View>
      );
    case 'recusa':
      return (
        <View style={s.recusa}>
          <MaterialCommunityIcons name="shield-lock-outline" size={16} color={cores.acentoTexto} />
          <Text style={s.recusaTexto}>{cartao.rotulo}</Text>
        </View>
      );
    default:
      return null;
  }
}

function CartaoMeta({ cartao }: { cartao: Extract<CartaoAssistente, { tipo: 'meta' }> }) {
  const largura = `${Math.min(100, Math.max(0, cartao.percentual))}%` as const;
  return (
    <View style={s.cartao}>
      <View style={s.linhaNumero}>
        <Text style={s.rotulo}>Realizado</Text>
        <Text style={s.rotulo}>Meta {formatarMoeda(cartao.meta)}</Text>
      </View>
      <View style={s.linhaNumero}>
        <Text style={s.metaValor}>{formatarMoeda(cartao.realizado)}</Text>
        <Text style={s.metaPct}>{Math.round(cartao.percentual)}%</Text>
      </View>
      <View style={s.trilho} accessibilityLabel={`${Math.round(cartao.percentual)}% da meta`}>
        <View style={[s.barra, { width: largura }]} />
        {cartao.esperado_percentual !== null && <View style={[s.marca, { left: `${Math.min(100, cartao.esperado_percentual)}%` }]} />}
      </View>
      {cartao.esperado_percentual !== null && (
        <Text style={s.nota}>Traço: onde deveria estar hoje ({Math.round(cartao.esperado_percentual)}%, {formatarMoeda((cartao.meta * cartao.esperado_percentual) / 100)})</Text>
      )}
      <View style={s.linhaNumero}>
        <Text style={s.rotulo}>Falta</Text>
        <Text style={s.valor}>{formatarMoeda(cartao.falta)}</Text>
      </View>
      {cartao.por_dia !== null && (
        <View style={s.linhaNumero}>
          <Text style={s.rotulo}>Por dia ({cartao.dias_restantes} dias de venda, contando hoje)</Text>
          <Text style={s.valor}>{formatarMoeda(cartao.por_dia)}</Text>
        </View>
      )}
    </View>
  );
}

/** Produtos sugeridos com marcação; "Emitir pedido" abre o pedido como rascunho, sem enviar nada. */
function CartaoProdutos({ clienteId, cliente, itens, fora }: { clienteId: string; cliente: string; itens: ItemRascunho[]; fora: number }) {
  const [marcados, setMarcados] = useState<Set<string>>(() => new Set(itens.map((i) => i.produto.id)));
  const lojaQuery = useQuery({ queryKey: ['assistente-loja', clienteId], queryFn: () => lojaParaFicha(clienteId), staleTime: 5 * 60_000 });
  const rascunho = rascunhoDoCartao(itens, marcados);
  const total = rascunho.reduce((soma, i) => soma + i.produto.preco_tabela * i.quantidade, 0);

  function alternar(id: string) {
    setMarcados((atual) => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });
  }

  return (
    <View style={s.cartao}>
      <Text style={s.titulo}>
        {itens.length === 1 ? '1 produto' : `${itens.length} produtos`} para {cliente}
      </Text>
      {itens.map((i) => {
        const marcado = marcados.has(i.produto.id);
        return (
          <Pressable key={i.produto.id} style={s.produto} onPress={() => alternar(i.produto.id)} accessibilityRole="checkbox" accessibilityState={{ checked: marcado }}>
            <MaterialCommunityIcons name={marcado ? 'checkbox-marked' : 'checkbox-blank-outline'} size={22} color={marcado ? cores.primaria : cores.textoTerciario} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.clienteNome} numberOfLines={2}>
                {i.produto.descricao}
              </Text>
              <Text style={s.clienteLinha}>
                {i.quantidade} un. · {formatarMoeda(i.produto.preco_tabela)} a unidade
              </Text>
              {!!i.detalhe && <Text style={s.nota}>{i.detalhe}</Text>}
            </View>
          </Pressable>
        );
      })}
      {fora > 0 && <Text style={s.nota}>{fora === 1 ? '1 produto ficou de fora (inativo ou sem preço).' : `${fora} produtos ficaram de fora (inativos ou sem preço).`}</Text>}
      {lojaQuery.data ? (
        <BotaoEmitir cliente={lojaQuery.data} itens={rascunho} total={total} />
      ) : (
        <Text style={s.nota}>{lojaQuery.isLoading ? 'Carregando o cliente…' : 'Não achei este cliente no aparelho. Abra a carteira com internet e tente de novo.'}</Text>
      )}
      <Text style={s.nota}>O pedido abre como rascunho, com estas quantidades. Você confere, muda e envia.</Text>
    </View>
  );
}

function BotaoEmitir({ cliente, itens, total }: { cliente: PontoVenda; itens: UltimaCompra['itens']; total: number }) {
  const acoes = useAcoesCliente(cliente);
  if (!acoes.emitePedido) return null;
  const vazio = itens.length === 0;
  return (
    <View style={{ gap: espaco.xs }}>
      <Pressable
        style={({ pressed }) => [s.botaoPri, vazio && s.botaoDesligado, pressed && !vazio && { backgroundColor: cores.primariaEscura }]}
        onPress={() => !vazio && acoes.incluirDoAssistente(itens)}
        disabled={vazio}
        accessibilityRole="button"
        accessibilityHint={acoes.dicaIncluir ?? undefined}
      >
        <MaterialCommunityIcons name="cart-plus" size={18} color={cores.onPrimaria} />
        <Text style={s.botaoPriTexto}>{vazio ? 'Marque ao menos um produto' : `Emitir pedido com ${textoQuantosItens(itens.length)} · ${formatarMoeda(total)}`}</Text>
      </Pressable>
      {!!acoes.dicaIncluir && <Text style={s.nota}>{acoes.dicaIncluir}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  cartao: { backgroundColor: cores.fundoCard, borderRadius: raio.md, borderWidth: 1, borderColor: cores.borda, padding: espaco.md, gap: espaco.sm },
  titulo: { ...tipografia.destaque, color: cores.texto },
  corpo: { ...tipografia.corpoSecundario, color: cores.texto },
  rotulo: { ...tipografia.corpoSecundario, color: cores.textoSecundario, flexShrink: 1 },
  valor: { ...tipografia.destaque, color: cores.texto },
  nota: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  linhaNumero: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: espaco.sm },
  metaValor: { ...tipografia.titulo, color: cores.texto },
  metaPct: { ...tipografia.subtitulo, color: cores.primaria },
  trilho: { height: 10, borderRadius: raio.pill, backgroundColor: cores.primariaMedia, overflow: 'hidden' },
  barra: { height: 10, backgroundColor: cores.primaria },
  marca: { position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: cores.branco },
  destaque: { borderRadius: raio.sm, padding: espaco.sm, gap: 2 },
  destaqueValor: { ...tipografia.subtitulo },
  destaqueRotulo: { ...tipografia.legenda },
  cliente: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm, paddingVertical: espaco.xs, borderTopWidth: 1, borderTopColor: cores.divisor },
  clienteNome: { ...tipografia.destaque, color: cores.texto },
  clienteLinha: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  selo: { alignSelf: 'flex-start', borderRadius: raio.pill, paddingHorizontal: espaco.sm, paddingVertical: 2, marginTop: 2 },
  seloTexto: { ...tipografia.legenda },
  botaoLinha: { borderWidth: 1, borderColor: cores.primariaBorda, borderRadius: raio.sm, paddingHorizontal: espaco.sm, paddingVertical: espaco.xs },
  botaoLinhaTexto: { ...tipografia.legenda, color: cores.primariaEscura },
  pressionado: { opacity: 0.8 },
  linhaTrade: { flexDirection: 'row', gap: espaco.xs, alignItems: 'flex-start' },
  recusa: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: espaco.xs, backgroundColor: cores.acentoClaro, borderRadius: raio.pill, paddingHorizontal: espaco.sm, paddingVertical: espaco.xs },
  recusaTexto: { ...tipografia.legenda, color: cores.acentoTexto },
  produto: { flexDirection: 'row', gap: espaco.sm, alignItems: 'flex-start', paddingVertical: espaco.xs, borderTopWidth: 1, borderTopColor: cores.divisor },
  botaoPri: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espaco.xs, backgroundColor: cores.primaria, borderRadius: raio.md, paddingVertical: espaco.md, paddingHorizontal: espaco.md },
  botaoDesligado: { backgroundColor: cores.bordaForte },
  botaoPriTexto: { ...tipografia.botao, color: cores.onPrimaria, flexShrink: 1, textAlign: 'center' },
});
