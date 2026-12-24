import { chaveResumoVisita, linhasDoResumo, resumoDoCliente, textoGeradoEm } from './resumoVisitaIa';
import { passosDaTela, SUGESTOES_SUPERVISOR, TELAS_DO_ASSISTENTE, destinoDaAcao, chaveConversa } from './assistente';

// docs/198: resumo da visita pela IA e os passos reais da espera do assistente.
describe('resumo da visita (docs/198 §1)', () => {
  it('guarda por usuário e cliente', () => {
    expect(chaveResumoVisita(7, 'pv-1')).toBe('resumo-visita-ia:7:pv-1');
  });

  it('diz quando o resumo foi gerado', () => {
    const agora = new Date(2026, 11, 23, 15, 0);
    expect(textoGeradoEm(new Date(2026, 11, 23, 9, 40).toISOString(), agora)).toBe('Gerado às 09:40');
    expect(textoGeradoEm(new Date(2026, 11, 22, 18, 5).toISOString(), agora)).toBe('Gerado ontem, 18:05');
    expect(textoGeradoEm(new Date(2026, 11, 10, 8, 0).toISOString(), agora)).toBe('Gerado em 10/12, 08:00');
    expect(textoGeradoEm('lixo', agora)).toBe('Resumo guardado');
  });

  it('separa as linhas e destaca o "Comece por"', () => {
    expect(linhasDoResumo('- Compra **arroz** a cada 14 dias.\n\n- Título vencido.\nComece por: cobrar o título.')).toEqual([
      { texto: 'Compra **arroz** a cada 14 dias.', destaque: false },
      { texto: 'Título vencido.', destaque: false },
      { texto: 'Comece por: cobrar o título.', destaque: true },
    ]);
  });

  it('resumo guardado de outro cliente não aparece', () => {
    const g = { texto: 'x', gerado_em: '2026-12-23T12:00:00Z', ponto_venda_id: 'pv-1' };
    expect(resumoDoCliente(g, 'pv-1')).toBe(g);
    expect(resumoDoCliente(g, 'pv-2')).toBeNull();
    expect(resumoDoCliente(null, 'pv-1')).toBeNull();
  });
});

describe('assistente: passos reais e supervisor (docs/198 §2 e §3)', () => {
  it('sem etapa do servidor, um passo só e verdadeiro', () => {
    expect(passosDaTela([])).toEqual([{ texto: 'Pergunta enviada, esperando o servidor…', feito: false }]);
  });

  it('as etapas do servidor, as anteriores feitas e a última em andamento', () => {
    const e = (etapa: string, texto: string) => ({ etapa, texto, em: '2026-12-23T12:00:00Z' });
    expect(passosDaTela([e('ia', 'Consultando a IA'), e('minha_meta', 'Lendo a sua meta'), e('ia', 'Consultando a IA com o que leu')])).toEqual([
      { texto: 'Consultando a IA', feito: true },
      { texto: 'Lendo a sua meta', feito: true },
      { texto: 'Consultando a IA com o que leu', feito: false },
    ]);
    expect(passosDaTela([e('a', '1'), e('b', '2'), e('c', '3'), e('d', '4'), e('e', '5')], 4).map((p) => p.texto)).toEqual(['2', '3', '4', '5']);
  });

  it('o supervisor abre as telas da equipe e tem conversa própria', () => {
    expect(TELAS_DO_ASSISTENTE).toEqual(expect.arrayContaining(['Equipe', 'Autorizacoes', 'CortesEquipe']));
    expect(destinoDaAcao({ tipo: 'abrir_tela', rotulo: 'Abrir as autorizações', tela: 'Autorizacoes' })).toEqual({ tipo: 'tela', tela: 'Autorizacoes' });
    expect(chaveConversa(7, null, 'equipe')).toBe('assistente:conversa:7:equipe');
    expect(chaveConversa(7, 'pv-1', 'equipe')).toBe('assistente:conversa:7:equipe');
    expect(SUGESTOES_SUPERVISOR.length).toBeGreaterThan(0);
  });
});
