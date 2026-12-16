// Praxis #585 item 1 — anexo do PDF no compartilhar do celular (docs/170 "Anexo do PDF").

const mockOptional = jest.fn();
jest.mock('expo', () => ({ requireOptionalNativeModule: (nome: string) => mockOptional(nome) }));
const mockShareAsync = jest.fn(async () => {});
jest.mock('expo-sharing', () => ({ shareAsync: (...a: unknown[]) => mockShareAsync(...(a as [])) }));
jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///cache/',
  deleteAsync: jest.fn(async () => {}),
  makeDirectoryAsync: jest.fn(async () => {}),
  downloadAsync: jest.fn(),
  getInfoAsync: jest.fn(),
}));

import * as FileSystem from 'expo-file-system/legacy';
import type { PedidoVenda } from '../types/api';
import {
  _reiniciarSharingParaTeste,
  baixarPdfParaCompartilhar,
  carregarSharing,
  compartilharPdfComoAnexo,
  nomeArquivoPdf,
  nomeArquivoPedido,
  PASTA_PDF_COMPARTILHAR,
  tituloCompartilharPdf,
} from './anexoPdf';

const fs = FileSystem as unknown as Record<'deleteAsync' | 'makeDirectoryAsync' | 'downloadAsync' | 'getInfoAsync', jest.Mock>;
const URL = 'https://api.exemplo.com.br/api/espelhos/pedido/p1?expires=1&signature=x';

beforeEach(() => {
  _reiniciarSharingParaTeste();
  mockOptional.mockReset().mockReturnValue({});
  mockShareAsync.mockClear();
  fs.deleteAsync.mockClear();
  fs.makeDirectoryAsync.mockClear();
  fs.downloadAsync.mockReset().mockResolvedValue({ status: 200 });
  fs.getInfoAsync.mockReset().mockResolvedValue({ exists: true, size: 1234 });
});

describe('nome do arquivo', () => {
  it('legível, sem acento nem caractere inválido', () => {
    expect(nomeArquivoPdf(['Pedido', '554120', 'Mercado São João'])).toBe('Pedido-554120-Mercado-Sao-Joao.pdf');
    expect(nomeArquivoPdf(['Pedido', 12, 'A/B: "C" <D>|E*?'])).toBe('Pedido-12-A-B-C-D-E.pdf');
    expect(nomeArquivoPdf(['Orçamento', null, '  ', 'Açougue & Cia.'])).toBe('Orcamento-Acougue-Cia.pdf');
  });

  it('limita o tamanho e nunca fica vazio', () => {
    const nome = nomeArquivoPdf(['Pedido', '1', 'X'.repeat(200)]);
    expect(nome.length).toBeLessThanOrEqual(84);
    expect(nome.endsWith('.pdf')).toBe(true);
    expect(nomeArquivoPdf(['', null, '???'])).toBe('documento.pdf');
  });

  it('pedido usa o número do ERP e o cliente; sem número, o começo do id', () => {
    const base = { id: 'abcdef12-3456', ponto_venda: { fantasia: 'Mercado Bom Preço' } };
    expect(nomeArquivoPedido({ ...base, erp: { numero_pedido: '554120' } } as unknown as PedidoVenda)).toBe('Pedido-554120-Mercado-Bom-Preco.pdf');
    expect(nomeArquivoPedido({ ...base, erp: null } as unknown as PedidoVenda)).toBe('Pedido-abcdef12-Mercado-Bom-Preco.pdf');
  });

  it('usa o número na empresa (o do próprio PDF) antes do ERP; número vazio cai no próximo', () => {
    const base = { id: 'abcdef12-3456', ponto_venda: { fantasia: 'Mercado' } };
    expect(nomeArquivoPedido({ ...base, numero: 1234, erp: null } as unknown as PedidoVenda)).toBe('Pedido-1234-Mercado.pdf');
    expect(nomeArquivoPedido({ ...base, numero: 1234, erp: { numero_pedido: '554120' } } as unknown as PedidoVenda)).toBe('Pedido-1234-Mercado.pdf');
    expect(nomeArquivoPedido({ ...base, numero: null, erp: { numero_pedido: '  ' } } as unknown as PedidoVenda)).toBe('Pedido-abcdef12-Mercado.pdf');
  });

  it('orçamento: "Orcamento-…" e título próprio', () => {
    const orc = { id: 'abcdef12-3456', numero: null, orcamento: true, ponto_venda: { fantasia: 'Mercado' } } as unknown as PedidoVenda;
    expect(nomeArquivoPedido(orc)).toBe('Orcamento-abcdef12-Mercado.pdf');
    expect(tituloCompartilharPdf(orc)).toBe('Enviar espelho do orçamento');
    expect(tituloCompartilharPdf({ ...orc, orcamento: false })).toBe('Enviar espelho do pedido');
  });
});

describe('download e compartilhar', () => {
  it('download ok: apaga os antigos, baixa no cache e abre o compartilhar com o arquivo PDF', async () => {
    await expect(compartilharPdfComoAnexo(URL, 'Pedido-1-X.pdf', 'Enviar espelho do pedido')).resolves.toBe('anexo');

    expect(fs.deleteAsync).toHaveBeenCalledWith(PASTA_PDF_COMPARTILHAR, { idempotent: true });
    expect(fs.downloadAsync).toHaveBeenCalledWith(URL, `${PASTA_PDF_COMPARTILHAR}Pedido-1-X.pdf`);
    expect(fs.deleteAsync.mock.invocationCallOrder[0]).toBeLessThan(fs.downloadAsync.mock.invocationCallOrder[0]);
    expect(mockShareAsync).toHaveBeenCalledWith(`${PASTA_PDF_COMPARTILHAR}Pedido-1-X.pdf`, {
      mimeType: 'application/pdf',
      UTI: 'com.adobe.pdf',
      dialogTitle: 'Enviar espelho do pedido',
    });
  });

  it.each([
    ['sem internet', () => fs.downloadAsync.mockRejectedValue(new Error('Network'))],
    ['link recusado', () => fs.downloadAsync.mockResolvedValue({ status: 403 })],
    ['arquivo vazio', () => fs.getInfoAsync.mockResolvedValue({ exists: true, size: 0 })],
  ])('falha no download (%s): não compartilha e devolve o motivo para cair no link', async (_, preparar) => {
    preparar();
    await expect(compartilharPdfComoAnexo(URL, 'a.pdf', 't')).resolves.toBe('falha_download');
    expect(mockShareAsync).not.toHaveBeenCalled();
    // Não deixa pedaço de arquivo no cache.
    expect(fs.deleteAsync).toHaveBeenCalledTimes(2);
  });

  it('APK sem o módulo nativo: nem baixa, cai no link', async () => {
    mockOptional.mockReturnValue(null);
    expect(carregarSharing()).toBeNull();
    await expect(compartilharPdfComoAnexo(URL, 'a.pdf', 't')).resolves.toBe('sem_modulo');
    expect(fs.downloadAsync).not.toHaveBeenCalled();
    expect(mockOptional).toHaveBeenCalledWith('ExpoSharing');
  });

  it('checar o módulo nativo que lança erro também conta como ausente', () => {
    mockOptional.mockImplementation(() => {
      throw new Error('sem módulo');
    });
    expect(carregarSharing()).toBeNull();
  });

  it('baixarPdfParaCompartilhar devolve o caminho local', async () => {
    await expect(baixarPdfParaCompartilhar(URL, 'b.pdf')).resolves.toBe(`${PASTA_PDF_COMPARTILHAR}b.pdf`);
  });
});
