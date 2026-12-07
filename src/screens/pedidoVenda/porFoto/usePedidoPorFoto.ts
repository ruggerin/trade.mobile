import { useEffect, useRef, useState } from 'react';
import { buscarLeitura, enviarLeitura, produtosDaLeitura, revisarLeitura } from '../../../lib/api/leiturasPedido';
import { estaOnline } from '../../../lib/network';
import {
  conferenciaDaLeitura,
  conferirProdutos,
  erroDaLeitura,
  erroDoTamanho,
  iniciarPolling,
  itemAcrescentado,
  payloadRevisao,
  podeIncluir,
  SEM_INTERNET_LEITURA,
  type AutorLeitura,
  type ErroLeitura,
  type ItemConferencia,
  type ItemFinalLeitura,
  type LeituraPedido,
} from '../../../lib/pedidoPorFoto';
import { gerarUuidLocal } from '../../../lib/uuid';
import type { ProdutoCatalogo } from '../../../types/api';

// Estado do pedido por foto dentro da tela do pedido (docs/134): montar as folhas, enviar, consultar
// até terminar (o vendedor pode seguir o pedido enquanto lê) e conferir. Nada disso passa pela
// fila offline do pedido: a leitura é só online, e o que entra na grade segue o fluxo normal.

export type FasePorFoto = 'montando' | 'enviando' | 'lendo' | 'pronta' | 'erro';

export interface Folha {
  uri: string;
  bytes: number;
}

export interface OpcoesPedidoPorFoto {
  pontoVendaId: string | null;
  visitaId: string | null;
  // Itens finais da revisão (já revisada no servidor) entram na grade do pedido.
  onIncluir: (itens: ItemFinalLeitura[], produtos: Map<string, ProdutoCatalogo>) => void;
}

