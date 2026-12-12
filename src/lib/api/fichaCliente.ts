import { DIAS_SEM_COMPRA_PADRAO } from '../carteiraVendedor';
import { consultaComCache, lerConsultaCache, salvarConsultaCache } from '../db/consultasCache';
import { redeComPrazo } from '../redeComPrazo';
import { apiClient } from './client';
import { buscarParametros } from './parametros';

// Carteira e ficha do cliente do vendedor (docs/138). Mix e Trade são consultas do servidor com a
// última resposta guardada no aparelho (docs/122 §2.3): sem internet, a aba mostra o que veio da
// última vez; sem nada guardado, a tela avisa que precisa de conexão.

/** Produto no formato do "Repetir a última compra" — abre o pedido com ele. */
export interface ProdutoFicha {
  id: string;
  descricao: string;
  codigo_barras: string | null;
  codigo_externo: string | null;
  preco_tabela: number | null;
  desconto_maximo_pct: number | null;
  ativo: boolean;
}

export interface LinhaMixComprado {
  produto: ProdutoFicha;
  ultima_compra: string;
  dias_desde_ultima: number;
  compras: number;
  frequencia_dias: number | null;
}

export interface MixCliente {
  sortimento_total: number;
  comprando: number;
  percentual: number;
  dias_parou: number;
  janela_dias: number;
  /** Cada lista vem cortada em `limite_lista` itens; os totais vêm à parte (`comprando` é o de compra_sempre). */
  compra_sempre: LinhaMixComprado[];
  parou_de_comprar: LinhaMixComprado[];
  nunca_comprou: { produto: ProdutoFicha }[];
  // Opcionais: resposta antiga guardada no cache do aparelho não tem.
  parou_total?: number;
  nunca_comprou_total?: number;
  limite_lista?: number;
}

/** Por que a aba (Mix, Trade) não carregou: 'rede' = sem resposta do servidor; 'servidor' = respondeu com erro. */
export type ErroDaAba = 'rede' | 'servidor' | null;

export async function buscarMixCliente(pontoVendaUuid: string): Promise<MixCliente> {
  return consultaComCache(`mix-compras:${pontoVendaUuid}`, async () =>
    (await apiClient.get<{ mix: MixCliente }>(`/pontos-venda/${pontoVendaUuid}/mix-compras`)).data.mix,
  );
}

export interface OcorrenciaTrade {
  id: string;
  tipo: 'RUPTURA' | 'ALERTA';
  tipo_registro: string | null;
  icone: string | null;
  produto: ProdutoFicha | null;
  observacao: string | null;
  promotor: string | null;
  visita_em: string | null;
  ocorrido_em: string | null;
}

export interface OcorrenciasTrade {
  ocorrencias: OcorrenciaTrade[];
  dias: number;
  ciente_disponivel: boolean;
  /** Só no app: a resposta veio do aparelho (sem rede ou rede lenta), não do servidor agora. */
  doCache?: boolean;
}

export async function buscarOcorrenciasTrade(pontoVendaUuid: string): Promise<OcorrenciasTrade> {
  // Mesmo cache das outras abas, marcando quando a resposta é a guardada: o aviso do push (docs/168
  // §5) só diz que a ruptura "não está mais aberta" com a lista que acabou de vir do servidor.
  const chave = `ocorrencias-trade:${pontoVendaUuid}`;
  return redeComPrazo<OcorrenciasTrade>({
    rede: async () => (await apiClient.get<OcorrenciasTrade>(`/pontos-venda/${pontoVendaUuid}/ocorrencias-trade`)).data,
    salvar: (dados) => salvarConsultaCache(chave, dados),
    lerCache: async () => {
      const cache = await lerConsultaCache<OcorrenciasTrade>(chave);
      return cache && { ...cache, doCache: true };
    },
  });
}

// CARTEIRA_DIAS_SEM_COMPRA (App\Support\CarteiraVendedor): chip e filtro "Sem compra +N dias".
// Ausente, inativo ou inválido = 30. Vem do cache de parâmetros sem internet.
export async function buscarCarteiraDiasSemCompra(): Promise<number> {
  const parametro = (await buscarParametros()).find((p) => p.chave === 'CARTEIRA_DIAS_SEM_COMPRA');
  const valor = parametro?.ativo ? Number.parseInt(parametro.valor, 10) : NaN;
  if (!Number.isFinite(valor)) return DIAS_SEM_COMPRA_PADRAO;
  return Math.max(1, Math.min(365, valor));
}
