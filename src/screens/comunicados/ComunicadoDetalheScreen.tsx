import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet } from 'react-native';
import { Text } from '../../components/base/Texto';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ConteudoComunicado } from '../../components/comunicados/ConteudoComunicado';
import { buscarComunicado } from '../../lib/api/comunicados';
import { useAgirNoComunicado, useCaixaComunicados } from '../../lib/useComunicados';
import type { HistoricoStackParamList } from '../../navigation/HistoricoStack';
import { cores, espaco, tipografia } from '../../theme';

export type ComunicadoDetalheParams = { comunicadoId: string };
type Props = NativeStackScreenProps<HistoricoStackParamList, 'ComunicadoDetalhe'>;

// Um comunicado (docs/159). Vem da caixa guardada no aparelho (abre sem internet); se ainda não está
// nela (toque no push antes de a caixa baixar), busca na API. Abrir marca como lido.
export function ComunicadoDetalheScreen({ route }: Props) {
  const { comunicadoId } = route.params;
  const insets = useSafeAreaInsets();
  const caixa = useCaixaComunicados();
  const agir = useAgirNoComunicado();
  const daCaixa = caixa.data?.comunicados.find((c) => c.id === comunicadoId);
  const avulso = useQuery({
    queryKey: ['comunicado', comunicadoId],
    queryFn: () => buscarComunicado(comunicadoId),
    enabled: !daCaixa && !caixa.isLoading,
    retry: false,
  });
  const comunicado = daCaixa ?? avulso.data;
  const marcou = useRef(false);

  useEffect(() => {
    if (!comunicado || marcou.current) return;
    marcou.current = true;
    if (comunicado.lido_em === null) {
      void agir(comunicado.id, 'LIDO').then(() => {
        // Não estava na caixa: relê, para o sino e a lista contarem.
        if (!daCaixa) void caixa.refetch();
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [comunicado?.id]);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: cores.fundo }} contentContainerStyle={[s.corpo, { paddingBottom: insets.bottom + espaco.xl }]}>
      {comunicado ? (
        <ConteudoComunicado
          key={comunicado.id}
          comunicado={comunicado}
          onConfirmar={() => {
            void agir(comunicado.id, 'CONFIRMAR').then(() => {
              if (!daCaixa) void caixa.refetch();
            });
          }}
        />
      ) : caixa.isLoading || avulso.isLoading ? (
        <ActivityIndicator color={cores.primaria} style={{ marginTop: espaco.xl }} />
      ) : (
        <Text style={s.vazio}>Não foi possível abrir este comunicado agora. Tente de novo com internet.</Text>
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  corpo: { padding: espaco.lg },
  vazio: { ...tipografia.corpoSecundario, color: cores.textoSecundario, textAlign: 'center', paddingVertical: espaco.xl },
});
