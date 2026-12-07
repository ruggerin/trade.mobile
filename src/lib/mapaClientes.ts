import type { MaterialCommunityIcons } from '@expo/vector-icons';
import { cores } from '../theme';
import type { PontoVenda } from '../types/api';
import type { ItemCarteira } from './carteira';
import { passaNoFiltro, type ChaveChip, type Chip } from './carteiraVendedor';
import { calcularDistanciaMetros } from './location/distancia';

// Clientes no mapa (docs/151, protótipo V2 "Mapa"): o pino tem a cor da situação mais importante
// do cliente, na mesma régua dos chips da carteira (docs/138). Tudo sai da carteira já guardada
// no aparelho; a coordenada é a do cadastro (correção pendente não move o pino até o gestor aprovar).

type Icone = keyof typeof MaterialCommunityIcons.glyphMap;

export type CategoriaPino = 'vendido' | 'bloqueado' | 'credito' | 'sem_compra' | 'hoje' | 'ativo' | 'cadastro';
export type FiltroMapa = 'todos' | 'hoje' | 'vendido' | 'bloqueado' | 'credito' | 'sem_compra';

export interface EstiloPino {
  rotulo: string;
  cor: string;
  corIcone: string;
  icone: Icone | null;
  borda: string;
  tracejado: boolean;
}

/** Ordem de importância: o que o vendedor precisa ver primeiro no mapa. */
const ORDEM: CategoriaPino[] = ['vendido', 'bloqueado', 'credito', 'sem_compra', 'hoje', 'ativo'];

export function estiloPino(categoria: CategoriaPino, limiteDias: number): EstiloPino {
  switch (categoria) {
    case 'vendido':
      return { rotulo: 'Vendido hoje', cor: cores.sucesso, corIcone: cores.branco, icone: 'check', borda: cores.branco, tracejado: false };
    case 'bloqueado':
      return { rotulo: 'Bloqueado', cor: cores.erro, corIcone: cores.branco, icone: 'cancel', borda: cores.branco, tracejado: false };
    case 'credito':
      return { rotulo: 'Crédito estourado', cor: cores.erro, corIcone: cores.branco, icone: 'exclamation-thick', borda: cores.branco, tracejado: false };
    case 'sem_compra':
      return { rotulo: `Sem compra +${limiteDias} dias`, cor: cores.acento, corIcone: cores.acentoTexto, icone: 'clock-outline', borda: cores.branco, tracejado: false };
    case 'hoje':
      return { rotulo: 'Visitar hoje', cor: cores.primariaEscura, corIcone: cores.branco, icone: 'map-marker-radius-outline', borda: cores.branco, tracejado: false };
    case 'ativo':
      return { rotulo: 'Ativo', cor: cores.textoSecundario, corIcone: cores.branco, icone: null, borda: cores.branco, tracejado: false };
    case 'cadastro':
      return { rotulo: 'Aguardando aprovação', cor: cores.branco, corIcone: cores.acentoEscuro, icone: 'help', borda: cores.acentoEscuro, tracejado: true };
  }
}

const CATEGORIA_DO_CHIP: Partial<Record<ChaveChip, CategoriaPino>> = {
  vendido: 'vendido',
  bloqueado: 'bloqueado',
  credito: 'credito',
  sem_compra: 'sem_compra',
  hoje: 'hoje',
};

/** A situação mais importante entre os chips do cliente; sem nenhuma, o pino neutro. */
export function categoriaDoCliente(chips: Pick<Chip, 'chave'>[]): CategoriaPino {
  const categorias = new Set(chips.map((c) => CATEGORIA_DO_CHIP[c.chave]).filter(Boolean));
  return ORDEM.find((o) => categorias.has(o)) ?? 'ativo';
}

export function legendaDoMapa(limiteDias: number, comCadastros: boolean): (EstiloPino & { categoria: CategoriaPino })[] {
  const categorias: CategoriaPino[] = [...ORDEM, ...(comCadastros ? (['cadastro'] as CategoriaPino[]) : [])];
  return categorias.map((categoria) => ({ categoria, ...estiloPino(categoria, limiteDias) }));
}

