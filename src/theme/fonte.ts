import { StyleSheet, type StyleProp, type TextStyle } from 'react-native';

/**
 * Fonte do texto do app — o ÚNICO lugar que decide a fonte (R9 do rebranding, docs/182).
 * Mesmo princípio do catálogo do admin (src/fontes.ts): o catálogo guarda as opções e
 * `FONTE_TEXTO` escolhe a ativa. Voltar para a fonte do sistema = trocar 'dmSans' por 'sistema'
 * na linha abaixo (e publicar um OTA). Nada aqui é nativo: os TTF vão no bundle do update.
 *
 * Por que um mapa peso → família: com fonte carregada em runtime (expo-font), o `fontWeight` não
 * escolhe o arquivo do peso no Android — cada peso é uma família própria (DMSans_700Bold...).
 * Os componentes `Text`/`TextInput` de components/base/Texto.tsx leem o fontWeight do estilo,
 * aplicam a família do peso e neutralizam o fontWeight (senão o Android desenha negrito falso).
 */

export type PesoFonte = '100' | '200' | '300' | '400' | '500' | '600' | '700' | '800' | '900';

interface FonteDoCatalogo {
  /** Nome legível (só documentação). */
  nome: string;
  /** Família por peso, normal e itálico. `null` = fonte do sistema (comportamento antigo). */
  familias: { normal: Record<PesoFonte, string>; italico: Record<PesoFonte, string> } | null;
  /** Arquivos a carregar com expo-font: família → require do TTF. */
  arquivos: Record<string, number>;
}

/* eslint-disable @typescript-eslint/no-require-imports */
const DM_SANS_ARQUIVOS: Record<string, number> = {
  DMSans_100Thin: require('@expo-google-fonts/dm-sans/100Thin/DMSans_100Thin.ttf'),
  DMSans_200ExtraLight: require('@expo-google-fonts/dm-sans/200ExtraLight/DMSans_200ExtraLight.ttf'),
  DMSans_300Light: require('@expo-google-fonts/dm-sans/300Light/DMSans_300Light.ttf'),
  DMSans_400Regular: require('@expo-google-fonts/dm-sans/400Regular/DMSans_400Regular.ttf'),
  DMSans_500Medium: require('@expo-google-fonts/dm-sans/500Medium/DMSans_500Medium.ttf'),
  DMSans_600SemiBold: require('@expo-google-fonts/dm-sans/600SemiBold/DMSans_600SemiBold.ttf'),
  DMSans_700Bold: require('@expo-google-fonts/dm-sans/700Bold/DMSans_700Bold.ttf'),
  DMSans_800ExtraBold: require('@expo-google-fonts/dm-sans/800ExtraBold/DMSans_800ExtraBold.ttf'),
  DMSans_900Black: require('@expo-google-fonts/dm-sans/900Black/DMSans_900Black.ttf'),
  DMSans_100Thin_Italic: require('@expo-google-fonts/dm-sans/100Thin_Italic/DMSans_100Thin_Italic.ttf'),
  DMSans_200ExtraLight_Italic: require('@expo-google-fonts/dm-sans/200ExtraLight_Italic/DMSans_200ExtraLight_Italic.ttf'),
  DMSans_300Light_Italic: require('@expo-google-fonts/dm-sans/300Light_Italic/DMSans_300Light_Italic.ttf'),
  DMSans_400Regular_Italic: require('@expo-google-fonts/dm-sans/400Regular_Italic/DMSans_400Regular_Italic.ttf'),
  DMSans_500Medium_Italic: require('@expo-google-fonts/dm-sans/500Medium_Italic/DMSans_500Medium_Italic.ttf'),
  DMSans_600SemiBold_Italic: require('@expo-google-fonts/dm-sans/600SemiBold_Italic/DMSans_600SemiBold_Italic.ttf'),
  DMSans_700Bold_Italic: require('@expo-google-fonts/dm-sans/700Bold_Italic/DMSans_700Bold_Italic.ttf'),
  DMSans_800ExtraBold_Italic: require('@expo-google-fonts/dm-sans/800ExtraBold_Italic/DMSans_800ExtraBold_Italic.ttf'),
  DMSans_900Black_Italic: require('@expo-google-fonts/dm-sans/900Black_Italic/DMSans_900Black_Italic.ttf'),
};
/* eslint-enable @typescript-eslint/no-require-imports */

