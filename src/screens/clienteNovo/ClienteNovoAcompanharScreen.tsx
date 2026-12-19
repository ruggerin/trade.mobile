import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import { buscarClienteNovo, buscarOrcamentoParaPendente } from '../../lib/api/clientesNovos';
import { buscarConfigOrcamento, buscarPedidoSemVisitaPermitido } from '../../lib/api/parametros';
import { listarMeusPedidosVenda } from '../../lib/api/pedidosVenda';
import { listarPontosVenda } from '../../lib/api/pontosVenda';
import { useAuth } from '../../lib/auth/AuthContext';
import { detalheDoHistorico, resumoDoCadastro, seloDoStatus, textoRecebimento, tituloDoHistorico, tomDoStatus } from '../../lib/clienteNovo';
import { COR_DO_TOM } from '../../lib/esteiraPedido';
import { destinoIniciarPedido } from '../../lib/navegacaoVendedor';
import { useEstaOnline } from '../../lib/network';
import { ehOrcamento, textoValidade, type PedidoComOrcamento } from '../../lib/orcamentoPedido';
import { useRecarregarAoFocar } from '../../lib/useRecarregarAoFocar';
import type { NavegacaoClienteNovo } from '../../navigation/rotasClienteNovo';
import { cores, espaco, raio, tipografia } from '../../theme';
import { Aviso, Botao, Cartao, dataHora, EstadoServidor, LinhaValor, moedaBR, Rodape, Selo, TopoTicket, ui } from '../posVenda/ui';

type Props = NativeStackScreenProps<NavegacaoClienteNovo, 'ClienteNovoAcompanhar'>;