export function usePedidoPorFoto({ pontoVendaId, visitaId, onIncluir }: OpcoesPedidoPorFoto) {
  const [aberto, setAberto] = useState(false);
  const [fase, setFase] = useState<FasePorFoto>('montando');
  const [folhas, setFolhas] = useState<Folha[]>([]);
  const [texto, setTexto] = useState<string | null>(null);
  const [autor, setAutor] = useState<AutorLeitura>('vendedor');
  const [leitura, setLeitura] = useState<LeituraPedido | null>(null);
  const [erro, setErro] = useState<ErroLeitura | null>(null);
  const [semRede, setSemRede] = useState(false);
  const [conferencia, setConferencia] = useState<ItemConferencia[]>([]);
  const [incluindo, setIncluindo] = useState(false);
  const [erroIncluir, setErroIncluir] = useState<string | null>(null);
  const produtos = useRef(new Map<string, ProdutoCatalogo>());
  // Um uuid por conteúdo enviado: reenviar o mesmo (resposta perdida) não cobra de novo; folhas novas
  // ou "tentar de novo" depois de erro da leitura geram outro.
  const uuidAparelho = useRef(gerarUuidLocal());
  const montado = useRef(true);

  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
    };
  }, []);

  function novoConteudo() {
    uuidAparelho.current = gerarUuidLocal();
  }

  // Consulta até terminar; para ao sair da tela, ao descartar ou quando termina.
  const idLeitura = fase === 'lendo' ? leitura?.id : undefined;
  useEffect(() => {
    if (!idLeitura) return;
    return iniciarPolling({
      buscar: () => buscarLeitura(idLeitura),
      aoAtualizar: (l) => {
        setLeitura(l);
        if (l.status === 'lida' || l.status === 'revisada') void prepararConferencia(l);
        else if (l.status === 'erro') {
          setErro({ mensagem: l.erro ?? 'Não foi possível ler o pedido.', podeTentarDeNovo: true, limiteDoDia: false });
          setFase('erro');
        }
      },
      aoFalhar: (err) => {
        setErro(erroDaLeitura(err));
        setFase('erro');
      },
      aoFicarSemRede: setSemRede,
    });
    // prepararConferencia só usa refs e setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idLeitura]);

  async function prepararConferencia(l: LeituraPedido) {
    const pedidos = l.itens.flatMap((i) => [
      ...(i.sugestao ? [{ uuid: i.sugestao.produto_uuid, codigo: i.sugestao.codigo_externo, descricao: i.sugestao.descricao }] : []),
      ...i.candidatos.map((c) => ({ uuid: c.produto_uuid, codigo: c.codigo_externo, descricao: c.descricao })),
    ]);
    produtos.current = await produtosDaLeitura(pedidos, produtos.current);
    if (!montado.current) return;
    setConferencia(conferenciaDaLeitura(l, produtos.current));
    setFase('pronta');
  }

  function adicionarFolhas(novas: Folha[]) {
    novoConteudo();
    setFolhas((atual) => [...atual, ...novas].slice(0, 10));
  }

  function removerFolha(indice: number) {
    novoConteudo();
    setFolhas((atual) => atual.filter((_, i) => i !== indice));
  }

  function mudarTexto(valor: string | null) {
    novoConteudo();
    setTexto(valor);
  }

  async function enviar() {
    if (!pontoVendaId) return;
    const comTexto = texto !== null;
    const tamanho = comTexto ? null : erroDoTamanho(folhas.map((f) => f.bytes));
    if (tamanho) {
      setErro({ mensagem: tamanho, podeTentarDeNovo: false, limiteDoDia: false });
      return;
    }
    setErro(null);
    if (!(await estaOnline())) {
      setErro(SEM_INTERNET_LEITURA);
      return;
    }
    setFase('enviando');
    try {
      const l = await enviarLeitura({
        pontoVendaId,
        visitaId,
        uuidAparelho: uuidAparelho.current,
        autor,
        ...(comTexto ? { texto: texto ?? '' } : { fotos: folhas.map((f) => f.uri) }),
      });
      if (!montado.current) return;
      setLeitura(l);
      if (l.status === 'lida' || l.status === 'revisada') await prepararConferencia(l);
      else if (l.status === 'erro') {
        setErro({ mensagem: l.erro ?? 'Não foi possível ler o pedido.', podeTentarDeNovo: true, limiteDoDia: false });
        setFase('erro');
      } else setFase('lendo');
    } catch (err) {
      if (!montado.current) return;
      setErro(erroDaLeitura(err));
      setFase('erro');
    }
  }

  /** Erro da leitura (não da rede): manda as mesmas folhas como leitura nova. */
  function tentarDeNovo() {
    if (leitura?.status === 'erro') novoConteudo();
    setLeitura(null);
    void enviar();
  }

  /** Volta para as folhas (para trocar fotos), mantendo o que já foi fotografado. */
  function voltarParaFolhas() {
    novoConteudo();
    setLeitura(null);
    setErro(null);
    setConferencia([]);
    setFase('montando');
  }

  function descartar() {
    novoConteudo();
    setAberto(false);
    setFase('montando');
    setFolhas([]);
    setTexto(null);
    setLeitura(null);
    setErro(null);
    setSemRede(false);
    setConferencia([]);
    setErroIncluir(null);
  }

  function atualizarItem(chave: string, mudar: (i: ItemConferencia) => ItemConferencia) {
    setErroIncluir(null);
    setConferencia((atual) => atual.map((i) => (i.chave === chave ? mudar(i) : i)));
  }

  function lembrarProduto(p: ProdutoCatalogo) {
    produtos.current.set(p.id, p);
  }

  function acrescentar(p: ProdutoCatalogo) {
    lembrarProduto(p);
    setErroIncluir(null);
    setConferencia((atual) => [...atual, itemAcrescentado(p, atual.filter((i) => i.acrescentado).length + 1)]);
  }

  /**
   * Confere os produtos (catálogo de venda carregado e vendável) ANTES de gravar a revisão: nada que
   * o servidor registra como incluído pode cair fora da grade depois. `bloqueio` diz por que um
   * produto não pode entrar no pedido (o mesmo da troca de produto).
   */
  async function incluir(bloqueio: (p: ProdutoCatalogo) => string | null = () => null) {
    if (!leitura || !podeIncluir(conferencia) || incluindo) return;
    setIncluindo(true);
    setErroIncluir(null);
    try {
      const ativos = conferencia.flatMap((i) => (!i.removido && i.produto ? [i.produto] : []));
      const mapa = await produtosDaLeitura(
        ativos.map((p) => ({ uuid: p.uuid, codigo: p.codigo, descricao: p.descricao })),
        produtos.current,
      );
      if (!montado.current) return;
      produtos.current = mapa;
      const conferidos = conferirProdutos(conferencia, mapa, bloqueio);
      if (conferidos.bloqueados) {
        setConferencia(conferidos.itens);
        setErroIncluir(
          conferidos.bloqueados === 1
            ? 'Um item não pode entrar no pedido. Troque o produto ou remova.'
            : `${conferidos.bloqueados} itens não podem entrar no pedido. Troque o produto ou remova.`,
        );
        return;
      }
      if (conferidos.naoCarregados.length) {
        setErroIncluir(
          `Não deu para carregar do catálogo: ${conferidos.naoCarregados.join(', ')}. Confira a internet e toque de novo, ou troque o produto.`,
        );
        return;
      }
      const { itens } = await revisarLeitura(leitura.id, payloadRevisao(conferencia));
      if (!montado.current) return;
      onIncluir(itens, mapa);
      descartar();
    } catch (err) {
      if (montado.current) setErroIncluir(erroDaLeitura(err).mensagem);
    } finally {
      if (montado.current) setIncluindo(false);
    }
  }

  return {
    aberto,
    abrir: () => setAberto(true),
    fechar: () => setAberto(false),
    fase,
    folhas,
    texto,
    autor,
    leitura,
    erro,
    semRede,
    conferencia,
    incluindo,
    erroIncluir,
    produtos: produtos.current,
    setAutor,
    adicionarFolhas,
    removerFolha,
    mudarTexto,
    enviar,
    tentarDeNovo,
    voltarParaFolhas,
    descartar,
    atualizarItem,
    lembrarProduto,
    acrescentar,
    incluir,
  };
}

export type PedidoPorFoto = ReturnType<typeof usePedidoPorFoto>;