export const CATALOGO_FONTES = {
  /** DM Sans (Google Fonts, OFL-1.1), pacote @expo-google-fonts/dm-sans. */
  dmSans: {
    nome: 'DM Sans',
    familias: {
      normal: {
        '100': 'DMSans_100Thin',
        '200': 'DMSans_200ExtraLight',
        '300': 'DMSans_300Light',
        '400': 'DMSans_400Regular',
        '500': 'DMSans_500Medium',
        '600': 'DMSans_600SemiBold',
        '700': 'DMSans_700Bold',
        '800': 'DMSans_800ExtraBold',
        '900': 'DMSans_900Black',
      },
      italico: {
        '100': 'DMSans_100Thin_Italic',
        '200': 'DMSans_200ExtraLight_Italic',
        '300': 'DMSans_300Light_Italic',
        '400': 'DMSans_400Regular_Italic',
        '500': 'DMSans_500Medium_Italic',
        '600': 'DMSans_600SemiBold_Italic',
        '700': 'DMSans_700Bold_Italic',
        '800': 'DMSans_800ExtraBold_Italic',
        '900': 'DMSans_900Black_Italic',
      },
    },
    arquivos: DM_SANS_ARQUIVOS,
  },
  /** Fonte do sistema (Roboto no Android, San Francisco no iOS) — como o app era antes da R9. */
  sistema: {
    nome: 'Sistema',
    familias: null,
    arquivos: {},
  },
} satisfies Record<string, FonteDoCatalogo>;

export type NomeFonte = keyof typeof CATALOGO_FONTES;

/** A fonte ativa. Trocar de volta: 'sistema'. */
export const FONTE_TEXTO: NomeFonte = 'dmSans';

const fonteAtiva: FonteDoCatalogo = CATALOGO_FONTES[FONTE_TEXTO];

/** Arquivos a carregar na abertura do app (vazio com a fonte do sistema). */
export const arquivosDaFonte = fonteAtiva.arquivos;

// Só vira true depois que TODOS os arquivos carregaram (App.tsx). Antes disso, se a carga falhar
// ou passar do tempo, tudo segue na fonte do sistema — nunca uma família que o aparelho não tem.
let fontePronta = false;
export function marcarFontePronta(): void {
  fontePronta = true;
}
/** true quando o texto deve usar a fonte do catálogo (fonte ativa ≠ sistema e arquivos carregados). */
export function fonteDoCatalogoAtiva(): boolean {
  return fontePronta && fonteAtiva.familias !== null;
}

const PESO_POR_NOME: Record<string, PesoFonte> = { normal: '400', bold: '700' };

/** Converte qualquer fontWeight do RN para um peso do catálogo (número, 'bold', 'normal'...). */
export function normalizarPeso(peso: TextStyle['fontWeight'] | undefined): PesoFonte {
  if (peso === undefined || peso === null) return '400';
  const texto = String(peso);
  if (PESO_POR_NOME[texto]) return PESO_POR_NOME[texto];
  const n = Math.round(Number(texto) / 100) * 100;
  if (!Number.isFinite(n)) return '400';
  return String(Math.min(900, Math.max(100, n))) as PesoFonte;
}

/** Família do catálogo para o peso/itálico; `null` quando a fonte do catálogo não está ativa. */
export function familiaDoPeso(peso: TextStyle['fontWeight'] | undefined, italico = false): string | null {
  if (!fonteDoCatalogoAtiva() || !fonteAtiva.familias) return null;
  const tabela = italico ? fonteAtiva.familias.italico : fonteAtiva.familias.normal;
  return tabela[normalizarPeso(peso)];
}

/**
 * Estilo achatado com a família do peso aplicada e o fontWeight/fontStyle neutralizados — para os
 * textos que não passam pelo nosso `Text` (cabeçalho e abas do react-navigation). Respeita um
 * fontFamily explícito. Com a fonte do sistema devolve o estilo como veio (achatado).
 */
export function estiloDaFonte(estilo: StyleProp<TextStyle>): TextStyle {
  const plano = (StyleSheet.flatten(estilo) ?? {}) as TextStyle;
  if (plano.fontFamily) return plano;
  const familia = familiaDoPeso(plano.fontWeight, plano.fontStyle === 'italic');
  if (!familia) return plano;
  return { ...plano, fontFamily: familia, fontWeight: 'normal', fontStyle: 'normal' };
}

/**
 * fontFamily + fontWeight para textos de biblioteca que só aceitam esses campos (headerTitleStyle
 * do native-stack, tema do react-navigation). Com a fonte do sistema devolve só o fontWeight.
 */
export function fonteDoPeso(peso: PesoFonte): { fontFamily?: string; fontWeight: PesoFonte | 'normal' } {
  const familia = familiaDoPeso(peso);
  return familia ? { fontFamily: familia, fontWeight: 'normal' } : { fontWeight: peso };
}
