import { MaterialCommunityIcons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COR_DO_TOM, type Tom } from '../../lib/esteiraPedido';
import { cores, espaco, raio, tipografia } from '../../theme';

// Peças das telas de depois do envio do app do vendedor (docs/137): topo índigo com voltar, abas com
// sublinhado âmbar, selo de situação e botões com verbo. Cores só dos tokens do tema.

export type Icone = keyof typeof MaterialCommunityIcons.glyphMap;

export function TopoTicket({ titulo, sub, onVoltar, rotuloVoltar = 'Voltar', direita, children }: {
  titulo: string;
  sub?: string | null;
  onVoltar: () => void;
  rotuloVoltar?: string;
  direita?: ReactNode;
  children?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.topo, { paddingTop: insets.top + espaco.xs }]}>
      <StatusBar style="light" />
      <View style={s.topoLinha}>
        <Pressable onPress={onVoltar} hitSlop={8} style={s.voltar} accessibilityRole="button" accessibilityLabel={rotuloVoltar}>
          <MaterialCommunityIcons name="chevron-left" size={28} color={cores.ticketTexto} />
        </Pressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          {!!sub && (
            <Text style={s.topoSub} numberOfLines={1}>
              {sub}
            </Text>
          )}
          <Text style={s.topoTitulo} numberOfLines={1} accessibilityRole="header">
            {titulo}
          </Text>
        </View>
        {direita}
      </View>
      {children}
    </View>
  );
}

