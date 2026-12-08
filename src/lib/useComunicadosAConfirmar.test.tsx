// docs/159 (revisão) — o comunicado que exige confirmação é conferido UMA vez por entrada: ligar
// COMUNICADOS no meio da sessão (revalidação do usuário) não troca o Main pela tela do comunicado.

import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import type { Comunicado } from './comunicados';

let mockUsuario: { id: string; empresa: { comunicados_habilitado: boolean } } = { id: 'u1', empresa: { comunicados_habilitado: false } };
jest.mock('./auth/AuthContext', () => ({ useAuth: () => ({ usuario: mockUsuario }) }));
const mockCaixa = jest.fn();
jest.mock('./filaComunicados', () => ({
  caixaComAcoesLocais: (...a: unknown[]) => mockCaixa(...a),
  caixaGuardada: jest.fn(async () => null),
}));
jest.mock('./useComunicados', () => ({
  comunicadosLigados: (u: { empresa?: { comunicados_habilitado?: boolean } } | null) => u?.empresa?.comunicados_habilitado === true,
}));

import { useComunicadosAConfirmar } from './useComunicadosAConfirmar';

const exige: Comunicado = {
  id: 'c1', titulo: 'Tabela nova', texto: 'Texto', prioridade: 'IMPORTANTE', exige_confirmacao: true, vigente: true,
  vigencia_inicio: null, vigencia_fim: null, publicado_em: '2026-12-07T10:00:00Z', autor: null, anexo: null,
  lido_em: null, confirmado_em: null, pendente: true,
};

let ultimo: Comunicado[] | null | undefined;
function Sonda({ ativo }: { ativo: boolean }) {
  ultimo = useComunicadosAConfirmar(ativo).lista;
  return null;
}

async function montar(ativo: boolean): Promise<ReactTestRenderer> {
  let r!: ReactTestRenderer;
  await act(async () => {
    r = create(<Sonda ativo={ativo} />);
  });
  return r;
}

beforeEach(() => {
  mockCaixa.mockReset();
  mockCaixa.mockResolvedValue({ habilitado: true, comunicados: [exige] });
  ultimo = undefined;
});

describe('useComunicadosAConfirmar', () => {
  it('ligado na entrada: traz o que falta confirmar', async () => {
    mockUsuario = { id: 'u1', empresa: { comunicados_habilitado: true } };
    await montar(true);
    expect(ultimo?.map((c) => c.id)).toEqual(['c1']);
  });

  it('a empresa liga COMUNICADOS no meio da sessão: não confere de novo (não derruba a visita aberta)', async () => {
    mockUsuario = { id: 'u1', empresa: { comunicados_habilitado: false } };
    const r = await montar(true);
    expect(ultimo).toEqual([]);

    mockUsuario = { id: 'u1', empresa: { comunicados_habilitado: true } };
    await act(async () => {
      r.update(<Sonda ativo />);
    });
    expect(mockCaixa).not.toHaveBeenCalled();
    expect(ultimo).toEqual([]);
  });

  it('nova entrada (ativo volta a true): confere de novo, já com o parâmetro novo', async () => {
    mockUsuario = { id: 'u1', empresa: { comunicados_habilitado: false } };
    const r = await montar(true);
    mockUsuario = { id: 'u1', empresa: { comunicados_habilitado: true } };
    await act(async () => {
      r.update(<Sonda ativo={false} />);
    });
    expect(ultimo).toBeNull();
    await act(async () => {
      r.update(<Sonda ativo />);
    });
    expect(mockCaixa).toHaveBeenCalledTimes(1);
    expect(ultimo?.map((c) => c.id)).toEqual(['c1']);
  });
});
