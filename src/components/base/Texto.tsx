import { createContext, forwardRef, useContext, useMemo, type ReactNode } from 'react';
import {
  StyleSheet,
  Text as RNText,
  TextInput as RNTextInput,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
} from 'react-native';
import { familiaDoPeso, fonteDoCatalogoAtiva } from '../../theme/fonte';

/**
 * `Text` e `TextInput` do app: os mesmos do React Native, mais a fonte de theme/fonte.ts.
 * Todo o app importa daqui (não de 'react-native'). Com FONTE_TEXTO = 'sistema' (ou se os arquivos
 * não carregaram) passam tudo direto, sem mexer no estilo.
 *
 * Com a fonte do catálogo: lê fontWeight/fontStyle do estilo achatado, aplica a família do peso e
 * neutraliza fontWeight/fontStyle (no Android, fontWeight numa família carregada em runtime vira
 * negrito falso). fontFamily explícito (ex.: 'monospace' na TelaErro) é respeitado.
 *
 * Texto aninhado (<Text>a <Text style={{color}}>b</Text></Text>) herda a família do pai no RN; o
 * filho só troca de família se trouxer fontWeight/fontStyle próprios — e aí combina com o que o pai
 * tinha (peso de um, itálico do outro), via contexto.
 */

interface EstiloHerdado {
  peso: TextStyle['fontWeight'] | undefined;
  italico: boolean;
  /** O pai usa fontFamily explícito: o filho sem fontFamily próprio herda e não troca. */
  familiaExplicita: boolean;
}

const TextoPaiContext = createContext<EstiloHerdado | null>(null);

function resolverFonte(
  style: StyleProp<TextStyle>,
  pai: EstiloHerdado | null,
): { estilo: StyleProp<TextStyle>; herdado: EstiloHerdado } {
  const plano = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  const temPeso = plano.fontWeight !== undefined && plano.fontWeight !== null;
  const temEstilo = plano.fontStyle !== undefined;
  const peso = temPeso ? plano.fontWeight : pai?.peso;
  const italico = temEstilo ? plano.fontStyle === 'italic' : (pai?.italico ?? false);

  if (plano.fontFamily) {
    return { estilo: style, herdado: { peso, italico, familiaExplicita: true } };
  }
  const herdado: EstiloHerdado = { peso, italico, familiaExplicita: pai?.familiaExplicita ?? false };
  // Filho aninhado sem peso/estilo próprio, ou pai com família explícita: herda do pai como está.
  if (pai && (herdado.familiaExplicita || (!temPeso && !temEstilo))) {
    return { estilo: style, herdado };
  }
  const familia = familiaDoPeso(peso, italico);
  if (!familia) return { estilo: style, herdado };
  return { estilo: [style, { fontFamily: familia, fontWeight: 'normal', fontStyle: 'normal' }], herdado };
}

/** Só filhos que não são texto puro podem ter <Text> aninhado — evita provider à toa em listas. */
function podeTerTextoAninhado(children: ReactNode): boolean {
  return children !== null && children !== undefined && typeof children !== 'string' && typeof children !== 'number';
}

export const Text = forwardRef<RNText, TextProps>(function Text({ style, children, ...props }, ref) {
  const pai = useContext(TextoPaiContext);
  const ativa = fonteDoCatalogoAtiva();
  const { estilo, herdado } = useMemo(
    () => (ativa ? resolverFonte(style, pai) : { estilo: style, herdado: null }),
    [ativa, style, pai],
  );
  const herdadoMemo = useMemo(
    () => herdado,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [herdado?.peso, herdado?.italico, herdado?.familiaExplicita],
  );
  const conteudo =
    ativa && herdadoMemo && podeTerTextoAninhado(children) ? (
      <TextoPaiContext.Provider value={herdadoMemo}>{children}</TextoPaiContext.Provider>
    ) : (
      children
    );
  return (
    <RNText ref={ref} {...props} style={estilo}>
      {conteudo}
    </RNText>
  );
});
// Mesmo nome como tipo, para `useRef<Text>` continuar valendo.
export type Text = RNText;

export const TextInput = forwardRef<RNTextInput, TextInputProps>(function TextInput({ style, ...props }, ref) {
  const ativa = fonteDoCatalogoAtiva();
  const estilo = useMemo(() => (ativa ? resolverFonte(style, null).estilo : style), [ativa, style]);
  return <RNTextInput ref={ref} {...props} style={estilo} />;
});
export type TextInput = RNTextInput;