export function AbasTicket<T extends string>({ abas, ativa, onEscolher }: { abas: { id: T; nome: string }[]; ativa: T; onEscolher: (id: T) => void }) {
  return (
    <View style={s.abas} accessibilityRole="tablist">
      {abas.map((a) => {
        const marcada = a.id === ativa;
        return (
          <Pressable
            key={a.id}
            style={[s.aba, marcada && s.abaMarcada]}
            onPress={() => onEscolher(a.id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: marcada }}
          >
            <Text style={[s.abaTexto, marcada && { color: cores.ticketTexto }]} numberOfLines={1}>
              {a.nome}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Selo({ texto, tom }: { texto: string; tom: Tom }) {
  const c = COR_DO_TOM[tom];
  return (
    <View style={[s.selo, { backgroundColor: c.fundo }]}>
      <Text style={[s.seloTexto, { color: c.cor }]} numberOfLines={1}>
        {texto}
      </Text>
    </View>
  );
}

export function Botao({ titulo, onPress, icone, tipo = 'principal', ocupado, desabilitado, rotulo }: {
  titulo: string;
  onPress: () => void;
  icone?: Icone;
  tipo?: 'principal' | 'secundario' | 'perigo';
  ocupado?: boolean;
  desabilitado?: boolean;
  rotulo?: string;
}) {
  const principal = tipo === 'principal';
  const cor = principal ? cores.onPrimaria : tipo === 'perigo' ? cores.erroTexto : cores.primaria;
  const inativo = desabilitado || ocupado;
  return (
    <Pressable
      style={({ pressed }) => [
        s.botao,
        principal ? s.botaoPrincipal : s.botaoSecundario,
        pressed && !inativo && { backgroundColor: principal ? cores.primariaEscura : cores.primariaMedia },
        inativo && { opacity: 0.55 },
      ]}
      onPress={onPress}
      disabled={inativo}
      accessibilityRole="button"
      accessibilityLabel={rotulo ?? titulo}
      accessibilityState={{ disabled: !!inativo, busy: !!ocupado }}
    >
      {ocupado ? <ActivityIndicator color={cor} /> : icone ? <MaterialCommunityIcons name={icone} size={20} color={cor} /> : null}
      <Text style={[s.botaoTexto, { color: cor }]} numberOfLines={1}>
        {titulo}
      </Text>
    </Pressable>
  );
}

export function Rodape({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return <View style={[s.rodape, { paddingBottom: insets.bottom + espaco.md }]}>{children}</View>;
}

export function Cartao({ children, titulo }: { children: ReactNode; titulo?: string }) {
  return (
    <View style={s.cartao}>
      {!!titulo && <Text style={s.cartaoTitulo}>{titulo}</Text>}
      {children}
    </View>
  );
}

export function LinhaValor({ rotulo, valor, primeira }: { rotulo: string; valor: string; primeira?: boolean }) {
  return (
    <View style={[s.linhaValor, !primeira && s.divisor]}>
      <Text style={s.linhaRotulo}>{rotulo}</Text>
      <Text style={s.linhaTexto}>{valor}</Text>
    </View>
  );
}

export function Aviso({ texto, icone = 'information-outline', tom = 'info' }: { texto: string; icone?: Icone; tom?: Tom }) {
  const c = tom === 'info' ? { cor: cores.primariaEscura, fundo: cores.primariaClara } : { cor: tom === 'erro' ? cores.erroTexto : tom === 'atencao' ? cores.acentoTexto : cores.textoSecundario, fundo: tom === 'erro' ? cores.erroFundo : tom === 'atencao' ? cores.acentoClaro : cores.divisor };
  return (
    <View style={[s.aviso, { backgroundColor: c.fundo }]}>
      <MaterialCommunityIcons name={icone} size={18} color={c.cor} />
      <Text style={[s.avisoTexto, { color: c.cor }]}>{texto}</Text>
    </View>
  );
}

/** Tela que depende do servidor, sem internet ou com erro: mensagem clara e "Tentar de novo". */
export function EstadoServidor({ online, mensagem, onTentar }: { online: boolean; mensagem: string; onTentar: () => void }) {
  return (
    <View style={s.estado}>
      <MaterialCommunityIcons name={online ? 'alert-circle-outline' : 'cloud-off-outline'} size={40} color={cores.textoTerciario} />
      <Text style={s.estadoTexto}>{online ? mensagem : 'Sem conexão. Esta tela precisa de internet; os pedidos fechados no aparelho continuam na fila e são enviados quando a conexão voltar.'}</Text>
      <Botao titulo="Tentar de novo" icone="refresh" tipo="secundario" onPress={onTentar} />
    </View>
  );
}

export const moedaBR = (v: number | null | undefined): string =>
  v === null || v === undefined || Number.isNaN(v) ? '—' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** "07/12 10:41" no fuso do aparelho. */
export function dataHora(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** "08/12/2026" de "2026-12-08". */
export function dataDeIso(iso: string | null | undefined): string {
  const m = iso ? /^(\d{4})-(\d{2})-(\d{2})/.exec(iso) : null;
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '—';
}

export const ui = StyleSheet.create({
  tela: { flex: 1, backgroundColor: cores.fundo },
  corpo: { padding: espaco.lg, gap: espaco.md, paddingBottom: espaco.xxl },
});

const s = StyleSheet.create({
  topo: { backgroundColor: cores.ticket, paddingHorizontal: espaco.md, paddingBottom: espaco.sm, gap: espaco.sm },
  topoLinha: { flexDirection: 'row', alignItems: 'center', gap: espaco.xs, minHeight: 48 },
  voltar: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  topoSub: { ...tipografia.corpoSecundario, fontSize: 12, color: cores.ticketTextoSecundario },
  topoTitulo: { ...tipografia.subtitulo, color: cores.ticketTexto },
  abas: { flexDirection: 'row', marginHorizontal: -espaco.md, paddingHorizontal: espaco.sm, marginBottom: -espaco.sm },
  aba: { flex: 1, alignItems: 'center', paddingVertical: espaco.md, borderBottomWidth: 3, borderBottomColor: 'transparent' },
  abaMarcada: { borderBottomColor: cores.ticketMeta },
  abaTexto: { ...tipografia.legenda, fontSize: 13, color: cores.ticketTextoSecundario },
  selo: { alignSelf: 'flex-start', borderRadius: raio.pill, paddingHorizontal: espaco.sm, paddingVertical: 3, maxWidth: '100%' },
  seloTexto: { ...tipografia.legenda, fontSize: 11.5 },
  botao: { flex: 1, minHeight: 50, borderRadius: raio.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espaco.sm, paddingHorizontal: espaco.md },
  botaoPrincipal: { backgroundColor: cores.primaria },
  botaoSecundario: { backgroundColor: cores.primariaClara },
  botaoTexto: { ...tipografia.botao },
  rodape: { paddingHorizontal: espaco.lg, paddingTop: espaco.md, gap: espaco.sm, backgroundColor: cores.fundoCard, borderTopWidth: 1, borderTopColor: cores.borda },
  cartao: { backgroundColor: cores.fundoCard, borderWidth: 1, borderColor: cores.borda, borderRadius: raio.lg, paddingHorizontal: espaco.lg, paddingVertical: espaco.sm },
  cartaoTitulo: { ...tipografia.rotulo, color: cores.textoSecundario, paddingTop: espaco.sm, paddingBottom: espaco.xs },
  linhaValor: { flexDirection: 'row', justifyContent: 'space-between', gap: espaco.md, paddingVertical: espaco.sm },
  divisor: { borderTopWidth: 1, borderTopColor: cores.divisor },
  linhaRotulo: { ...tipografia.corpoSecundario, color: cores.textoSecundario },
  linhaTexto: { ...tipografia.corpoSecundario, color: cores.texto, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
  aviso: { flexDirection: 'row', gap: espaco.sm, alignItems: 'flex-start', borderRadius: raio.md, padding: espaco.md },
  avisoTexto: { ...tipografia.corpoSecundario, flex: 1 },
  estado: { alignItems: 'center', padding: espaco.xl, gap: espaco.md },
  estadoTexto: { ...tipografia.corpoSecundario, color: cores.textoSecundario, textAlign: 'center' },
});

/** "2 emb. (24 un)" quando a quantidade fecha a embalagem; senão "24 un". Quantidade é sempre em unidade. */
export function quantidadeDoItem(quantidade: number, fator: number | null | undefined): string {
  const q = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
  if (fator && fator > 1 && Number.isInteger(quantidade / fator)) return `${q(quantidade / fator)} emb. (${q(quantidade)} un)`;
  return `${q(quantidade)} un`;
}
