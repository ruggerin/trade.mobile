import type { ProdutoCatalogo } from '../../types/api';
import { juntarLinhas, linhasDaFoto, novaLinha, unidadesDaLinha, type CondicoesDoItem } from './linhas';

// docs/134 — itens finais da revisão viram linhas da grade do pedido, com preço do catálogo.

const condicoes: CondicoesDoItem = { regiaoId: null, coluna: null, filialId: null, regras: undefined };

const FEIJAO = {
  id: 'feijao',
  descricao: 'Feijão Kicaldo Carioca 1kg',
  codigo_barras: null,
  codigo_externo: '10233',
  propriedade: null,
  ativo: true,
  status_aprovacao: null,
  preco_tabela: 8.49,
  desconto_maximo_pct: 5,
  embalagens: [
    { codigo_barras: '789-UN', descricao: null, unidade: 'UN', fator: 1, padrao: false },
    { codigo_barras: '789-CX', descricao: null, unidade: 'CX', fator: 10, padrao: true },
  ],
} as ProdutoCatalogo;

const SEM_PRECO = { ...FEIJAO, id: 'sem-preco', descricao: 'Sem preço', preco_tabela: null, embalagens: [] } as ProdutoCatalogo;
const SEM_CODIGO = { ...FEIJAO, id: 'sem-codigo', descricao: 'Sem código', codigo_externo: null, embalagens: [] } as ProdutoCatalogo;

const produtos = new Map([FEIJAO, SEM_PRECO, SEM_CODIGO].map((p) => [p.id, p]));

describe('linhas do pedido por foto', () => {
  it('quantidade em UN vira a embalagem lida (70 UN = 7 CX) e o preço vem do catálogo', () => {
    const { linhas, fora } = linhasDaFoto([{ produto_uuid: 'feijao', descricao: 'Feijão', quantidade: 70, codigo_barras_embalagem: '789-CX' }], produtos, condicoes, false);
    expect(fora).toEqual([]);
    expect(linhas[0]).toMatchObject({ produtoId: 'feijao', quantidade: '7', fator: 10, embalagem: '789-CX', precoTabela: 8.49 });
    expect(unidadesDaLinha(linhas[0])).toBe(70);
  });

  it('sem embalagem, fica em unidade (não usa a caixa padrão do produto)', () => {
    const { linhas } = linhasDaFoto([{ produto_uuid: 'feijao', descricao: 'Feijão', quantidade: 12, codigo_barras_embalagem: null }], produtos, condicoes, false);
    expect(linhas[0]).toMatchObject({ quantidade: '12', fator: 1, embalagem: null });
  });

  it('sem preço, fora do catálogo ou sem código do ERP (com a fila ligada) ficam de fora com o motivo', () => {
    const { linhas, fora } = linhasDaFoto(
      [
        { produto_uuid: 'sem-preco', descricao: 'Sem preço', quantidade: 1, codigo_barras_embalagem: null },
        { produto_uuid: 'nao-existe', descricao: 'Sumido', quantidade: 1, codigo_barras_embalagem: null },
        { produto_uuid: 'sem-codigo', descricao: 'Sem código', quantidade: 1, codigo_barras_embalagem: null },
      ],
      produtos,
      condicoes,
      true,
    );
    expect(linhas).toEqual([]);
    expect(fora.map((f) => f.motivo)).toEqual(['está sem preço ou bloqueado nesta filial', 'não foi encontrado no catálogo de venda', 'está sem código do ERP']);
  });

  it('produto que já está no pedido soma as unidades na embalagem da linha existente', () => {
    const existente = { ...novaLinha(FEIJAO, condicoes)!, quantidade: '2' }; // 2 CX = 20 UN
    const { linhas } = linhasDaFoto([{ produto_uuid: 'feijao', descricao: 'Feijão', quantidade: 5, codigo_barras_embalagem: null }], produtos, condicoes, false);
    const juntas = juntarLinhas([existente], linhas);
    expect(juntas).toHaveLength(1);
    expect(juntas[0].quantidade).toBe('2,5');
    expect(unidadesDaLinha(juntas[0])).toBe(25);
  });

  it('soma que não fecha na caixa da linha existente não vira fração de caixa (24 UN + 5 UN = 29 UN, não 2,417 CX)', () => {
    const CAIXA12 = { ...FEIJAO, id: 'cx12', embalagens: [FEIJAO.embalagens![0], { ...FEIJAO.embalagens![1], fator: 12 }] } as ProdutoCatalogo;
    const existente = { ...novaLinha(CAIXA12, condicoes)!, quantidade: '2' }; // 2 CX = 24 UN
    const { linhas } = linhasDaFoto([{ produto_uuid: 'cx12', descricao: 'Feijão', quantidade: 5, codigo_barras_embalagem: null }], new Map([[CAIXA12.id, CAIXA12]]), condicoes, false);
    const [junta] = juntarLinhas([existente], linhas);
    expect(unidadesDaLinha(junta)).toBe(29);
    expect(junta).toMatchObject({ quantidade: '29', fator: 1 });
  });

  it('soma que não fecha na linha existente mas fecha na embalagem da foto fica na da foto', () => {
    const existente = { ...novaLinha(FEIJAO, condicoes)!, quantidade: '0,5' }; // 0,5 CX = 5 UN
    const unidade = { ...existente, embalagem: '789-UN', fator: 1, quantidade: '5' };
    const { linhas } = linhasDaFoto([{ produto_uuid: 'feijao', descricao: 'Feijão', quantidade: 20, codigo_barras_embalagem: '789-CX' }], produtos, condicoes, false);
    expect(juntarLinhas([unidade], linhas)[0]).toMatchObject({ quantidade: '25', fator: 1 });
    expect(juntarLinhas([existente], linhas)[0]).toMatchObject({ quantidade: '2,5', fator: 10 });
  });

  it('linha existente com a quantidade apagada conta como zero (não grava "NaN")', () => {
    const existente = { ...novaLinha(FEIJAO, condicoes)!, quantidade: '' };
    const { linhas } = linhasDaFoto([{ produto_uuid: 'feijao', descricao: 'Feijão', quantidade: 30, codigo_barras_embalagem: '789-CX' }], produtos, condicoes, false);
    const [junta] = juntarLinhas([existente], linhas);
    expect(junta.quantidade).toBe('3');
    expect(unidadesDaLinha(junta)).toBe(30);
  });

  it('quantidade da foto que não fecha na embalagem lida fica em unidade', () => {
    const CAIXA12 = { ...FEIJAO, id: 'cx12', embalagens: [FEIJAO.embalagens![0], { ...FEIJAO.embalagens![1], fator: 12 }] } as ProdutoCatalogo;
    const { linhas } = linhasDaFoto([{ produto_uuid: 'cx12', descricao: 'Feijão', quantidade: 7, codigo_barras_embalagem: '789-CX' }], new Map([[CAIXA12.id, CAIXA12]]), condicoes, false);
    expect(linhas[0]).toMatchObject({ quantidade: '7', fator: 1, embalagem: '789-UN' });
    expect(unidadesDaLinha(linhas[0])).toBe(7);
  });
});
