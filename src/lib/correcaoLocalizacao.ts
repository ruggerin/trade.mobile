import type { ParametroApi } from './api/parametros';
import type { CorrecaoLocalizacao, EstadoCorrecaoLoja, MotivoCorrecao } from './api/correcoesLocalizacao';
import type { CorrecaoLocal } from './db/filaCorrecoesLocalizacao';
import type { Coordenadas } from './location/useLocalizacaoAtual';

// Regras da tela "Corrigir localização" (docs/151, decisão 3 do protótipo V2): a posição nova é a
// leitura do GPS de quem está na porta, nunca um pino arrastado; precisa ser uma leitura nova (não a
// última posição conhecida) e com a precisão mínima da empresa. O servidor confere de novo.

export const CHAVE_CORRECAO = 'LOJA_CORRECAO_LOCALIZACAO';
export const CHAVE_PRECISAO = 'LOJA_CORRECAO_LOCALIZACAO_PRECISAO_METROS';
export const PRECISAO_PADRAO_METROS = 30;

const VERDADEIROS = ['1', 'true', 'sim', 'yes'];

/** Ausente, inativo ou false = desligado (o padrão: só o admin muda a localização). */
export function correcaoHabilitada(parametros: ParametroApi[]): boolean {
  const p = parametros.find((x) => x.chave === CHAVE_CORRECAO);
  return !!p && p.ativo && VERDADEIROS.includes(p.valor.trim().toLowerCase());
}

export function precisaoMaximaMetros(parametros: ParametroApi[]): number {
  const p = parametros.find((x) => x.chave === CHAVE_PRECISAO);
  const valor = p?.ativo ? Number.parseInt(p.valor, 10) : NaN;
  if (!Number.isFinite(valor)) return PRECISAO_PADRAO_METROS;
  return Math.max(5, Math.min(200, valor));
}

export const ROTULO_MOTIVO: Record<MotivoCorrecao, string> = {
  PINO_ERRADO: 'Pino no lugar errado',
  MUDOU_ENDERECO: 'Cliente mudou de endereço',
  ENTRADA_OUTRA_RUA: 'Entrada por outra rua',
  SEM_LOCALIZACAO: 'Cliente sem localização',
  OUTRO: 'Outro',
};

/** Chips de motivo: loja sem localização começa por "Cliente sem localização". */
export function motivosDaLoja(temCoordenada: boolean): MotivoCorrecao[] {
  return temCoordenada ? ['PINO_ERRADO', 'MUDOU_ENDERECO', 'ENTRADA_OUTRA_RUA', 'OUTRO'] : ['SEM_LOCALIZACAO', 'MUDOU_ENDERECO', 'OUTRO'];
}

export type AvaliacaoLeitura = { ok: true } | { ok: false; mensagem: string };

export function avaliarLeitura(coords: Coordenadas | null, limiteMetros: number): AvaliacaoLeitura {
  if (!coords) return { ok: false, mensagem: 'Ainda lendo o GPS…' };
  if (coords.aproximada) return { ok: false, mensagem: 'O GPS ainda não deu uma leitura nova. Espere uns segundos na porta da loja e leia de novo.' };
  if (coords.latitude === 0 && coords.longitude === 0) return { ok: false, mensagem: 'O GPS não deu uma posição válida. Leia de novo.' };
  if (coords.precisaoMetros == null) return { ok: false, mensagem: 'O celular não informou a precisão do GPS. Leia de novo.' };
  if (coords.precisaoMetros > limiteMetros) {
    return { ok: false, mensagem: `Precisão de ${Math.ceil(coords.precisaoMetros)} m: precisa ser de até ${limiteMetros} m. Fique na porta, a céu aberto, e leia de novo.` };
  }
  return { ok: true };
}

/** "380 m", "1,2 km". */
export function textoDistancia(metros: number): string {
  if (metros < 1000) return `${Math.round(metros)} m`;
  return `${(metros / 1000).toFixed(1).replace('.', ',')} km`;
}

export function textoCoordenada(lat: number, lng: number): string {
  return `${lat.toFixed(4).replace('.', ',')}, ${lng.toFixed(4).replace('.', ',')}`;
}

export type SituacaoLocalizacao =
  | { tipo: 'na_fila'; texto: string }
  | { tipo: 'erro_envio'; texto: string; localId: string }
  | { tipo: 'pendente'; texto: string; correcao: CorrecaoLocalizacao }
  | { tipo: 'recusada'; texto: string; correcao: CorrecaoLocalizacao }
  | { tipo: 'sem_localizacao'; texto: string }
  | { tipo: 'ok'; texto: string };

/**
 * O que a ficha do cliente mostra na linha "Localização": a correção no aparelho (sem rede ou
 * recusada no envio) vem antes da do servidor; a última recusa aparece até uma nova ser pedida.
 */
export function situacaoLocalizacao(temCoordenada: boolean, estado: EstadoCorrecaoLoja | null | undefined, locais: CorrecaoLocal[]): SituacaoLocalizacao {
  const erro = locais.find((l) => l.status === 'ERRO');
  if (erro) return { tipo: 'erro_envio', texto: `Correção não enviada: ${erro.erro ?? 'o servidor recusou'}`, localId: erro.id };
  if (locais.some((l) => l.status === 'PENDENTE')) return { tipo: 'na_fila', texto: 'Correção salva no celular: vai ao gestor quando a internet voltar' };
  if (estado?.pendente) return { tipo: 'pendente', texto: 'Correção aguardando o gestor. Até aprovar, vale o ponto antigo.', correcao: estado.pendente };
  const ultima = estado?.historico?.[0];
  if (ultima?.status === 'RECUSADA' && ultima.eu_pedi) {
    return { tipo: 'recusada', texto: `Correção recusada${ultima.motivo_recusa ? `: ${ultima.motivo_recusa}` : ''}`, correcao: ultima };
  }
  if (!temCoordenada) return { tipo: 'sem_localizacao', texto: 'Sem localização no cadastro' };
  return { tipo: 'ok', texto: 'No mapa' };
}

/** Pode pedir outra? Não com uma no aparelho esperando ou uma aguardando o gestor. */
export function podePedirCorrecao(s: SituacaoLocalizacao): boolean {
  return s.tipo !== 'na_fila' && s.tipo !== 'pendente';
}
