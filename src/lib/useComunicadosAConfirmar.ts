import { useEffect, useRef, useState } from 'react';
import { useAuth } from './auth/AuthContext';
import { aConfirmarAoAbrir, type Comunicado } from './comunicados';
import { caixaComAcoesLocais, caixaGuardada } from './filaComunicados';
import { comunicadosLigados } from './useComunicados';

/** Quanto a entrada espera a caixa de comunicados antes de seguir com a guardada (ou sem nada). */
export const PRAZO_COMUNICADOS_MS = 3000;

/**
 * Comunicados que exigem confirmação e ainda não foram confirmados (docs/159), conferidos UMA vez por
 * entrada, como o preparo. Só com COMUNICADOS ligado. Rede lenta ou erro nunca trancam o app: segue
 * com a caixa guardada no aparelho, ou direto para o Início.
 *
 * "Uma vez por entrada": depois de resolvida, a conferência não roda de novo enquanto `ativo` seguir
 * true para o mesmo usuário, mesmo que o usuário seja revalidado no meio da sessão e
 * `comunicados_habilitado` mude (AuthContext.revalidar ao reconectar). Trocar o Main pela tela do
 * comunicado nessa hora desmontaria a visita ou o pedido abertos (revisão docs/159). Volta a conferir
 * só quando `ativo` passa de false para true (nova entrada, desbloqueio) ou o usuário muda.
 */
export function useComunicadosAConfirmar(ativo: boolean): { lista: Comunicado[] | null; concluir: () => void } {
  const { usuario } = useAuth();
  const [lista, setLista] = useState<Comunicado[] | null>(null);
  const usuarioId = usuario?.id;
  const ligado = comunicadosLigados(usuario);
  // Usuário cuja conferência desta entrada já terminou (null = ainda não conferiu).
  const conferidoPara = useRef<string | null>(null);

  useEffect(() => {
    if (!ativo || !usuarioId) {
      conferidoPara.current = null;
      setLista(null);
      return;
    }
    if (conferidoPara.current === usuarioId) return;
    if (!ligado) {
      conferidoPara.current = usuarioId;
      setLista([]);
      return;
    }
    let cancelado = false;
    const resolver = (nova: Comunicado[]) => {
      if (cancelado) return;
      conferidoPara.current = usuarioId;
      setLista(nova);
    };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const prazo = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), PRAZO_COMUNICADOS_MS);
    });
    void Promise.race([caixaComAcoesLocais(usuarioId).catch(() => null), prazo])
      .finally(() => clearTimeout(timer))
      .then(async (caixa) => caixa ?? (await caixaGuardada(usuarioId).catch(() => null)))
      .then((caixa) => resolver(caixa?.habilitado ? aConfirmarAoAbrir(caixa.comunicados) : []))
      .catch(() => resolver([]));
    return () => {
      cancelado = true;
      clearTimeout(timer);
    };
  }, [ativo, usuarioId, ligado]);

  return { lista, concluir: () => setLista([]) };
}
