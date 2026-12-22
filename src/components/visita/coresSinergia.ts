import type { SituacaoMix, TipoOportunidade } from '../../lib/sinergiaVisita';
import { cores } from '../../theme';

// Cores da legenda do protótipo V1 (Ruptura vermelho, Compra sempre índigo, Parou âmbar, Nunca
// comprou verde), sempre pelos tokens do tema.
export const COR_SITUACAO: Record<SituacaoMix, { texto: string; fundo: string }> = {
  RUPTURA: { texto: cores.erroTexto, fundo: cores.erroFundo },
  COMPRA_SEMPRE: { texto: cores.primariaTexto, fundo: cores.primariaClara },
  PAROU: { texto: cores.acentoTexto, fundo: cores.acentoClaro },
  NUNCA: { texto: cores.sucessoTexto, fundo: cores.sucessoFundo },
};

export const SELO_OPORTUNIDADE: Record<TipoOportunidade, { nome: string; texto: string; fundo: string }> = {
  RUPTURA: { nome: 'Ruptura', ...COR_SITUACAO.RUPTURA },
  PAROU: { nome: 'Parou de comprar', ...COR_SITUACAO.PAROU },
  PLANO: { nome: 'Plano de ação', texto: cores.primariaEscura, fundo: cores.primariaClara },
  REPOSICAO: { nome: 'Reposição', texto: cores.sucessoTexto, fundo: cores.sucessoFundo },
};
