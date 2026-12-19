/**
 * Paleta única do app — roxo da marca como cor primária (ações, links, seleção), âmbar como cor
 * de destaque/acento (pendências, chaves, indicadores que precisam chamar atenção sem ser erro).
 * Escala D3 do docs/182: a mesma tabela no admin e no mobile, com o 600 = primária do admin
 * (#6d28d9, 7,10:1 com branco). O 950 é o roxo profundo da marca (#1e0e47).
 * Texto sobre âmbar é sempre roxo profundo (primaria[950]), nunca branco.
 */
export const primaria = {
  50: '#f5f3ff',
  100: '#ede9fe',
  200: '#ddd6fe',
  300: '#c4b5fd',
  400: '#a78bfa',
  500: '#8b5cf6',
  600: '#6d28d9',
  700: '#5b21b6',
  800: '#4c1d95',
  900: '#2e1065',
  950: '#1e0e47',
} as const;

/** @deprecated Nome antigo da escala primária (antes da marca nova). Use `primaria`. */
export const indigo = primaria;

export const amber = {
  50: '#fffbeb',
  100: '#fef3c7',
  200: '#fde68a',
  300: '#fcd34d',
  400: '#fbbf24',
  500: '#f5a524',
  600: '#d97706',
  700: '#b45309',
  800: '#92400e',
  900: '#78350f',
} as const;

export const neutro = {
  0: '#ffffff',
  50: '#f9fafb',
  100: '#f3f4f6',
  200: '#e5e7eb',
  300: '#d1d5db',
  400: '#9ca3af',
  500: '#6b7280',
  600: '#4b5563',
  700: '#374151',
  800: '#1f2937',
  900: '#111827',
} as const;

export const vermelho = {
  50: '#fef2f2',
  100: '#fee2e2',
  200: '#fecaca',
  600: '#dc2626',
  700: '#b91c1c',
  800: '#991b1b',
} as const;

export const verde = {
  50: '#f0fdf4',
  600: '#16a34a',
  700: '#15803d',
} as const;

/** Tokens semânticos — o que cada tela deveria importar, em vez da escala numérica direto. */
export const cores = {
  primaria: primaria[600],
  primariaEscura: primaria[700],
  primariaClara: primaria[50],
  primariaMedia: primaria[100],
  primariaBorda: primaria[300],
  onPrimaria: neutro[0],
  /** Roxo profundo da marca: superfícies de marca e texto sobre âmbar. */
  marca: primaria[950],

  acento: amber[500],
  acentoEscuro: amber[700],
  acentoTexto: amber[800],
  acentoClaro: amber[50],
  acentoMedio: amber[100],
  acentoBorda: amber[200],
  onAcento: primaria[950],

  texto: neutro[900],
  textoSecundario: neutro[500],
  textoTerciario: neutro[400],

  fundo: neutro[50],
  fundoCard: neutro[0],
  divisor: neutro[100],
  borda: neutro[200],
  bordaForte: neutro[300],

  sucesso: verde[700],
  sucessoTexto: verde[700],
  sucessoFundo: verde[50],

  erro: vermelho[700],
  erroTexto: vermelho[700],
  erroFundo: vermelho[50],
  erroBorda: vermelho[200],
  erroForte: vermelho[800],

  branco: neutro[0],
  preto: '#000000',

  // Topo do pedido de venda (docs/121): cartão roxo escuro com o total e a linha âmbar do mínimo.
  ticket: primaria[900],
  ticketTexto: neutro[0],
  ticketTextoSecundario: primaria[200],
  ticketChip: 'rgba(255,255,255,0.12)',
  ticketChipBorda: 'rgba(255,255,255,0.24)',
  ticketChipMarcado: amber[300],
  ticketMeta: amber[400],
  ticketMetaTrilho: 'rgba(255,255,255,0.16)',

  // Botão sobre a foto (remover a folha do pedido por foto, docs/134): neutro 900 translúcido.
  sobreFoto: 'rgba(17,24,39,0.7)',

  // Carteira e ficha do cliente do vendedor (docs/138): chips de situação e véu da folha rápida.
  primariaTexto: primaria[800],
  erroMedio: vermelho[100],
  veu: 'rgba(17,24,39,0.45)',
} as const;