export function filtrosDoMapa(limiteDias: number): [FiltroMapa, string][] {
  return [
    ['todos', 'Todos'],
    ['hoje', 'Visitar hoje'],
    ['vendido', 'Vendido hoje'],
    ['bloqueado', 'Bloqueado'],
    ['credito', 'Crédito estourado'],
    ['sem_compra', `Sem compra +${limiteDias} dias`],
  ];
}

export function passaNoFiltroDoMapa(item: Pick<ItemCarteira, 'cliente' | 'situacao' | 'naRota'>, filtro: FiltroMapa, hoje: string, limiteDias: number): boolean {
  if (filtro === 'vendido') return item.situacao === 'POSITIVADO';
  return passaNoFiltro(item, filtro, hoje, limiteDias);
}

type Ponto = { latitude: number; longitude: number };

export function temCoordenada(c: { latitude: number | null; longitude: number | null }): c is { latitude: number; longitude: number } {
  return c.latitude != null && c.longitude != null && Number.isFinite(c.latitude) && Number.isFinite(c.longitude) && !(c.latitude === 0 && c.longitude === 0);
}

export function distanciaAte(de: Ponto | null, ate: { latitude: number | null; longitude: number | null }): number | null {
  if (!de || !temCoordenada(ate)) return null;
  return calcularDistanciaMetros(de.latitude, de.longitude, ate.latitude, ate.longitude);
}

/** Quantos do mapa enquadrar a partir da posição do vendedor (ele + os mais perto). */
export const CLIENTES_NO_ENQUADRAMENTO = 8;

/**
 * Região inicial: com a posição, o vendedor e os clientes mais perto (a carteira pode estar
 * espalhada pelo estado); sem ela, todos. Folga de 50% e nunca menor que ~2 km.
 */
export function regiaoDoMapa(pontos: Ponto[], posicao: Ponto | null) {
  let alvo = pontos;
  if (posicao) {
    alvo = [...pontos].sort((a, b) => calcularDistanciaMetros(posicao.latitude, posicao.longitude, a.latitude, a.longitude) - calcularDistanciaMetros(posicao.latitude, posicao.longitude, b.latitude, b.longitude)).slice(0, CLIENTES_NO_ENQUADRAMENTO);
    alvo = [...alvo, posicao];
  }
  if (alvo.length === 0) return undefined;
  const lats = alvo.map((p) => p.latitude);
  const lngs = alvo.map((p) => p.longitude);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLng + maxLng) / 2,
    latitudeDelta: Math.max((maxLat - minLat) * 1.5, 0.02),
    longitudeDelta: Math.max((maxLng - minLng) * 1.5, 0.02),
  };
}

/**
 * "Como chegar" no app de mapas do celular: pela coordenada do cadastro, ou pelo endereço quando a
 * loja não tem localização. null = sem nenhum dos dois.
 */
export function destinosComoChegar(cliente: Pick<PontoVenda, 'latitude' | 'longitude' | 'endereco' | 'numero' | 'bairro' | 'cidade' | 'uf'>): { google: string; waze: string } | null {
  if (temCoordenada(cliente)) {
    const ll = `${cliente.latitude},${cliente.longitude}`;
    return { google: `https://www.google.com/maps/dir/?api=1&destination=${ll}`, waze: `https://waze.com/ul?ll=${ll}&navigate=yes` };
  }
  const endereco = [[cliente.endereco, cliente.numero].filter(Boolean).join(', '), cliente.bairro, [cliente.cidade, cliente.uf].filter(Boolean).join('/')].filter(Boolean).join(' - ');
  if (!endereco) return null;
  const q = encodeURIComponent(endereco);
  return { google: `https://www.google.com/maps/dir/?api=1&destination=${q}`, waze: `https://waze.com/ul?q=${q}&navigate=yes` };
}