// Acompanhar o cadastro do cliente novo (docs/147, protótipo V2 "CadastroAcompanhar"): situação
// (aguardando, correção pedida, aprovado, recusado), histórico, orçamentos do cliente pendente
// (decisão 1: pedido só depois de aprovado) e o botão do que fazer agora.
export function ClienteNovoAcompanharScreen({ navigation, route }: Props) {
  const { id } = route.params;
  const { usuario } = useAuth();
  const online = useEstaOnline();
  const query = useQuery({ queryKey: ['clientes-novos', id], queryFn: () => buscarClienteNovo(id) });
  const c = query.data;
  const lojaId = c?.loja?.id;
  const orcamentoPendente = useQuery({ queryKey: ['cliente-novo-orcamento-pendente'], queryFn: buscarOrcamentoParaPendente });
  const orcamentoConfig = useQuery({ queryKey: ['pedido-venda-orcamento-config'], queryFn: buscarConfigOrcamento });
  const semVisita = useQuery({ queryKey: ['pedido-sem-visita-permitido', usuario?.id], queryFn: () => buscarPedidoSemVisitaPermitido(usuario) });
  const orcamentos = useQuery({
    queryKey: ['clientes-novos', id, 'orcamentos', lojaId],
    queryFn: async () => (await listarMeusPedidosVenda({ ponto_venda_uuid: lojaId, status: ['RASCUNHO'], per_page: 20 })).pedidos_venda.filter(ehOrcamento) as PedidoComOrcamento[],
    enabled: !!lojaId,
    retry: false,
  });
  const { atualizando, puxarParaAtualizar } = useRecarregarAoFocar(query.refetch, orcamentos.refetch);

  if (!c) {
    return (
      <View style={ui.tela}>
        <TopoTicket titulo="Cliente novo" onVoltar={() => navigation.goBack()} />
        {query.isError ? <EstadoServidor online={online} mensagem="Não foi possível abrir o cadastro." onTentar={() => void query.refetch()} /> : <ActivityIndicator style={{ marginTop: espaco.xl }} color={cores.primaria} />}
      </View>
    );
  }

  const nome = c.fantasia || c.razao_social;
  const tom = tomDoStatus(c.status);
  const cor = COR_DO_TOM[tom];
  const resumo = resumoDoCadastro({ ...c, motivo_correcao: c.motivo_correcao ?? null });
  const pedidoLiberado = c.pedido_liberado !== false;
  const lojaAberta = !!c.loja && c.status !== 'RECUSADO';
  // Orçamento para o cliente pendente: a loja provisória existe (parâmetro do servidor) e a empresa usa orçamento.
  const podeOrcamento = lojaAberta && !pedidoLiberado && (orcamentoConfig.data?.habilitado ?? false);
  const codigo = c.erp.codigo_cliente ?? c.loja?.codigo_externo;

  async function abrirLoja(acao: 'orcamento' | 'ficha') {
    if (!c?.loja) return;
    const loja = (await listarPontosVenda().catch(() => null))?.pontos_venda.find((l) => l.id === c.loja!.id);
    if (acao === 'ficha' && loja) return navigation.navigate('Cliente', { cliente: loja });
    // Orçamento: abre o pedido (onde a empresa exige visita, o check-in primeiro); "Salvar como orçamento" no fechamento.
    if (destinoIniciarPedido(semVisita.data) === 'PontoVendaCheckin' && loja) return navigation.navigate('PontoVendaCheckin', { pontoVenda: loja });
    navigation.navigate('PedidoVenda', { pontoVenda: { id: c.loja.id, fantasia: c.loja.fantasia }, soOrcamento: true });
  }

  return (
    <View style={ui.tela}>
      <TopoTicket titulo={nome} sub="Cliente novo" onVoltar={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={ui.corpo} refreshControl={<RefreshControl refreshing={atualizando} onRefresh={puxarParaAtualizar} />}>
        <View style={s.cabeca}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.nome}>{nome}</Text>
            <Text style={s.sub}>
              {codigo ? `Cód. ${codigo}` : c.status === 'RECUSADO' ? 'Sem código' : 'Sem código ainda'} · {[c.endereco, c.numero, c.bairro].filter(Boolean).join(', ')}
            </Text>
          </View>
          <Selo texto={seloDoStatus(c.status)} tom={tom} />
        </View>

        <View style={[s.situacao, { backgroundColor: cor.fundo }]}>
          <Text style={[s.situacaoTitulo, { color: cor.cor }]}>{resumo.titulo}</Text>
          <Text style={[s.situacaoTexto, { color: cor.cor }]}>{resumo.texto}</Text>
        </View>

        <Cartao titulo="Histórico">
          {(c.historico ?? []).length === 0 && <Text style={s.sub}>Enviado em {dataHora(c.solicitado_em ?? c.created_at)}.</Text>}
          {(c.historico ?? []).map((h, i) => {
            const detalhe = detalheDoHistorico(h.status, h.texto);
            const corPonto = COR_DO_TOM[tomDoStatus(h.status)].cor;
            return (
              <View key={`${h.em}-${i}`} style={s.evento}>
                <View style={[s.ponto, { backgroundColor: i === 0 ? cores.primaria : corPonto }]} />
                <View style={{ flex: 1 }}>
                  <Text style={s.eventoTitulo}>{tituloDoHistorico(h.status, h.texto)}</Text>
                  <Text style={s.sub}>
                    {dataHora(h.em)}
                    {h.usuario ? ` · ${h.usuario.nome}` : ''}
                  </Text>
                  {!!detalhe && <Text style={s.eventoDetalhe}>"{detalhe}"</Text>}
                </View>
              </View>
            );
          })}
        </Cartao>

        <Cartao titulo="O que foi pedido">
          <LinhaValor primeira rotulo="CNPJ" valor={c.cnpj_formatado} />
          <LinhaValor rotulo="Comprador" valor={[c.contato_nome, c.contato_telefone].filter(Boolean).join(' · ') || '—'} />
          <LinhaValor rotulo="Recebe" valor={textoRecebimento(c.recebimento?.dias, c.recebimento?.das, c.recebimento?.ate)} />
          <LinhaValor rotulo="Plano" valor={[c.plano_pagamento?.descricao, c.cobranca?.descricao].filter(Boolean).join(' · ') || '—'} />
          <LinhaValor rotulo="Limite pedido" valor={c.limite_credito_desejado != null ? moedaBR(c.limite_credito_desejado) : '—'} />
        </Cartao>

        {lojaAberta && (orcamentoPendente.data || (orcamentos.data?.length ?? 0) > 0) && (
          <Cartao titulo="Orçamentos para este cliente">
            {(orcamentos.data ?? []).length === 0 && <Text style={s.sub}>Nenhum orçamento ainda.</Text>}
            {(orcamentos.data ?? []).map((o, i) => (
              <Pressable key={o.id} style={[s.orcamento, i > 0 && s.divisor]} onPress={() => navigation.navigate('Orcamento', { pedidoId: o.id })} accessibilityRole="button" accessibilityLabel="Abrir orçamento">
                <View style={{ flex: 1 }}>
                  <Text style={s.eventoTitulo}>Orçamento de {dataHora(o.created_at)}</Text>
                  <Text style={s.sub}>
                    {o.total_itens ?? 0} {o.total_itens === 1 ? 'item' : 'itens'}
                    {o.orcamento_validade ? ` · ${textoValidade(o.orcamento_validade)}` : ''}
                  </Text>
                </View>
                <Text style={s.valor}>{moedaBR(o.total)}</Text>
              </Pressable>
            ))}
            {!pedidoLiberado && <Text style={s.nota}>Iniciar pedido libera quando o cadastro for aprovado.</Text>}
          </Cartao>
        )}
        {c.status === 'PENDENTE_APROVACAO' && !c.loja && <Aviso texto="O cliente aparece na sua carteira quando o ERP devolver o código." />}
      </ScrollView>

      <Rodape>
        {c.status === 'CORRECAO_PEDIDA' && c.pode_corrigir && (
          <Botao titulo="Corrigir e reenviar" icone="pencil-outline" onPress={() => navigation.navigate('ClienteNovoCadastro', { corrigirId: c.id })} desabilitado={!online} />
        )}
        {podeOrcamento && <Botao titulo={orcamentos.data?.length ? 'Salvar outro orçamento' : 'Salvar orçamento'} icone="file-document-edit-outline" tipo={c.status === 'CORRECAO_PEDIDA' ? 'secundario' : 'principal'} onPress={() => void abrirLoja('orcamento')} />}
        {pedidoLiberado && lojaAberta && <Botao titulo="Abrir ficha do cliente" icone="storefront-outline" onPress={() => void abrirLoja('ficha')} />}
        <Botao titulo="Voltar ao Início" icone="home-outline" tipo="secundario" onPress={() => navigation.navigate('Inicio')} />
        {pedidoLiberado && lojaAberta && <Text style={s.nota}>Na ficha: Iniciar pedido ou transformar o orçamento em pedido.</Text>}
        {!online && c.status === 'CORRECAO_PEDIDA' && <Text style={s.nota}>Corrigir precisa de internet.</Text>}
      </Rodape>
    </View>
  );
}


const s = StyleSheet.create({
  cabeca: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm, backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, padding: espaco.md },
  nome: { ...tipografia.subtitulo, color: cores.texto },
  sub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario },
  situacao: { borderRadius: raio.lg, padding: espaco.md, gap: espaco.xs },
  situacaoTitulo: { ...tipografia.destaque },
  situacaoTexto: { ...tipografia.corpoSecundario },
  evento: { flexDirection: 'row', gap: espaco.md, paddingVertical: espaco.sm },
  ponto: { width: 10, height: 10, borderRadius: raio.pill, marginTop: 5 },
  eventoTitulo: { ...tipografia.destaque, fontSize: 14, color: cores.texto },
  eventoDetalhe: { ...tipografia.corpoSecundario, color: cores.texto, marginTop: 2 },
  orcamento: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, paddingVertical: espaco.sm },
  divisor: { borderTopWidth: 1, borderTopColor: cores.divisor },
  valor: { ...tipografia.destaque, fontSize: 14, color: cores.texto, fontVariant: ['tabular-nums'] },
  nota: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.textoSecundario, textAlign: 'center', paddingVertical: espaco.xs },
});
