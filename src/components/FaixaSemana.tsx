import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './base/Texto';
import { dentroDoLimite, diaDoMes, diaSemanaCurto, somarDias } from '../lib/agendaDias';
import { cores, espaco, primaria, neutro } from '../theme';

/** Cor de cada bolinha do dia: verde feita, vermelho não realizada, cinza prevista/a fazer. */
export type MarcaDia = 'feita' | 'nao_realizada' | 'prevista' | 'andamento';

const COR_MARCA: Record<MarcaDia, string> = {
  feita: '#16a34a',
  nao_realizada: '#dc2626',
  prevista: neutro[300],
  andamento: primaria[600],
};

/**
 * Faixa da semana da Agenda (tarefa #308): sete dias com bolinhas por visita, setas para a semana
 * anterior/seguinte. Dias fora do limite (30 para trás, 14 para frente) ficam desabilitados.
 */
export function FaixaSemana({
  inicioSemana,
  hoje,
  selecionado,
  marcas,
  onSelecionar,
  onTrocarSemana,
}: {
  inicioSemana: string;
  hoje: string;
  selecionado: string;
  marcas: Map<string, MarcaDia[]>;
  onSelecionar: (dia: string) => void;
  onTrocarSemana: (deslocamento: -1 | 1) => void;
}) {
  const dias = Array.from({ length: 7 }, (_, i) => somarDias(inicioSemana, i));
  const podeVoltar = dentroDoLimite(somarDias(inicioSemana, -1), hoje);
  const podeAvancar = dentroDoLimite(somarDias(inicioSemana, 7), hoje);

  return (
    <View style={styles.faixa}>
      <Pressable
        style={styles.seta}
        disabled={!podeVoltar}
        onPress={() => onTrocarSemana(-1)}
        accessibilityRole="button"
        accessibilityLabel="Semana anterior"
      >
        <MaterialCommunityIcons name="chevron-left" size={24} color={podeVoltar ? cores.textoSecundario : neutro[200]} />
      </Pressable>
      {dias.map((dia) => {
        const ativo = dia === selecionado;
        const ehHoje = dia === hoje;
        const habilitado = dentroDoLimite(dia, hoje);
        return (
          <Pressable
            key={dia}
            style={[styles.dia, !habilitado && styles.diaDesabilitado]}
            disabled={!habilitado}
            onPress={() => onSelecionar(dia)}
            accessibilityRole="button"
            accessibilityState={{ selected: ativo }}
            accessibilityLabel={`${diaSemanaCurto(dia)} ${diaDoMes(dia)}`}
          >
            <Text style={styles.diaSemana}>{diaSemanaCurto(dia)}</Text>
            <View style={[styles.numero, ehHoje && styles.numeroHoje, ativo && styles.numeroAtivo]}>
              <Text style={[styles.numeroTexto, ehHoje && styles.numeroTextoHoje, ativo && styles.numeroTextoAtivo]}>{diaDoMes(dia)}</Text>
            </View>
            <View style={styles.marcas}>
              {(marcas.get(dia) ?? []).slice(0, 4).map((m, i) => (
                <View key={i} style={[styles.marca, { backgroundColor: COR_MARCA[m] }]} />
              ))}
            </View>
          </Pressable>
        );
      })}
      <Pressable
        style={styles.seta}
        disabled={!podeAvancar}
        onPress={() => onTrocarSemana(1)}
        accessibilityRole="button"
        accessibilityLabel="Próxima semana"
      >
        <MaterialCommunityIcons name="chevron-right" size={24} color={podeAvancar ? cores.textoSecundario : neutro[200]} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  faixa: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: espaco.sm,
    marginBottom: espaco.sm,
  },
  seta: {
    width: 32,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dia: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: espaco.xs,
    gap: 2,
  },
  diaDesabilitado: {
    opacity: 0.3,
  },
  diaSemana: {
    fontSize: 11,
    fontWeight: '600',
    color: cores.textoSecundario,
  },
  numero: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numeroHoje: {
    borderWidth: 2,
    borderColor: cores.primaria,
  },
  numeroAtivo: {
    backgroundColor: cores.primaria,
    borderWidth: 0,
  },
  numeroTexto: {
    fontSize: 16,
    fontWeight: '700',
    color: cores.texto,
  },
  numeroTextoHoje: {
    color: cores.primaria,
  },
  numeroTextoAtivo: {
    color: cores.onPrimaria,
  },
  marcas: {
    flexDirection: 'row',
    gap: 2,
    height: 6,
  },
  marca: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
});
