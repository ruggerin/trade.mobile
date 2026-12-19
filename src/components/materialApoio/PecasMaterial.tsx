import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image, StyleSheet, View } from 'react-native';
import { Text } from '../base/Texto';
import { caminhoMaterial } from '../../lib/arquivoMaterial';
import { seloVencimento, dataLonga, lidoPorMim, tipoDoMaterial, type MaterialApoio } from '../../lib/materialApoio';
import { amber, primaria, neutro, raio, verde, vermelho } from '../../theme';

// Peças do Material de apoio (tarefa #604, protótipo "App do promotor"): miniatura e selos.

type IconeMdi = keyof typeof MaterialCommunityIcons.glyphMap;

/** Miniatura: imagem guardada no aparelho, senão o ícone do tipo. */
export function MiniaturaMaterial({ material, noCelular, grande = false }: { material: MaterialApoio; noCelular: boolean; grande?: boolean }) {
  const tam = grande ? { width: 64, height: 76 } : { width: 48, height: 56 };
  const pdf = tipoDoMaterial(material) === 'PDF';
  if (!pdf && noCelular) {
    return <Image source={{ uri: caminhoMaterial(material) }} style={[s.miniatura, tam]} resizeMode="cover" accessibilityIgnoresInvertColors />;
  }
  return (
    <View style={[s.miniatura, tam, pdf ? s.miniaturaPdf : s.miniaturaImagem]}>
      <MaterialCommunityIcons name={pdf ? 'file-document-outline' : 'image-outline'} size={grande ? 28 : 22} color={pdf ? vermelho[700] : primaria[700]} />
      {pdf && <Text style={s.ext}>PDF</Text>}
    </View>
  );
}

type Tom = 'novo' | 'obrig' | 'vence' | 'vencido' | 'ok' | 'cel' | 'fila';

const TONS: Record<Tom, { fundo: string; texto: string; icone?: IconeMdi }> = {
  novo: { fundo: primaria[100], texto: primaria[800] },
  obrig: { fundo: vermelho[50], texto: vermelho[700], icone: 'alert-outline' },
  vence: { fundo: amber[100], texto: amber[800] },
  vencido: { fundo: neutro[100], texto: neutro[600] },
  ok: { fundo: verde[50], texto: verde[700], icone: 'check' },
  cel: { fundo: neutro[100], texto: neutro[700], icone: 'cellphone' },
  fila: { fundo: amber[50], texto: amber[800], icone: 'wifi-off' },
};

export function Selo({ tom, texto }: { tom: Tom; texto: string }) {
  const t = TONS[tom];
  return (
    <View style={[s.selo, { backgroundColor: t.fundo }]}>
      {t.icone && <MaterialCommunityIcons name={t.icone} size={11} color={t.texto} />}
      <Text style={[s.seloTexto, { color: t.texto }]}>{texto}</Text>
    </View>
  );
}

/** Selos do cartão (protótipo): vencido some com os outros; lido/confirmado; fila; no celular. */
export function SelosMaterial({ material: m, noCelular, naFila }: { material: MaterialApoio; noCelular: boolean; naFila: boolean }) {
  const vence = seloVencimento(m);
  return (
    <View style={s.selos}>
      {m.vencido ? (
        <Selo tom="vencido" texto={m.validade_fim ? `Vencido em ${dataLonga(m.validade_fim)}` : 'Vencido'} />
      ) : (
        <>
          {m.novo && <Selo tom="novo" texto="Novo" />}
          {m.exige_leitura && !m.confirmado_em && <Selo tom="obrig" texto="Leitura obrigatória" />}
          {vence && <Selo tom="vence" texto={vence} />}
        </>
      )}
      {naFila ? (
        <Selo tom="fila" texto="Leitura vai quando tiver internet" />
      ) : (
        lidoPorMim(m) && <Selo tom="ok" texto={m.exige_leitura ? 'Confirmado' : 'Lido'} />
      )}
      {noCelular && <Selo tom="cel" texto="No celular" />}
    </View>
  );
}

const s = StyleSheet.create({
  miniatura: {
    borderRadius: raio.sm,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: neutro[100],
  },
  miniaturaPdf: {
    backgroundColor: vermelho[50],
  },
  miniaturaImagem: {
    backgroundColor: primaria[50],
  },
  ext: {
    fontSize: 9,
    fontWeight: '800',
    color: vermelho[700],
    marginTop: 1,
  },
  selos: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: 6,
  },
  selo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: raio.pill,
  },
  seloTexto: {
    fontSize: 11,
    fontWeight: '700',
  },
});
