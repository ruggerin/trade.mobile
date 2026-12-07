import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert } from 'react-native';
import { buscarCorrecoesDaLoja } from '../../lib/api/correcoesLocalizacao';
import { buscarParametros } from '../../lib/api/parametros';
import { useAuth } from '../../lib/auth/AuthContext';
import { correcaoHabilitada, podePedirCorrecao, situacaoLocalizacao } from '../../lib/correcaoLocalizacao';
import { excluirCorrecaoLocal, listarCorrecoesLocais } from '../../lib/db/filaCorrecoesLocalizacao';
import { temCoordenada } from '../../lib/mapaClientes';
import { useAoAtualizarFilaEnvio } from '../../lib/useFilaEnvioAtualizada';
import type { PontoVenda } from '../../types/api';
import { cores } from '../../theme';
import { Celula } from '../pedidoVenda/ui';

// Linha "Localização" da ficha do cliente (docs/151): onde está a correção (no celular, com o gestor,
// recusada) e o caminho para "Corrigir localização". Some com o parâmetro desligado e sem histórico.
export function LinhaLocalizacao({ cliente, onCorrigir }: { cliente: PontoVenda; onCorrigir: () => void }) {
  const { usuario } = useAuth();
  const queryClient = useQueryClient();
  const parametrosQuery = useQuery({ queryKey: ['parametros'], queryFn: buscarParametros });
  const habilitado = correcaoHabilitada(parametrosQuery.data ?? []);
  const estadoQuery = useQuery({ queryKey: ['correcoes-localizacao', cliente.id], queryFn: () => buscarCorrecoesDaLoja(cliente.id), retry: false, enabled: habilitado });
  const locaisQuery = useQuery({
    queryKey: ['correcoes-localizacao-locais', cliente.id],
    queryFn: async () => (usuario ? (await listarCorrecoesLocais(usuario.id)).filter((c) => c.pontoVendaId === cliente.id) : []),
  });
  // A fila mandou (ou recusou) o que estava no celular: relê as duas pontas.
  useAoAtualizarFilaEnvio(() => {
    void locaisQuery.refetch();
    if (habilitado) void estadoQuery.refetch();
  });

  const locais = locaisQuery.data ?? [];
  if (!habilitado && locais.length === 0) return null;

  const situacao = situacaoLocalizacao(temCoordenada(cliente), estadoQuery.data, locais);

  function tocar() {
    if (situacao.tipo === 'erro_envio') {
      Alert.alert('Correção não enviada', situacao.texto, [
        { text: 'Voltar', style: 'cancel' },
        {
          text: 'Descartar e corrigir de novo',
          onPress: async () => {
            await excluirCorrecaoLocal(situacao.localId);
            await queryClient.invalidateQueries({ queryKey: ['correcoes-localizacao-locais', cliente.id] });
            if (habilitado) onCorrigir();
          },
        },
      ]);
      return;
    }
    if (!habilitado || !podePedirCorrecao(situacao)) return;
    onCorrigir();
  }

  const tocavel = situacao.tipo === 'erro_envio' || (habilitado && podePedirCorrecao(situacao));
  return (
    <Celula
      rotulo="Localização"
      sub={situacao.texto}
      valor={tocavel ? 'Corrigir localização' : undefined}
      corValor={cores.primaria}
      onPress={tocavel ? tocar : undefined}
    />
  );
}
