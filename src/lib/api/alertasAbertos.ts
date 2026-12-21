import { lerConsultaCache, salvarConsultaCache } from '../db/consultasCache';
import { redeComPrazo } from '../redeComPrazo';
import type { AlertaAberto, ModoCiente } from '../encerramentoVisita';
import { apiClient } from './client';

// Ocorrências abertas da loja (GET /pontos-venda/{uuid}/alertas-abertos, docs/154 §3) para a aba
// Trade da visita e do pedido e o ciente ao encerrar (docs/161). Offline-first: a lista fica no
// aparelho com a `versao`; na próxima o app manda `?versao=` e, sem mudança, o servidor responde
// `alterado: false` sem a lista (o app segue com a guardada).

export interface AlertasDaLoja {
  versao: string;
  gerado_em: string;
  janela_dias: number;
  ciente_obrigatorio: ModoCiente;
  /** PEDIDO_VENDA_ALERTAS_TRADE (docs/161). Ausente = servidor anterior: não mostra. */
  mostrar_ao_vendedor?: boolean;
  /** PENDENCIAS_NA_VISITA (docs/186): aba Pendências na visita do promotor. Ausente = desligado. */
  pendencias_na_visita?: boolean;
  total: number;
  alertas: AlertaAberto[];
}

type Resposta = Omit<AlertasDaLoja, 'alertas' | 'total'> & { alterado: boolean; total?: number; alertas?: AlertaAberto[] };

const chave = (pontoVendaUuid: string) => `alertas_abertos:${pontoVendaUuid}`;

/** Junta a resposta com o que já estava guardado (alterado: false = lista guardada, cabeçalho novo). */
export function juntarResposta(resposta: Resposta, guardada: AlertasDaLoja | null): AlertasDaLoja {
  const { alterado, alertas, total, ...cabecalho } = resposta;
  if (!alterado && guardada) return { ...guardada, ...cabecalho };
  const lista = alertas ?? [];
  return { ...cabecalho, total: total ?? lista.length, alertas: lista };
}

/** Resposta do promotor na aba Pendências (docs/186), como a fila manda. */
export interface ConferenciaEnvio {
  uuid: string;
  registro_id: string;
  visita_id: string;
  resposta: 'RESOLVIDO' | 'CONTINUA' | 'NAO_VIU';
  pedido?: string | null;
  respondido_em: string;
}

export interface ConferenciaResultado {
  uuid: string | null;
  registro_id: string | null;
  situacao: 'REGISTRADO' | 'JA_REGISTRADO' | 'IGNORADO';
  motivo?: string;
}

export async function enviarConferencias(conferencias: ConferenciaEnvio[]): Promise<ConferenciaResultado[]> {
  const { data } = await apiClient.post<{ conferencias: ConferenciaResultado[] }>('/alertas/conferencias', { conferencias });
  return data.conferencias;
}

export function buscarAlertasAbertos(pontoVendaUuid: string): Promise<AlertasDaLoja> {
  return redeComPrazo({
    rede: async () => {
      const guardada = await lerConsultaCache<AlertasDaLoja>(chave(pontoVendaUuid)).catch(() => null);
      const { data } = await apiClient.get<Resposta>(`/pontos-venda/${pontoVendaUuid}/alertas-abertos`, {
        params: guardada?.versao ? { versao: guardada.versao } : undefined,
        timeout: 15000,
      });
      return juntarResposta(data, guardada);
    },
    salvar: (dados) => salvarConsultaCache(chave(pontoVendaUuid), dados),
    lerCache: () => lerConsultaCache<AlertasDaLoja>(chave(pontoVendaUuid)),
  });
}
