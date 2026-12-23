import axios from 'axios';
import * as FileSystem from 'expo-file-system/legacy';
import { criarClienteNovo, enviarCartaoCnpjClienteNovo, enviarFachadaClienteNovo } from './api/clientesNovos';
import { ehErroTransitorio } from './db/database';
import { excluirClienteNovoLocal, listarClientesNovosLocais, marcarClienteNovoComErro, marcarClienteNovoCriado, type ClienteNovoLocal } from './db/filaClientesNovos';
import { mensagemErroPedido } from './pedidoVenda';

// Envio dos cadastros de cliente novo feitos sem internet (docs/147), na passada da fila de envio
// (lib/filaEnvio.ts). Dois passos, cada um idempotente: o POST /clientes-pendentes com o
// uuid_aparelho (repetido devolve o mesmo cadastro) e, se ele voltou sem foto, o POST da fachada.
// Rede caída, 5xx ou sessão expirada: fica para a próxima passada. Recusa de regra (4xx) no
// cadastro: ERRO, com o motivo do servidor (CNPJ já cliente, baixado, em andamento...).
// A foto do cartão CNPJ (docs/195) segue o mesmo caminho da fachada, depois dela.

export interface ResultadoClientesNovos {
  enviados: number;
  comErro: number;
}

function transitorio(err: unknown): boolean {
  return ehErroTransitorio(err) || (axios.isAxiosError(err) && err.response?.status === 401);
}

async function apagarFoto(uri: string | null): Promise<void> {
  if (uri) await FileSystem.deleteAsync(uri, { idempotent: true }).catch(() => {});
}

async function enviarUm(c: ClienteNovoLocal): Promise<'enviado' | 'erro' | 'depois'> {
  let servidorId = c.servidorId;
  if (c.status === 'PENDENTE') {
    try {
      const criado = await criarClienteNovo(c.payload);
      servidorId = criado.id;
      const faltaFachada = !!c.fotoUri && !criado.fachada_url;
      const faltaCartao = !!c.cartaoUri && !criado.cartao_cnpj_url;
      if (!faltaFachada && !faltaCartao) {
        await excluirClienteNovoLocal(c.id);
        await apagarFoto(c.fotoUri);
        await apagarFoto(c.cartaoUri ?? null);
        return 'enviado';
      }
      await marcarClienteNovoCriado(c.id, criado.id);
    } catch (err) {
      if (transitorio(err)) return 'depois';
      await marcarClienteNovoComErro(c.id, mensagemErroPedido(err, 'O servidor recusou o cadastro.'));
      return 'erro';
    }
  }
  if (!servidorId || (!c.fotoUri && !c.cartaoUri)) {
    await excluirClienteNovoLocal(c.id);
    return 'enviado';
  }
  // Reenviar troca a foto anterior no servidor: na próxima passada, as duas sobem de novo sem duplicar.
  const fotos: (() => Promise<unknown>)[] = [
    ...(c.fotoUri ? [() => enviarFachadaClienteNovo(servidorId!, c.fotoUri!)] : []),
    ...(c.cartaoUri ? [() => enviarCartaoCnpjClienteNovo(servidorId!, c.cartaoUri!, c.cartaoLeitura)] : []),
  ];
  for (const enviarFoto of fotos) {
    try {
      await enviarFoto();
    } catch (err) {
      if (transitorio(err)) return 'depois';
      // Cadastro encerrado ou foto recusada: o cadastro já está no servidor; a foto não tem para onde ir.
    }
  }
  await excluirClienteNovoLocal(c.id);
  await apagarFoto(c.fotoUri);
  await apagarFoto(c.cartaoUri ?? null);
  return 'enviado';
}

export async function enviarClientesNovosPendentes(usuarioId: string): Promise<ResultadoClientesNovos> {
  const resultado: ResultadoClientesNovos = { enviados: 0, comErro: 0 };
  for (const c of (await listarClientesNovosLocais(usuarioId)).filter((x) => x.status !== 'ERRO')) {
    const r = await enviarUm(c);
    if (r === 'enviado') resultado.enviados++;
    if (r === 'erro') resultado.comErro++;
  }
  return resultado;
}

/** O vendedor desiste do cadastro recusado (ou guardado no aparelho): sai da fila com a foto. */
export async function descartarClienteNovoLocal(c: ClienteNovoLocal): Promise<void> {
  await excluirClienteNovoLocal(c.id);
  await apagarFoto(c.fotoUri);
  await apagarFoto(c.cartaoUri ?? null);
}
