// docs/128 — visita recusada de outro dia abria no lugar da visita do dia (mesma loja) e o promotor
// não conseguia finalizar a do dia. Testa o caminho real: fila local → useSelosEnvio (hook, com o selo
// real de cada visita) → decisão de qual visita o toque no card abre (Agenda e aba Lojas).

jest.mock('./db/filaRegistros', () => ({ listarRegistrosLocais: jest.fn(async () => []) }));
jest.mock('./db/filaVisitas', () => ({ listarVisitasLocaisPendentesOuRejeitadas: jest.fn(), visitasConfirmadasNestaSessao: () => [] }));
jest.mock('./db/osConcluidasLocal', () => ({ listarOsConcluidasLocal: jest.fn(async () => []) }));
jest.mock('./filaEnvio', () => ({ filaEnviandoAgora: () => false, filaEnvioEvents: new EventTarget(), FILA_ENVIO_INICIOU_EVENT: 'x' }));
jest.mock('./network', () => ({ useEstaOnline: () => true }));
jest.mock('./useFilaEnvioAtualizada', () => ({ useAoAtualizarFilaEnvio: () => {} }));

import { act, create } from 'react-test-renderer';
import { listarVisitasLocaisPendentesOuRejeitadas, type VisitaLocal } from './db/filaVisitas';
import { useSelosEnvio, visitaParaAbrirDaLoja, visitaParaAbrirDoCompromisso, type MapaSelos } from './statusEnvioVisita';

const listar = listarVisitasLocaisPendentesOuRejeitadas as jest.Mock;
const COROADO = { id: 'pdv-327147', fantasia: 'SUPERATACADO COROADO' } as VisitaLocal['pontoVenda'];

function visita(id: string, status: VisitaLocal['status'], ordemServicoId: string | null, criadoEm: string, erro: string | null = null): VisitaLocal {
  return { id, status, ordemServicoId, pontoVenda: COROADO, criadoEm, inicioEm: criadoEm, servidorId: status === 'REJEITADA' ? null : 'srv', erro } as VisitaLocal;
}

// Recusada em 25/11 (OS 6580 já concluída) e a visita válida do dia 02/12 (OS 7352), mesma loja.
const RECUSADA_2511 = visita('local-2511', 'REJEITADA', 'os-6580', '2026-11-25T19:24:00.000Z', 'Esta ordem de serviço não está mais pendente.');
const DO_DIA_0212 = visita('local-0212', 'CHECKIN_ENVIADO', 'os-7352', '2026-12-02T12:25:00.000Z');

async function selosDaFila(fila: VisitaLocal[]): Promise<MapaSelos> {
  listar.mockResolvedValue(fila);
  let mapa!: MapaSelos;
  function Sonda() {
    mapa = useSelosEnvio('mikaely');
    return null;
  }
  await act(async () => {
    create(<Sonda />);
  });
  await act(async () => {}); // a leitura da fila é assíncrona
  return mapa;
}

describe.each([
  ['fila na ordem do SQL (mais nova primeiro)', [DO_DIA_0212, RECUSADA_2511]],
  ['fila em ordem invertida', [RECUSADA_2511, DO_DIA_0212]],
])('caso Mikaely — %s', (_rotulo, fila) => {
  it('card da OS do dia abre a visita do dia, não a recusada', async () => {
    const selos = await selosDaFila(fila);
    expect(visitaParaAbrirDoCompromisso(selos, 'os-7352')).toBe('local-0212');
  });

  it('card da OS antiga abre a recusada (pra reenviar ou descartar)', async () => {
    const selos = await selosDaFila(fila);
    expect(visitaParaAbrirDoCompromisso(selos, 'os-6580')).toBe('local-2511');
  });

  it('card da loja mostra a visita do dia em andamento e não desvia pra recusada', async () => {
    const selos = await selosDaFila(fila);
    expect(selos.porPontoVenda.get(COROADO.id)?.tipo).toBe('EM_ANDAMENTO');
    expect(visitaParaAbrirDaLoja(selos, COROADO.id)).toBeUndefined(); // segue pro check-in, que retoma a do dia
  });
});

it('visita do dia já finalizada aguardando envio: card da loja abre ela, não a recusada antiga', async () => {
  const finalizada = visita('local-0212', 'FINALIZADA_LOCAL', 'os-7352', '2026-12-02T12:25:00.000Z');
  const selos = await selosDaFila([RECUSADA_2511, finalizada]);
  expect(visitaParaAbrirDaLoja(selos, COROADO.id)).toBe('local-0212');
  expect(visitaParaAbrirDoCompromisso(selos, 'os-7352')).toBe('local-0212');
});

it('recusada MAIS NOVA não toma o lugar de uma visita válida da mesma loja', async () => {
  const valida = visita('local-valida', 'FINALIZADA_LOCAL', null, '2026-12-01T12:00:00.000Z');
  const recusadaNova = visita('local-recusada', 'REJEITADA', null, '2026-12-02T12:00:00.000Z', 'Fora do raio.');
  const selos = await selosDaFila([recusadaNova, valida]);
  expect(visitaParaAbrirDaLoja(selos, COROADO.id)).toBe('local-valida');
});

it('só a recusada na loja: o card da loja abre ela (o promotor consegue descartar)', async () => {
  const selos = await selosDaFila([RECUSADA_2511]);
  expect(selos.porPontoVenda.get(COROADO.id)?.tipo).toBe('NAO_ENVIADA');
  expect(visitaParaAbrirDaLoja(selos, COROADO.id)).toBe('local-2511');
});

it('OS sem visita na fila: o card segue o fluxo normal (check-in)', async () => {
  const selos = await selosDaFila([RECUSADA_2511]);
  expect(visitaParaAbrirDoCompromisso(selos, 'os-nova')).toBeUndefined();
});

// docs/128 P1: o "✓ Enviada" da sessão sumia ao reiniciar o app e o card voltava a parecer pendente.
it('OS com checkout guardado no aparelho mantém o selo "Enviada" depois de reiniciar o app', async () => {
  const { listarOsConcluidasLocal } = jest.requireMock('./db/osConcluidasLocal') as { listarOsConcluidasLocal: jest.Mock };
  listarOsConcluidasLocal.mockResolvedValueOnce([{ ordemServicoId: 'os-6580', pontoVendaId: COROADO.id, concluidaEm: '2026-11-25T15:04:00.000Z' }]);
  const selos = await selosDaFila([]);
  expect(selos.porOrdemServico.get('os-6580')?.tipo).toBe('ENVIADA');
  // Selo só, sem visita pra abrir: o toque segue pro check-in, que confere a OS antes de iniciar.
  expect(visitaParaAbrirDoCompromisso(selos, 'os-6580')).toBeUndefined();
});
