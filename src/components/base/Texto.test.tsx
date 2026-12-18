// R9 (docs/182): Text/TextInput do app aplicam a família do peso da fonte de theme/fonte.ts e
// neutralizam fontWeight/fontStyle; antes de a fonte carregar (ou com 'sistema') passam direto.

/* eslint-disable @typescript-eslint/no-require-imports */
import { StyleSheet, Text as RNText, TextInput as RNTextInput } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { Text, TextInput } from './Texto';
import { marcarFontePronta, normalizarPeso } from '../../theme/fonte';

function estilos(arvore: ReactTestRenderer) {
  return arvore.root.findAllByType(RNText).map((t) => StyleSheet.flatten(t.props.style));
}

function montar(el: React.ReactElement) {
  let arvore!: ReactTestRenderer;
  act(() => {
    arvore = create(el);
  });
  return arvore;
}

describe('fonte do texto', () => {
  it('normaliza pesos', () => {
    expect(normalizarPeso(undefined)).toBe('400');
    expect(normalizarPeso('normal')).toBe('400');
    expect(normalizarPeso('bold')).toBe('700');
    expect(normalizarPeso('800')).toBe('800');
    expect(normalizarPeso(650 as never)).toBe('700');
  });

  it('antes de a fonte carregar, passa o estilo direto', () => {
    const arvore = montar(<Text style={{ fontWeight: '700', fontSize: 15 }}>a</Text>);
    expect(estilos(arvore)[0]).toEqual({ fontWeight: '700', fontSize: 15 });
  });

  describe('com a fonte carregada', () => {
    beforeAll(() => marcarFontePronta());

    it('troca o peso pela família e neutraliza o fontWeight', () => {
      const arvore = montar(<Text style={[{ fontSize: 15 }, { fontWeight: '800' }]}>a</Text>);
      expect(estilos(arvore)[0]).toEqual({ fontSize: 15, fontFamily: 'DMSans_800ExtraBold', fontWeight: 'normal', fontStyle: 'normal' });
    });

    it('sem fontWeight usa o regular; itálico usa a família itálica', () => {
      const arvore = montar(
        <>
          <Text>a</Text>
          <Text style={{ fontStyle: 'italic', fontWeight: '600' }}>b</Text>
        </>,
      );
      const [a, b] = estilos(arvore);
      expect(a.fontFamily).toBe('DMSans_400Regular');
      expect(b).toMatchObject({ fontFamily: 'DMSans_600SemiBold_Italic', fontWeight: 'normal', fontStyle: 'normal' });
    });

    it('respeita fontFamily explícito', () => {
      const arvore = montar(<Text style={{ fontFamily: 'monospace', fontWeight: '700' }}>a</Text>);
      expect(estilos(arvore)[0]).toEqual({ fontFamily: 'monospace', fontWeight: '700' });
    });

    it('aninhado: herda do pai sem peso próprio; com peso próprio combina com o itálico do pai', () => {
      const arvore = montar(
        <Text style={{ fontWeight: '700', fontStyle: 'italic' }}>
          a <Text style={{ color: 'red' }}>b</Text> <Text style={{ fontWeight: '400' }}>c</Text>
        </Text>,
      );
      const [pai, herda, troca] = estilos(arvore);
      expect(pai.fontFamily).toBe('DMSans_700Bold_Italic');
      expect(herda).toEqual({ color: 'red' });
      expect(troca.fontFamily).toBe('DMSans_400Regular_Italic');
    });

    it('TextInput também recebe a família e encaminha o ref', () => {
      const ref = { current: null as unknown };
      const arvore = montar(<TextInput ref={ref as never} style={{ fontWeight: '600' }} />);
      const estilo = StyleSheet.flatten(arvore.root.findByType(RNTextInput).props.style);
      expect(estilo).toMatchObject({ fontFamily: 'DMSans_600SemiBold', fontWeight: 'normal' });
      expect(ref.current).not.toBeNull();
    });
  });
});
