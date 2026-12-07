jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));

import type { ItemCarteira } from './carteira';
import { chipDe } from './carteiraVendedor';
import { categoriaDoCliente, destinosComoChegar, distanciaAte, estiloPino, filtrosDoMapa, legendaDoMapa, passaNoFiltroDoMapa, regiaoDoMapa, temCoordenada } from './mapaClientes';
import { cores } from '../theme';
import type { PontoVenda } from '../types/api';

// docs/151 — clientes no mapa: cor do pino, filtros, enquadramento e "Como chegar".

it('pino com a situação mais importante; sem nenhuma, neutro', () => {
  expect(categoriaDoCliente([chipDe('hoje'), chipDe('bloqueado'), chipDe('vendido')])).toBe('vendido');
  expect(categoriaDoCliente([chipDe('hoje'), chipDe('sem_compra')])).toBe('sem_compra');
  expect(categoriaDoCliente([chipDe('hoje')])).toBe('hoje');
  expect(categoriaDoCliente([chipDe('ativo')])).toBe('ativo');
  expect(categoriaDoCliente([])).toBe('ativo');
});

it('cores dos tokens do app e legenda com cliente novo só quando há', () => {
  expect(estiloPino('vendido', 30).cor).toBe(cores.sucesso);
  expect(estiloPino('bloqueado', 30).cor).toBe(cores.erro);
  expect(estiloPino('cadastro', 30)).toMatchObject({ cor: cores.branco, borda: cores.acentoEscuro, tracejado: true });
  expect(estiloPino('sem_compra', 45).rotulo).toBe('Sem compra +45 dias');
  expect(legendaDoMapa(30, false).map((l) => l.categoria)).not.toContain('cadastro');
  expect(legendaDoMapa(30, true).map((l) => l.categoria)).toContain('cadastro');
});

it('filtros do mapa: vendido hoje pela situação do dia', () => {
  expect(filtrosDoMapa(30).map(([id]) => id)).toEqual(['todos', 'hoje', 'vendido', 'bloqueado', 'credito', 'sem_compra']);
  const item = { cliente: { comercial: { bloqueado: true } }, situacao: 'POSITIVADO', naRota: false } as unknown as ItemCarteira;
  expect(passaNoFiltroDoMapa(item, 'vendido', '2026-12-07', 30)).toBe(true);
  expect(passaNoFiltroDoMapa(item, 'bloqueado', '2026-12-07', 30)).toBe(true);
  expect(passaNoFiltroDoMapa({ ...item, situacao: 'A_VISITAR' }, 'vendido', '2026-12-07', 30)).toBe(false);
});

it('coordenada: nula ou 0,0 não vai ao mapa', () => {
  expect(temCoordenada({ latitude: null, longitude: null })).toBe(false);
  expect(temCoordenada({ latitude: 0, longitude: 0 })).toBe(false);
  expect(temCoordenada({ latitude: -3.1, longitude: -60 })).toBe(true);
  expect(distanciaAte(null, { latitude: -3.1, longitude: -60 })).toBeNull();
  expect(distanciaAte({ latitude: -3.1, longitude: -60 }, { latitude: null, longitude: null })).toBeNull();
  expect(Math.round(distanciaAte({ latitude: -3.1, longitude: -60 }, { latitude: -3.1, longitude: -60.01 })!)).toBeGreaterThan(1000);
});

it('enquadra o vendedor e os mais perto; sem posição, todos', () => {
  const perto = Array.from({ length: 10 }, (_, i) => ({ latitude: -3.1 - i * 0.001, longitude: -60 }));
  const longe = { latitude: -10, longitude: -50 };
  const comPosicao = regiaoDoMapa([...perto, longe], { latitude: -3.1, longitude: -60 })!;
  expect(comPosicao.latitudeDelta).toBeLessThan(1);
  const semPosicao = regiaoDoMapa([...perto, longe], null)!;
  expect(semPosicao.latitudeDelta).toBeGreaterThan(5);
  expect(regiaoDoMapa([], null)).toBeUndefined();
  expect(regiaoDoMapa([perto[0]], null)!.latitudeDelta).toBe(0.02);
});

it('como chegar pela coordenada, pelo endereço ou nada', () => {
  const base = { latitude: null, longitude: null, endereco: null, numero: null, bairro: null, cidade: null, uf: null } as unknown as PontoVenda;
  expect(destinosComoChegar({ ...base, latitude: -3.1, longitude: -60 })!.google).toBe('https://www.google.com/maps/dir/?api=1&destination=-3.1,-60');
  expect(destinosComoChegar({ ...base, latitude: -3.1, longitude: -60 })!.waze).toBe('https://waze.com/ul?ll=-3.1,-60&navigate=yes');
  const porEndereco = destinosComoChegar({ ...base, endereco: 'Rua A', numero: '10', cidade: 'Manaus', uf: 'AM' } as PontoVenda)!;
  expect(porEndereco.google).toContain(encodeURIComponent('Rua A, 10 - Manaus/AM'));
  expect(destinosComoChegar(base)).toBeNull();
});
