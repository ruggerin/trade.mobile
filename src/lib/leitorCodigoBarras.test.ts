// O SQLite do aparelho e a rede não entram neste teste (só a regra).
jest.mock('./db/parametrosCache', () => ({ salvarParametrosCache: jest.fn(), lerParametrosCache: jest.fn() }));
jest.mock('./api/client', () => ({ apiClient: { get: jest.fn() } }));
jest.mock('./redeComPrazo', () => ({ redeComPrazo: jest.fn() }));

import type { ProdutoCatalogo } from '../types/api';
import { incluirLido, novaLinha } from '../screens/pedidoVenda/linhas';
import { configFechamentoDe } from './api/parametros';
import {
  acharNoCatalogo,
  avaliarLeitura,
  chaveDoCodigo,
  deveProcessar,
  digitoVerificadorOk,
  mensagemDaLeitura,
  mesmoCodigo,
  normalizarCodigoLido,
  termoDeBusca,
} from './leitorCodigoBarras';

// EAN-13 válidos (verificador conferido): unidade, caixa (DUN-14 da mesma família) e outro produto.
const EAN_UN = '7891000002858';
const DUN_CX = '17891000002855';
const EAN_FEIJAO = '7896000000019';

function produto(extra: Partial<ProdutoCatalogo> = {}): ProdutoCatalogo {
  return {
    id: 'arroz',
    descricao: 'Arroz 5 kg',
    codigo_barras: EAN_UN,
    codigo_externo: '20114',
    ativo: true,
    preco_tabela: 24.9,
    embalagens: [
      { codigo_barras: EAN_UN, descricao: null, unidade: 'UN', fator: 1, padrao: true },
      { codigo_barras: DUN_CX, descricao: null, unidade: 'CX', fator: 12, padrao: false },
    ],
    ...extra,
  } as ProdutoCatalogo;
}

const feijao = produto({ id: 'feijao', descricao: 'Feijão 1 kg', codigo_barras: EAN_FEIJAO, codigo_externo: '30001', embalagens: [] });
const condicoes = { regiaoId: null, coluna: null, filialId: null, regras: undefined };

describe('leitor de código de barras (docs/170)', () => {
  it('confere o dígito verificador de EAN-8, UPC-A, EAN-13 e DUN-14', () => {
    expect(digitoVerificadorOk(EAN_UN)).toBe(true);
    expect(digitoVerificadorOk(DUN_CX)).toBe(true);
    expect(digitoVerificadorOk('96385074')).toBe(true);
    expect(digitoVerificadorOk('036000291452')).toBe(true);
    expect(digitoVerificadorOk('7891000002859')).toBe(false);
    expect(digitoVerificadorOk('12345')).toBe(false);
    expect(digitoVerificadorOk('ABC1234567890')).toBe(false);
  });

  it('compara GTIN com os zeros da frente e busca sem eles', () => {
    expect(chaveDoCodigo(EAN_UN)).toBe(`0${EAN_UN}`);
    expect(mesmoCodigo(`0${EAN_UN}`, EAN_UN)).toBe(true);
    expect(mesmoCodigo('036000291452', '0036000291452')).toBe(true);
    expect(mesmoCodigo(EAN_UN, DUN_CX)).toBe(false);
    expect(mesmoCodigo(null, EAN_UN)).toBe(false);
    expect(termoDeBusca(`0${EAN_UN}`)).toBe(EAN_UN);
    expect(termoDeBusca('00012345')).toBe('00012345');
    expect(normalizarCodigoLido(` ${EAN_UN}\n`)).toBe(EAN_UN);
  });

  it('a caixa lida entra como caixa; a unidade lida, como unidade', () => {
    const arroz = produto();
    expect(acharNoCatalogo([feijao, arroz], DUN_CX)).toEqual({ produto: arroz, embalagem: arroz.embalagens![1] });
    expect(acharNoCatalogo([arroz], `0${EAN_UN}`)?.embalagem?.unidade).toBe('UN');
  });

  it('código do produto sem embalagem com ele: a embalagem de fator 1, senão a padrão', () => {
    const semUnidade = produto({ embalagens: [{ codigo_barras: DUN_CX, descricao: null, unidade: 'CX', fator: 12, padrao: true }] });
    expect(acharNoCatalogo([semUnidade], EAN_UN)).toEqual({ produto: semUnidade, embalagem: null });
    expect(acharNoCatalogo([feijao], EAN_FEIJAO)).toEqual({ produto: feijao, embalagem: null });
  });

  it('fora do catálogo: código válido = não encontrado; verificador errado ou curto = leitura ruim', () => {
    expect(avaliarLeitura(EAN_FEIJAO, [produto()])).toEqual({ tipo: 'nao_encontrado', codigo: EAN_FEIJAO });
    expect(avaliarLeitura('7891000002859', [produto()]).tipo).toBe('invalido');
    expect(avaliarLeitura('123', []).tipo).toBe('invalido');
    expect(avaliarLeitura('   ', []).tipo).toBe('invalido');
    // Código interno no cadastro (verificador "errado") ainda é achado.
    const interno = produto({ id: 'interno', codigo_barras: '7891000002859', embalagens: [] });
    expect(avaliarLeitura('7891000002859', [interno]).tipo).toBe('achou');
    expect(mensagemDaLeitura({ tipo: 'nao_encontrado', codigo: EAN_FEIJAO }).texto).toContain(EAN_FEIJAO);
    expect(mensagemDaLeitura({ tipo: 'invalido', codigo: '1' }).titulo).toBe('Não deu para ler');
  });

  it('modo contínuo: o mesmo código só conta de novo depois do intervalo', () => {
    expect(deveProcessar(EAN_UN, 1000, null)).toBe(true);
    expect(deveProcessar(EAN_UN, 1500, { codigo: EAN_UN, em: 1000 })).toBe(false);
    expect(deveProcessar(`0${EAN_UN}`, 1500, { codigo: EAN_UN, em: 1000 })).toBe(false);
    expect(deveProcessar(EAN_UN, 2600, { codigo: EAN_UN, em: 1000 })).toBe(true);
    expect(deveProcessar(DUN_CX, 1100, { codigo: EAN_UN, em: 1000 })).toBe(true);
    expect(deveProcessar('', 5000, null)).toBe(false);
  });
});

