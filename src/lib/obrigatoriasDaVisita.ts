import type { PontoVenda, SortimentoPontoVenda, TipoRegistro } from '../types/api';
import { entraNasAcoes, juntarUltimosRegistros, obrigatoriasQueTravam, obrigatorioParaMim } from './acaoObrigatoria';
import { buscarProdutosDisponiveis } from './api/campanhas';
import { buscarSortimento } from './api/sortimentoPontoVenda';
import { listarTiposRegistro } from './api/tiposRegistro';
import { listarRegistrosLocais } from './db/filaRegistros';
import { lerVisitaLocal } from './db/filaVisitas';
import { lerUltimosRegistrosCache, lerUltimosRegistrosNaFila } from './db/ultimosRegistrosCache';

// "Obrigatório para" (chamado #91, docs/180) fora da tela da visita. A tela da visita calcula a
// trava com os dados que já tem na mão (VisitaAndamentoScreen → FinalizarVisitaModal); quem finaliza
// por outro caminho (o atalho do check-in em outra loja, docs/92) não tinha nada disso, e a visita
// fechava sem o formulário. Aqui o mesmo cálculo, lendo o que a tela da visita leria: catálogo de
// formulários, registros da visita, campanhas, Mix e últimos registros — tudo com cache, funciona
// sem sinal. Fonte que falhar (sem cache e sem rede) não trava: mesmo comportamento de antes.

export interface ContextoObrigatorias {
  tipos: TipoRegistro[];
  pontoVenda: PontoVenda | null | undefined;
  campanhasDaVisita: Set<string>;
  registros: { tipoRegistroUuid: string; produtoAuditoriaUuid: string | null; status: string }[];
  sortimento?: SortimentoPontoVenda[];
  ultimosRegistros?: Record<string, string>;
  inicioVisita?: string;
}

/** Mesmo recorte da tela da visita: tipos ativos que entram nas Ações e ainda travam o fim. */
export function obrigatoriasQueTravamNaVisita(ctx: ContextoObrigatorias): TipoRegistro[] {
  const acoes = ctx.tipos.filter(
    (t) =>
      t.ativo &&
      (!!t.icone || obrigatorioParaMim(t)) &&
      entraNasAcoes(t, ctx.pontoVenda, ctx.campanhasDaVisita, ctx.sortimento, {
        ultimosRegistros: ctx.ultimosRegistros,
        inicioVisita: ctx.inicioVisita,
      }),
  );
  const porTipo = new Map<string, { produtoAuditoriaUuid: string | null }[]>();
  for (const r of ctx.registros) {
    if (r.status === 'DESCARTADO') continue;
    const lista = porTipo.get(r.tipoRegistroUuid) ?? [];
    lista.push(r);
    porTipo.set(r.tipoRegistroUuid, lista);
  }
  return obrigatoriasQueTravam(acoes, porTipo, ctx.sortimento);
}

/** Formulários "obrigatório para" a pessoa que ainda faltam na visita local `visitaLocalId`. */
export async function obrigatoriasPendentesDaVisita(visitaLocalId: string): Promise<TipoRegistro[]> {
  const tipos = (await listarTiposRegistro().catch(() => [] as TipoRegistro[])).filter((t) => t.ativo && obrigatorioParaMim(t));
  // Empresa sem formulário "obrigatório para" (o padrão): nada a ler, nada a travar.
  if (tipos.length === 0) return [];
  const visita = await lerVisitaLocal(visitaLocalId);
  if (!visita) return [];
  const pontoVendaUuid = visita.pontoVenda.id;
  const [registros, produtos, sortimento, ultimosCache, ultimosFila] = await Promise.all([
    listarRegistrosLocais(visitaLocalId),
    buscarProdutosDisponiveis(pontoVendaUuid).catch(() => []),
    buscarSortimento(pontoVendaUuid).catch(() => undefined),
    lerUltimosRegistrosCache(pontoVendaUuid).catch(() => undefined),
    lerUltimosRegistrosNaFila(pontoVendaUuid, visitaLocalId).catch(() => undefined),
  ]);
  return obrigatoriasQueTravamNaVisita({
    tipos,
    pontoVenda: visita.pontoVenda,
    campanhasDaVisita: new Set(produtos.map((p) => p.campanha_uuid)),
    registros,
    sortimento,
    ultimosRegistros: juntarUltimosRegistros(ultimosCache, ultimosFila),
    inicioVisita: visita.inicioEm,
  });
}
