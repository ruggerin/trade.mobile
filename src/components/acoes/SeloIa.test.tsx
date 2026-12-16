// docs/175 (Praxis #470): no app, só a etapa que veio da sugestão da IA aprovada pelo gestor leva o
// selo "Sugerido pela IA, aprovado por X" e o "Por que". O celular nunca chama a IA.
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));

import { Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { seloIa, tituloPorQue, type MinhaAcao } from '../../lib/minhasAcoes';
import { PorQueIa, SeloIaCartao } from './SeloIa';

const IA: NonNullable<MinhaAcao['ia']> = {
  aprovado_por: 'Carla Mendes',
  // Meio do dia em UTC: o dd/mm é o mesmo em qualquer fuso do Brasil.
  aprovado_em: '2026-12-15T15:00:00Z',
  porque: 'Três rupturas de Café Pilão em sextas seguidas; a entrega é na quinta.',
};

const textos = (t: ReactTestRenderer) => t.root.findAllByType(Text).map((n) => [n.props.children].flat().join(''));

function montar(el: React.ReactElement): ReactTestRenderer {
  let t!: ReactTestRenderer;
  act(() => {
    t = create(el);
  });
  return t;
}

describe('selo da IA nas Minhas ações (docs/175)', () => {
  it('texto do selo usa o primeiro nome de quem aprovou', () => {
    expect(seloIa({ ia: IA })).toBe('Sugerido pela IA, aprovado por Carla');
    expect(seloIa({ ia: { ...IA, aprovado_por: null } })).toBe('Sugerido pela IA');
    expect(seloIa({ ia: null })).toBeNull();
    expect(seloIa({})).toBeNull();
  });

  it('título do "Por que" leva o nome inteiro e o dia da aprovação', () => {
    expect(tituloPorQue({ ia: IA })).toBe('Por que · sugerido pela IA, aprovado por Carla Mendes em 15/12');
    expect(tituloPorQue({ ia: null })).toBeNull();
  });

  it('cartão: selo e o "Por que"', () => {
    const t = montar(<SeloIaCartao acao={{ ia: IA }} />);
    expect(textos(t)).toEqual(['Sugerido pela IA, aprovado por Carla', IA.porque]);
  });

  it('etapa que não veio da IA (ou lista antiga sem o campo) não mostra nada', () => {
    expect(montar(<SeloIaCartao acao={{ ia: null }} />).toJSON()).toBeNull();
    expect(montar(<SeloIaCartao acao={{}} />).toJSON()).toBeNull();
    expect(montar(<PorQueIa acao={{}} />).toJSON()).toBeNull();
  });

  it('detalhe: título e o texto inteiro do "Por que"', () => {
    const t = montar(<PorQueIa acao={{ ia: IA }} />);
    expect(textos(t)).toEqual(['Por que · sugerido pela IA, aprovado por Carla Mendes em 15/12', IA.porque]);
  });

  it('sem texto do "Por que", o detalhe não mostra a caixa', () => {
    expect(montar(<PorQueIa acao={{ ia: { ...IA, porque: null } }} />).toJSON()).toBeNull();
  });
});