describe('item lido entra no pedido (docs/170)', () => {
  it('produto novo entra com 1 na embalagem lida', () => {
    const r = incluirLido([], produto(), produto().embalagens![1], condicoes, false);
    if ('erro' in r) throw new Error(r.erro);
    expect(r.nova).toBe(true);
    expect(r.linha).toMatchObject({ produtoId: 'arroz', embalagem: DUN_CX, fator: 12, quantidade: '1' });
  });

  it('produto que já está soma 1 embalagem; lido em outra embalagem, passa para ela', () => {
    const arroz = produto();
    const linha = { ...novaLinha(arroz, condicoes)!, quantidade: '24' };
    const mesma = incluirLido([linha], arroz, arroz.embalagens![0], condicoes, false);
    if ('erro' in mesma) throw new Error(mesma.erro);
    expect(mesma.linha.quantidade).toBe('25');
    expect(mesma.linhas).toHaveLength(1);

    const caixa = incluirLido([linha], arroz, arroz.embalagens![1], condicoes, false);
    if ('erro' in caixa) throw new Error(caixa.erro);
    // 24 unidades = 2 caixas; leu a caixa: 3.
    expect(caixa.linha).toMatchObject({ embalagem: DUN_CX, quantidade: '3' });
    expect(caixa.nova).toBe(false);
  });

  it('produto sem preço ou sem código do ERP não entra e diz por quê', () => {
    expect(incluirLido([], produto({ preco_tabela: null }), null, condicoes, false)).toEqual({ erro: 'Sem preço' });
    expect(incluirLido([], produto({ codigo_externo: null }), null, condicoes, true)).toEqual({ erro: 'Sem código do ERP' });
  });
});

describe('parâmetros do leitor e do fechamento (docs/170)', () => {
  it('ausente, inativo ou inválido = desligado', () => {
    expect(configFechamentoDe([])).toEqual({ leitorCamera: false, enderecoEntrega: false, assinatura: 'DESLIGADA' });
    expect(
      configFechamentoDe([
        { chave: 'PEDIDO_VENDA_LEITOR_CAMERA', valor: 'true', ativo: true },
        { chave: 'PEDIDO_VENDA_ENDERECO_ENTREGA', valor: 'sim', ativo: true },
        { chave: 'PEDIDO_VENDA_ASSINATURA', valor: 'obrigatoria', ativo: true },
      ]),
    ).toEqual({ leitorCamera: true, enderecoEntrega: true, assinatura: 'OBRIGATORIA' });
    expect(
      configFechamentoDe([
        { chave: 'PEDIDO_VENDA_LEITOR_CAMERA', valor: 'true', ativo: false },
        { chave: 'PEDIDO_VENDA_ASSINATURA', valor: 'TALVEZ', ativo: true },
      ]),
    ).toEqual({ leitorCamera: false, enderecoEntrega: false, assinatura: 'DESLIGADA' });
  });
});
