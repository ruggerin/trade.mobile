// LGPD (docs/200 §3): foto de evidência expurgada pela retenção responde 410 e ganha a marca
// "Foto expurgada" em vez do ícone de imagem quebrada; outro erro segue com o ícone de sempre.

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { ImagemAutenticada } from './ImagemAutenticada';

jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///cache/',
  getInfoAsync: jest.fn(() => Promise.resolve({ exists: false })),
  downloadAsync: jest.fn(),
  deleteAsync: jest.fn(() => Promise.resolve()),
}));
jest.mock('../lib/auth/AuthContext', () => ({ useAuth: () => ({ token: 't' }) }));
jest.mock('../lib/seguranca/chaveAparelho', () => ({ headersAutenticados: jest.fn(() => Promise.resolve({})) }));
jest.mock('@expo/vector-icons', () => ({ MaterialCommunityIcons: () => null }));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const FileSystem = require('expo-file-system/legacy');

async function montar(uri: string) {
  const cliente = new QueryClient();
  let arvore!: ReactTestRenderer;
  await act(async () => {
    arvore = create(
      <QueryClientProvider client={cliente}>
        <ImagemAutenticada uri={uri} />
      </QueryClientProvider>,
    );
  });
  // Deixa a query (e a nova tentativa, quando houver) terminar.
  for (let i = 0; i < 20; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
  }
  return arvore;
}

function rotulos(arvore: ReactTestRenderer): string[] {
  return arvore.root.findAll((n) => typeof n.props.accessibilityLabel === 'string').map((n) => n.props.accessibilityLabel);
}

describe('ImagemAutenticada', () => {
  beforeEach(() => jest.clearAllMocks());

  it('410 vira "Foto expurgada" e não tenta de novo', async () => {
    FileSystem.downloadAsync.mockResolvedValue({ status: 410, uri: 'x' });
    const arvore = await montar('https://api/visitas/v/imagens/i410');
    expect(rotulos(arvore)).toContain('Foto expurgada pela retenção de dados (LGPD)');
    expect(JSON.stringify(arvore.toJSON())).toContain('Foto expurgada');
    expect(FileSystem.downloadAsync).toHaveBeenCalledTimes(1);
  });

  it('outro erro mostra o ícone de imagem indisponível', async () => {
    FileSystem.downloadAsync.mockResolvedValue({ status: 500, uri: 'x' });
    const arvore = await montar('https://api/visitas/v/imagens/i500');
    for (let i = 0; i < 40 && !rotulos(arvore).includes('Imagem indisponível'); i++) {
      await act(async () => {
        await new Promise((r) => setTimeout(r, 100));
      });
    }
    expect(rotulos(arvore)).toContain('Imagem indisponível');
    expect(JSON.stringify(arvore.toJSON())).not.toContain('Foto expurgada');
  });
});
