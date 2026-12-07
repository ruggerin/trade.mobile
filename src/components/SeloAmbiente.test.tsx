// Chamado #42 — selo de HOMOLOGAÇÃO no app: aparece fora de produção, ocupa a área da barra de
// status e zera o recuo do topo das telas abaixo (sem espaço dobrado). Em produção nada muda.
//
// O ambiente do build é lido quando o módulo carrega, então cada teste recarrega tudo (React
// incluído, senão os hooks pegam outra cópia dele).

/* eslint-disable @typescript-eslint/no-require-imports */
import type { ReactTestRenderer } from 'react-test-renderer';

const METRICAS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 47, bottom: 34, left: 0, right: 0 } };

function carregar(urlApi: string) {
  process.env.EXPO_PUBLIC_API_URL = urlApi;
  jest.resetModules();
  const React = require('react') as typeof import('react');
  const { Text } = require('react-native') as typeof import('react-native');
  const { act, create } = require('react-test-renderer') as typeof import('react-test-renderer');
  const { SafeAreaProvider, useSafeAreaInsets } = require('react-native-safe-area-context') as typeof import('react-native-safe-area-context');
  const ambiente = require('../lib/ambiente') as typeof import('../lib/ambiente');
  const { ComSeloAmbiente } = require('./SeloAmbiente') as typeof import('./SeloAmbiente');

  function RecuoDaTela() {
    return React.createElement(Text, null, `topo=${useSafeAreaInsets().top}`);
  }

  let arvore!: ReactTestRenderer;
  act(() => {
    arvore = create(
      React.createElement(SafeAreaProvider, { initialMetrics: METRICAS }, React.createElement(ComSeloAmbiente, null, React.createElement(RecuoDaTela))),
    );
  });

  return {
    act,
    ambiente,
    tela: () => arvore.root.findByType(RecuoDaTela),
    textos: () => arvore.root.findAllByType(Text).map((t) => String(t.props.children)),
  };
}

describe('ComSeloAmbiente', () => {
  it('app de produção falando com a produção: sem faixa, recuo normal', () => {
    const t = carregar('https://api.horuspdv.com.br/api');
    t.act(() => t.ambiente.registrarAmbienteApi('producao'));

    expect(t.textos()).toEqual(['topo=47']);
  });

  it('Horus HML: faixa desde a abertura (pelo build, sem sinal) e a tela abaixo sem recuo dobrado', () => {
    const t = carregar('https://homolog-api.horuspdv.com.br/api');

    expect(t.textos()).toEqual(['HOMOLOGAÇÃO', 'topo=0']);
  });

  it('a API manda: X-Ambiente de homologação liga a faixa sem remontar a tela', () => {
    const t = carregar('http://192.168.0.10:8000/api');
    const telaAntes = t.tela();

    t.act(() => t.ambiente.registrarAmbienteApi('homologacao'));

    expect(t.textos()).toEqual(['HOMOLOGAÇÃO', 'topo=0']);
    expect(t.tela()).toBe(telaAntes);
  });
});
