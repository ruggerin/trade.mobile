// Tipos espelhando os JsonResource da API (api/app/Http/Resources/) — `id` é sempre o uuid
// (string), nunca o bigint interno, ver docs/02-API-BACKEND.md#convenção-de-identificadores-na-api.
// Só os tipos usados pelo app mobile — não precisa duplicar o types/api.ts inteiro do admin.

export type UserType = 'SUPERADMIN' | 'ADMIN' | 'GESTOR' | 'PROMOTOR';

export type EstadoPontosVendedor = 'DESLIGADO' | 'PREVIA' | 'LIGADO';

export interface Empresa {
  id: string;
  razao_social: string;
  nome_fantasia: string;
  cnpj: string;
  // Módulo pago Pedido de Venda (docs/38-PEDIDO-VENDEDOR.md §12) — sem ele, nada de aba Pedidos.
  pedidos_venda_habilitado?: boolean;
  // Trade (docs/120): desligado = empresa só de vendas, o app abre no modo vendas (lib/modoVendas.ts).
  trade_habilitado?: boolean;
  // Régua de XP (docs/88): recurso de plano + o que o promotor pode ver (modo prévia, pendente, liga).
  controle_xp_habilitado?: boolean;
  // vendedor: pontos do vendedor (docs/162) — DESLIGADO, PREVIA (só o gestor vê) ou LIGADO.
  xp?: { visivel_promotor: boolean; pendente_visivel_promotor: boolean; ranking_habilitado: boolean; vendedor?: EstadoPontosVendedor; vendedor_ranking?: boolean };
  // Comunicados do gestor (docs/155, COMUNICADOS): caixa, sino e confirmação antes do Início (docs/159).
  comunicados_habilitado?: boolean;
  // "Do trade na sua carteira" no Início do vendedor (docs/159, ALERTAS_TRADE_VENDEDOR).
  alertas_trade_vendedor?: boolean;
  // "Prioridades de hoje" no app do vendedor (docs/172 §2, CARTEIRA_PRIORIZADA).
  carteira_priorizada?: boolean;
  // "Minhas ações": etapas de plano de ação com o usuário (docs/172 §3, PLANO_ACAO_NO_APP).
  plano_acao_no_app?: boolean;
  // Faixa "Sua semana" em Minhas ações (docs/189 §3, PLANO_ACAO_SUA_SEMANA). Ausente = desligada.
  plano_acao_sua_semana?: boolean;
  // Planogramas (tarefa #603, PLANOGRAMA_HABILITADO): false = some a aba e o atalho da Agenda. Ausente = ligado.
  planograma_habilitado?: boolean;
  // Material de apoio (tarefa #604, MATERIAL_APOIO_HABILITADO): true = entrada no app. Ausente = desligado.
  material_apoio_habilitado?: boolean;
  ativo: boolean;
}

export interface Dispositivo {
  identificador: string;
  nome: string | null;
  ultimo_acesso_em: string;
}

export interface Usuario {
  id: string;
  nome: string;
  // docs/130: e-mail opcional; sem ele, a pessoa entra pelo `usuario` (`boamesa.joao`).
  email: string | null;
  usuario?: string | null;
  // Senha definida por outra pessoa: o app pede a troca antes das abas (docs/130 D4).
  senha_temporaria?: boolean;
  user_type: UserType;
  ativo: boolean;
  avatar_url: string | null;
  // Foto enviada pelo próprio usuário — rota autenticada, separada de avatar_url (texto livre
  // do admin web). Sempre nossa própria API, nunca um host externo — ver PerfilScreen.tsx.
  foto_url: string | null;
  empresa?: Empresa;
  dispositivo?: Dispositivo | null;
  // Permissões do perfil — o app decide o que mostrar por elas, ex.: aba "Pedidos" só com
  // pedidos_venda.criar ("modo Vendedor", docs/38-PEDIDO-VENDEDOR.md §4).
  perfil?: { id: string; nome: string; permissoes?: string[] } | null;
  // Termos/Política com versão vigente ainda não aceita (docs/58 §5.3) — vem no login e no
  // /auth/me. Não vazio = o app mostra a tela de aceite no lugar das abas.
  documentos_pendentes?: DocumentoPendente[];
}

export type TipoDocumentoLegal = 'TERMOS_USO' | 'POLITICA_PRIVACIDADE';

export interface DocumentoPendente {
  tipo: TipoDocumentoLegal;
  versao: string;
}

export interface PontoVenda {
  id: string;
  codigo_externo: string | null;
  razao_social: string;
  fantasia: string;
  // Nulas = loja sem localização (docs/124 §2.4): o check-in segue
  // CHECKIN_LOJA_SEM_COORDENADA (lib/api/parametros.ts › buscarCheckinSemCoordenada).
  latitude: number | null;
  longitude: number | null;
  // Coordenada veio do GPS de um check-in (modo CAPTURAR), não do cadastro. Ausente em cache antigo.
  coordenada_capturada_em?: string | null;
  // Localização confiável (docs/185): quando e por onde a coordenada foi conferida; nulo = não confirmada.
  coordenada_confirmada_em?: string | null;
  coordenada_confirmada_por?: 'CORRECAO' | 'ADMIN' | 'CHECKIN' | null;
  // Só no aparelho (docs/185 §2.3): check-in aceito com a correção na fila (LIBERA). A visita mede o
  // check-out pelo ponto mandado na correção, como a API, e não pelo ponto que o promotor disse estar errado.
  ponto_checkin_correcao?: { latitude: number; longitude: number } | null;
  endereco: string;
  numero: string | null;
  bairro: string | null;
  cidade: string;
  // UF (docs/78 §5) — ausente em cache antigo e null nas lojas que ainda não têm.
  uf?: string | null;
  cep: string | null;
  telefone: string | null;
  email: string | null;
  numero_checkouts: number | null;
  cnpj?: string | null;
  // Rota autenticada (Bearer), mesmo padrão de Usuario.foto_url — nunca a URL direta do disco.
  fachada_url: string | null;
  rede_loja: { id: string; descricao: string } | null;
  ramo_atividade: { id: string; descricao: string } | null;
  // Não expõe dado nenhum do contrato em si (isso continua só no admin web) — só esse booleano,
  // usado pra resolver a Ação de escopo CONTRATO (ver TipoRegistro.escopo_acao).
  tem_contrato_ativo: boolean;
  // Só título/tipo/vigência dos contratos vigentes (nunca metas nem valores) — lista da aba Dados
  // cadastrais. Ausente em cache antigo.
  contratos_ativos?: ContratoAtivo[];
  // Vendedores do ERP que atendem a loja (carteira, docs/73 §11.1) — só no detalhe (online). O
  // e-mail não vem pro promotor.
  vendedores?: VendedorDaLoja[];
  // Crédito do cliente vindo do ERP (docs/120) — só para quem emite pedido; null = ERP não mandou.
  credito?: { limite: number | null; disponivel: number | null; titulos_vencidos: number | null; titulos_vencidos_qtd?: number | null; atualizado_em: string } | null;
  // Bloqueio e cadastro comercial do ERP (docs/120 §4.2); só para quem emite pedido.
  comercial?: {
    bloqueado: boolean;
    motivo_bloqueio: string | null;
    filial_id: string | null;
    regiao_id: string | null;
    plano_pagamento_padrao_id: string | null;
    cobranca_padrao_id: string | null;
    planos_permitidos: string[];
  };
  // Cadastro do ERP para a aba Cadastro da ficha (docs/123 §2); null quando o ERP não manda,
  // ausente em cache antigo.
  tipo_pessoa?: 'F' | 'J' | null;
  inscricao_estadual?: string | null;
  complemento?: string | null;
  ponto_referencia?: string | null;
  email_nfe?: string | null;
  cliente_desde?: string | null;
  ultima_compra_em?: string | null;
  observacao_comercial?: string | null;
  contato_nome?: string | null;
  contato_telefone?: string | null;
  ativo: boolean;
}

export interface VendedorDaLoja {
  id: string;
  codigo_externo: string;
  nome: string;
  telefone: string | null;
  ativo: boolean;
  supervisor: { id: string; nome: string } | null;
}

export interface ContratoAtivo {
  id: string;
  // Código dos tipos de antes; null em tipo cadastrado pela empresa (chamado #32) — o nome vem em tipo_nome.
  tipo: 'COMODATO' | 'PONTO_EXTRA' | null;
  tipo_id?: string | null;
  tipo_nome?: string | null;
  // Contrato da rede inteira (vale para a loja por ser da rede).
  de_rede?: boolean;
  titulo: string | null;
  vigencia_fim: string | null;
}

export interface PaginatedMeta {
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
}

// Referência visual de layout de prateleira/expositor — ver docs/22-PLANOGRAMA.md. O promotor
// só consulta (nunca edita), por isso o mobile só lê estes tipos.
export interface PlanogramaBloco {
  id: string;
  posicao_inicio: number;
  largura: number;
  produto_auditoria: { id: string; descricao: string; imagem_url: string | null } | null;
}

export interface PlanogramaPrateleira {
  id: string;
  ordem: number;
  descricao: string | null;
  quantidade_blocos: number;
  blocos: PlanogramaBloco[];
}

export interface Planograma {
  id: string;
  descricao: string;
  // Exige Authorization: Bearer pra buscar (rota autenticada, não é um <Image> comum) — ver
  // lib/api/planogramas.ts.
  foto_capa_url: string | null;
  ativo: boolean;
  prateleiras: PlanogramaPrateleira[];
}

export type StatusVisita = 'ABERTA' | 'FINALIZADA' | 'CANCELADA';
// Sem EXPIRADA persistido de propósito — calculado na exibição (PENDENTE + prazo_fim no
// passado), mesmo padrão do admin web. Ver docs/07-ORDEM-DE-SERVICO.md.
// Os três últimos só existem quando a empresa exige aprovação pra ações do promotor sobre a
// própria agenda (Parametro AGENDA_REQUER_APROVACAO). Ver docs/13-AGENDA-MOBILE-E-AUTONOMIA.md.
export type StatusOrdemServico =
  | 'PENDENTE'
  | 'EM_ANDAMENTO'
  | 'CONCLUIDA'
  | 'CANCELADA'
  | 'AGUARDANDO_APROVACAO'
  | 'REAGENDAMENTO_SOLICITADO'
  | 'CANCELAMENTO_SOLICITADO';
// Origem de uma OrdemServico — AGENDA é a rotina fixa configurada pelo gestor (dia da semana ou
// data específica), ver docs/10-AGENDA-VISITA.md. O app não distingue visualmente por origem,
// só usa tipo/prioridade/horário, que valem pra qualquer uma.
export type OrigemOrdemServico = 'MANUAL' | 'CAMPANHA' | 'AGENDA' | 'CONTRATO' | 'DIRECIONAMENTO';
export type PrioridadeVisita = 'BAIXA' | 'MEDIA' | 'ALTA';

// Tag colorida da OS — ver docs/10-AGENDA-VISITA.md.
export interface TipoVisita {
  id: string;
  descricao: string;
  cor: string;
}

// Motivo de negócio do compromisso (ex. "Reposição", "Negociação") — eixo diferente do tipo de
// visita (que é a classificação visual). Ver docs/13-AGENDA-MOBILE-E-AUTONOMIA.md.
export interface ObjetivoVisita {
  id: string;
  descricao: string;
}

// Compromisso de visita — direcionado pelo gestor ou auto-agendado pelo próprio promotor ("+
// Compromisso" na Agenda) — aparece na aba "Agenda" e como badge na tela de check-in do PDV.
export interface OrdemServico {
  id: string;
  // Régua de XP (docs/88 §6): quanto a visita vale, congelado quando a OS nasceu.
  xp_previsto?: number | null;
  classe?: ClasseLoja | null;
  ponto_venda: { id: string; fantasia: string; endereco?: string; bairro?: string | null };
  usuario: { id: string; nome: string } | null;
  origem: OrigemOrdemServico;
  tipo_visita: TipoVisita | null;
  objetivo_visita: ObjetivoVisita | null;
  prioridade: PrioridadeVisita | null;
  // "HH:mm", só informativo — nunca vira janela rígida de prazo. Ver docs/10-AGENDA-VISITA.md.
  horario_previsto: string | null;
  // Posição da loja no dia da rota fixa (ROTEIRO_ORDEM = SEQUENCIA); nulo = sem posição.
  sequencia?: number | null;
  obrigatoria: boolean;
  prazo_inicio: string;
  prazo_fim: string;
  // Só presentes durante REAGENDAMENTO_SOLICITADO — o prazo oficial acima continua intacto até
  // o gestor decidir. Ver docs/13-AGENDA-MOBILE-E-AUTONOMIA.md.
  prazo_inicio_proposto: string | null;
  prazo_fim_proposto: string | null;
  status: StatusOrdemServico;
  observacao: string | null;
  // Preenchido só quando o gestor rejeitou a solicitação mais recente — ver
  // docs/13-AGENDA-MOBILE-E-AUTONOMIA.md.
  motivo_rejeicao: string | null;
  // Presente só em origem DIRECIONAMENTO — ver docs/25-DIRECIONAMENTO-ORDEM-SERVICO.md.
  direcionamento?: { id: string; descricao: string } | null;
  // Formulários exigidos por esta OS (de um Direcionamento, ou vinculados direto numa OS
  // manual avulsa) — aparecem na aba Ações da visita enquanto respondido_em for null e não
  // houver registro local pra aquele tipo_registro ainda. Ver
  // docs/25-DIRECIONAMENTO-ORDEM-SERVICO.md §6.
  formularios?: {
    tipo_registro: { id: string; descricao: string };
    obrigatorio: boolean;
    calcula_percentual_compliance: boolean;
    respondido_em: string | null;
  }[];
}
// Discriminador de vínculo a um recorte do catálogo mais amplo que um produto — mesmo enum de
// CampanhaItem no backend (TipoItemCampanha), reaproveitado aqui.
export type TipoVinculoRegistro = 'PRODUTO' | 'SECAO' | 'DEPARTAMENTO' | 'MARCA';
// FOTO = foto nomeada (docs/98): sem resposta em valores_campos, as fotos vão com o nome da pergunta.
export type TipoCampoRegistro = 'NUMERO' | 'TEXTO' | 'MOEDA' | 'MULTIPLA_ESCOLHA' | 'BOOLEANO' | 'DATA' | 'SORTIMENTO' | 'FOTO';

// Campo de formulário customizado de um TipoRegistro (ex.: "Quantidade" número, "Valor" R$
// pra um tipo "Ponto extra") — ver docs/01-MODELO-DE-DADOS.md#54-tipos-de-registro.
export interface CampoTipoRegistro {
  id: string;
  chave: string;
  rotulo: string;
  tipo_campo: TipoCampoRegistro;
  // Só preenchido quando tipo_campo = MULTIPLA_ESCOLHA.
  opcoes: string[] | null;
  obrigatorio: boolean;
  ordem: number;
  // Só tem efeito quando tipo_campo = DATA (docs/35-LIMITE-RETROATIVO-CAMPO-DATA.md) — `null` =
  // sem limite, aceita qualquer data passada (comportamento padrão, sempre foi assim).
  limite_dias_retroativos: number | null;
  // Campo condicional (docs/20-FORMULARIO-DINAMICO-CAMPANHA.md decisão 7) — `depende_de_chave` é
  // a `chave` de outro campo do mesmo tipo_registro (não um uuid), só aparece/é obrigatório
  // quando esse campo pai tiver o valor `depende_de_valor`.
  depende_de_chave: string | null;
  depende_de_valor: string | null;
  // Campo SORTIMENTO (docs/20-FORMULARIO-DINAMICO-CAMPANHA.md decisão 3) — o app só precisa
  // saber SE ausência vira ruptura confirmável; a lista de produtos em si vem de
  // lib/api/campoSortimento.ts (o backend resolve o resto — origem/recorte não importam aqui).
  confirmar_ruptura_ausentes: boolean;
  // Pergunta FOTO (docs/98): quantidade (null = sem limite), de onde pode vir além da câmera e a dica.
  foto_min?: number | null;
  foto_max?: number | null;
  foto_reaproveitar?: 'NAO' | 'VISITA' | 'HISTORICO';
  foto_dica?: string | null;
  // Checklist: PRESENTE (tudo marcado de saída) | CONFERIR (Tem / Não tem item a item) — docs/100.
  sortimento_modo?: 'PRESENTE' | 'CONFERIR';
  // true = o checklist segue a marca/departamento/seção escolhida no início do formulário
  // (docs/79). Opcional: cache antigo não tem.
  sortimento_segue_escolha?: boolean;
}

// Catálogo customizável por empresa do que o promotor pode registrar numa visita — substitui o
// antigo enum fixo FOTO/RUPTURA/OBSERVACAO. Toda empresa nasce com esses 3 como padrão, mas
// pode criar outros (ex.: "Ponto extra") com campos próprios.
// LOJA_REDE = só nas lojas/redes escolhidas no tipo (docs/40-ACAO-OBRIGATORIA-LOJA-REDE.md).
// LINHA_AUSENTE: onde o Mix do PDV não cobre o recorte do tipo (docs/80-MONITORAMENTO-LINHA-AUSENTE.md).
export type EscopoAcaoTipoRegistro = 'SEMPRE' | 'CAMPANHA' | 'CONTRATO' | 'LOJA_REDE' | 'LINHA_AUSENTE';
// MARCA = cada marca concorrente, com embalagem (docs/85).
export type GranularidadeResposta = 'LINHA' | 'PRODUTO' | 'MARCA';

export interface TipoRegistro {
  id: string;
  descricao: string;
  // Slug do Material Design Icons, sem prefixo "mdi-" — renderizado via
  // @expo/vector-icons/MaterialCommunityIcons, mesmo valor que o admin mostra via @mdi/font.
  icone: string | null;
  // Sequência de exibição escolhida pelo gestor no admin — a API já devolve nessa ordem
  // (GET /tipos-registro), mas o cache local (lib/db/tiposRegistroCache.ts) precisa reordenar
  // explicitamente por este campo na leitura, já que SQLite sem ORDER BY não garante preservar
  // a ordem de inserção.
  ordem: number;
  exige_foto: boolean;
  permite_vincular_catalogo: boolean;
  // Ação obrigatória — vira pendência na aba Ações da Visita em Andamento em vez de só uma
  // opção do Registro geral. escopo_acao/campanha_auditoria_uuid só importam quando
  // acao_obrigatoria é true — ver VisitaAndamentoScreen.tsx.
  acao_obrigatoria: boolean;
  escopo_acao: EscopoAcaoTipoRegistro | null;
  campanha_auditoria_uuid: string | null;
  // Escopo LOJA_REDE — loja OU rede do PDV basta; as duas vazias = todas as lojas. Opcional:
  // cache antigo (antes da doc 40) não tem esses campos.
  pontos_venda_uuids?: string[];
  redes_lojas_uuids?: string[];
  // Escopo CONTRATO por contrato/tipo específico (chamado #32); vazio = qualquer contrato vigente.
  contratos_uuids?: string[];
  tipos_contrato_uuids?: string[];
  // Escopo LINHA_AUSENTE (docs/80 §5.1) — recorte que não pode estar no Mix. A seção traz o
  // departamento dela (item DEPARTAMENTO do Mix cobre a seção). Opcional: cache antigo não tem.
  escopo_tipo_vinculo?: 'SECAO' | 'DEPARTAMENTO' | 'MARCA' | null;
  escopo_secao?: { id: string; descricao: string; departamento_uuid: string | null } | null;
  escopo_departamento?: { id: string; descricao: string } | null;
  escopo_marca?: { id: string; descricao: string } | null;
  // Filtro da Ação por ramo de atividade da loja (docs/80 §5.4) — vazio = todos os ramos.
  ramos_atividade_uuids?: string[];
  // "Para quem" (docs/145): perfis que recebem o formulário; vazio = todo mundo. `vale_para_mim`
  // vem resolvido pelo servidor para o usuário logado; false = sem Ação e fora do registro livre
  // (formulário pedido em OS continua abrindo). Ausente (servidor/cache antigo) = vale.
  perfis_uuids?: string[];
  vale_para_mim?: boolean;
  // "Obrigatório para" (chamado #91, docs/180): o servidor já resolve para quem pediu. true = este
  // formulário trava o fim da visita (onde a Ação vale, se for Ação). Ausente (servidor/cache antigo) = não.
  obrigatorio_para_mim?: boolean;
  // Intervalo entre cobranças da Ação, em dias (docs/80 §5.2) — 0/ausente = toda visita.
  intervalo_dias?: number;
  // Lista predefinida de produtos (granularidade PRODUTO) — com ela, as opções de vínculo são só
  // estes produtos, em qualquer loja. Opcional: cache antigo não tem o campo.
  produtos_predefinidos?: { id: string; descricao: string; codigo_barras: string | null; codigo_externo: string | null }[];
  // Lista guiada de "Cada produto": FIXA = produtos_predefinidos; MIX_LOJA = nossos produtos do
  // Mix de cada loja, checklist de presença (docs/85 §7). Opcional: cache antigo não tem.
  lista_produtos_origem?: 'FIXA' | 'MIX_LOJA';
  // Concorrentes por marca e embalagem (docs/85).
  marcas_predefinidas?: { id: string; descricao: string; a_aprovar: boolean }[];
  permite_marca_nova?: boolean;
  varias_embalagens?: boolean;
  // Granularidade da resposta (linha/seção vs. produto individual) — ver
  // docs/16-GRANULARIDADE-CHECKLIST-AUDITORIA.md §4. `null` = sem regra, vínculo livre (atual).
  // O backend continua sendo a autoridade final (StoreVisitaRegistroRequest); o app usa isto só
  // pra restringir "Vincular a" (RegistroFormModal.exigeProduto) — o checklist em grade que
  // também lia isto foi removido do mobile (22/09/2026, doc 16 §9 descontinuada nesse ponto).
  granularidade_padrao: GranularidadeResposta | null;
  // Promotor escolhe onde é o registro (marca/departamento/seção) antes das perguntas — docs/79.
  // Opcionais: cache antigo não tem.
  escolhe_marca?: boolean;
  escolhe_departamento?: boolean;
  escolhe_secao?: boolean;
  // docs/82: lista "Onde é" (o que a loja tem primeiro, ou só ele) e filtro de marca depois da seção.
  lista_recorte?: 'PRIMEIRO_DA_LOJA' | 'SO_DA_LOJA';
  filtra_marca?: boolean;
  // Botão "Produto em ruptura" no registro; ausente = ligado (API antiga).
  permite_ruptura?: boolean;
  // Área de foto livre no registro (docs/98); ausente = ligada (API antiga).
  permite_foto_livre?: boolean;
  // "Cada seção / linha" como lista guiada (docs/100): nível, origem e a lista fixa. Sem nível = livre.
  linha_nivel?: 'SECAO' | 'DEPARTAMENTO' | 'MARCA' | null;
  linha_origem?: 'MIX_LOJA' | 'FIXA';
  linhas_fixas?: { id: string; descricao: string }[] | null;
  // docs/103: CARDS = um card por linha na aba Ações; JANELA (ou ausente, API antiga) = um card que abre a lista.
  linha_exibicao?: 'JANELA' | 'CARDS';
  eh_ruptura: boolean;
  // Controla se o tipo aparece solto no dropdown de "criar registro" do promotor — decisão 8 de
  // docs/20-FORMULARIO-DINAMICO-CAMPANHA.md. `false` pra tipos nascidos dentro de uma campanha
  // (já aparecem via Ação obrigatória, não deveriam duplicar no dropdown geral). Ver
  // RegistroFormModal — a lista de tiposRegistro que chega até lá já deveria vir filtrada por
  // isso quando é o fluxo de "Registro geral" (não Ação/campanha).
  disponivel_registro_livre: boolean;
  campos: CampoTipoRegistro[];
  ativo: boolean;
}

export interface CatalogoItem {
  id: string;
  descricao: string;
  // Só nas seções: o departamento dela (agrupar e "departamento cobre a seção", docs/82). Opcional:
  // cache antigo não tem.
  departamento?: { id: string; descricao: string } | null;
}

export interface VisitaRegistro {
  id: string;
  produto_auditoria: { id: string; descricao: string } | null;
  tipo_registro: { id: string; descricao: string };
  tipo_vinculo: TipoVinculoRegistro | null;
  secao: CatalogoItem | null;
  departamento: CatalogoItem | null;
  marca: CatalogoItem | null;
  ruptura: boolean;
  observacao: string | null;
  // Valores dos campos customizados do tipo_registro, chaveados por CampoTipoRegistro.chave.
  valores_campos: Record<string, string> | null;
  // % de compliance (campos Sim/Não e Sortimento que "passaram") — só quando
  // tipo_registro.usa_pontuacao = true, ver docs/20-FORMULARIO-DINAMICO-CAMPANHA.md decisão 5.
  pontuacao: number | null;
  // N fotos (0..N) — ver docs/21-EVIDENCIA-EM-FOTOS.md. Rota autenticada, não é uma URL pública.
  imagens: { id: string; url: string }[];
  // Feedback (docs/28 §3) — total de comentários do registro, pra o link dizer "3 comentários"
  // sem abrir a conversa. Só vem em GET /visitas/{uuid}.
  comentarios_count?: number;
  // Soft — a linha continua existindo mesmo cancelada (rastro histórico). Ver
  // lib/api/parametros.ts::buscarCancelamentoRegistroPermitido.
  cancelado_em: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProdutoDisponivel {
  produto_uuid: string;
  descricao: string;
  imagem_url: string | null;
  // Opcional por padrão — ver App\Support\CodigoBarrasProduto no backend. Mostrado no modal de
  // detalhes do produto (VisitaAndamentoScreen › "Ver detalhes").
  codigo_barras: string | null;
  propriedade: string | null;
  // Gera aviso nomeado ao finalizar a visita se ficar sem registro — ver
  // docs/16-GRANULARIDADE-CHECKLIST-AUDITORIA.md §6.
  produto_chave: boolean;
  // Usado pra agrupar por linha/seção na grade de coleta (Fase 2) — ver
  // docs/16-GRANULARIDADE-CHECKLIST-AUDITORIA.md §9. null quando o produto não tem seção.
  secao_uuid: string | null;
  secao_descricao: string | null;
  campanha_uuid: string;
  campanha_descricao: string;
}

// PENDENTE/REJEITADO só quando o item foi criado por um promotor em modo REQUER_APROVACAO —
// null = não se aplica. Ver docs/14-SORTIMENTO-PONTO-VENDA.md §9.
export type StatusAprovacao = 'PENDENTE' | 'REJEITADO' | null;
// Os 3 níveis de autonomia do promotor sobre self-service (vincular ao sortimento / cadastrar
// produto novo), configurável por empresa. Ver docs/14-SORTIMENTO-PONTO-VENDA.md §9.
export type AutonomiaPromotor = 'DESABILITADO' | 'AUTONOMO' | 'REQUER_APROVACAO';

// Item do sortimento de um PDV — produto (ou seção/departamento/marca inteira) que essa loja
// compra. A aba "Mix" da visita só usa os itens tipo_item = PRODUTO; os demais níveis ainda não
// são resolvidos em produtos individuais no app. Ver docs/14-SORTIMENTO-PONTO-VENDA.md.
export interface SortimentoPontoVenda {
  id: string;
  tipo_item: TipoVinculoRegistro;
  produto: {
    id: string;
    descricao: string;
    imagem_url: string | null;
    codigo_barras: string | null;
    propriedade: string | null;
    produto_chave: boolean;
    secao_uuid: string | null;
    secao_descricao: string | null;
    departamento_uuid: string | null;
    departamento_descricao: string | null;
    // Escopo LINHA_AUSENTE por marca (docs/80). Opcional: cache antigo não tem.
    marca_uuid?: string | null;
  } | null;
  // Item cadastrado como recorte inteiro (tipo_item SECAO/DEPARTAMENTO/MARCA). A seção traz o
  // departamento dela — usado pelo escopo LINHA_AUSENTE (docs/80). Opcionais: cache antigo.
  secao?: { id: string; descricao: string; departamento_uuid?: string | null } | null;
  departamento?: { id: string; descricao: string } | null;
  marca?: { id: string; descricao: string } | null;
  // null = cadastrado pelo admin web; preenchido = adicionado pelo próprio promotor na visita.
  usuario: { id: string; nome: string } | null;
  status_aprovacao: StatusAprovacao;
}

// Produto do catálogo da empresa — usado no seletor "+ adicionar produto loja" (ver
// docs/14-SORTIMENTO-PONTO-VENDA.md §8/§9).
export interface ProdutoCatalogo {
  id: string;
  descricao: string;
  // Opcional por padrão; pode virar obrigatório/único no cadastro via os parâmetros da empresa
  // CODIGO_BARRAS_OBRIGATORIO/CODIGO_BARRAS_UNICO.
  codigo_barras: string | null;
  codigo_externo?: string | null;
  propriedade: string | null;
  ativo: boolean;
  status_aprovacao: StatusAprovacao;
  marca?: { id: string; descricao: string } | null;
  secao?: { id: string; descricao: string } | null;
  // Pedido de Venda (docs/38 §6) — null = sem preço configurado, não pode entrar em pedido.
  preco_tabela?: number | null;
  desconto_maximo_pct?: number | null;
  // Camada comercial (docs/120) — nulos/ausentes = sem restrição. Embalagens e estoque só vêm na
  // busca do pedido (`para_pedido=1`).
  multiplo_venda?: number | null;
  aceita_fracao?: boolean | null;
  embalagens?: EmbalagemProduto[];
  estoque_disponivel?: number | null;
  // Por filial (docs/120 §4.7): a linha da filial do pedido; sem ela, a de filial nula.
  por_filial?: ProdutoNaFilial[];
  // Preço por região nas 7 colunas (docs/120 §4.6); regiao_id nulo = tabela geral.
  precos?: PrecoRegiao[];
  // Comissão prevista (docs/163): % do ERP, só na busca do pedido com PEDIDO_VENDA_COMISSAO ligado.
  percentual_comissao?: number | null;
  // Selo NOVO (docs/193 §3): só vem com PRODUTO_NOVO_DIAS > 0 na empresa; ausente = sem selo.
  novo?: boolean;
}

export interface ProdutoNaFilial {
  filial_id: string | null;
  estoque_disponivel: number | null;
  estoque_atualizado_em: string | null;
  multiplo_venda: number | null;
  aceita_fracao: boolean | null;
  venda_bloqueada: boolean;
}

export interface PrecoRegiao {
  regiao_id: string | null;
  // Colunas 1 a 7; null = vazia (cai na 1).
  colunas: (number | null)[];
  desconto_maximo_pct: number | null;
  preco_minimo: number | null;
}

export interface EmbalagemProduto {
  codigo_barras: string;
  descricao: string | null;
  unidade: string | null;
  // Quantas unidades vêm nela.
  fator: number;
  padrao: boolean;
}

// Planos e cobranças para escolher no pedido (docs/120). `planos` da cobrança = os aceitos (vazio = qualquer).
export interface PlanoPagamento {
  id: string;
  codigo_externo: string;
  descricao: string;
  valor_minimo: number | null;
  prazo_medio_dias: number | null;
  // Coluna de preço (1 a 7) e filiais onde vale (vazio = todas). Ausentes na API anterior.
  coluna_preco?: number;
  tipo?: 'A_VISTA' | 'A_PRAZO' | 'BONIFICACAO';
  filiais?: string[];
}

export interface Cobranca {
  id: string;
  codigo_externo: string;
  descricao: string;
  valor_minimo: number | null;
  planos: string[];
  prazo_maximo_dias?: number | null;
  exige_credito?: boolean;
  bonificacao?: boolean;
  filial_id?: string | null;
}

// Cabeçalho do pedido (docs/121): de onde fatura e o tipo de venda.
export interface Filial {
  id: string;
  codigo_externo: string;
  nome: string;
  uf: string | null;
  aceita_venda_sem_estoque: boolean;
}

export interface TipoVenda {
  id: string;
  codigo_externo: string;
  descricao: string;
  natureza: 'VENDA' | 'BONIFICACAO' | 'TROCA';
  exige_autorizacao: boolean;
  padrao: boolean;
}

// Regras comerciais da empresa (docs/120 §6). O app só avisa; quem decide é o servidor.
export type ModoRegra = 'DESLIGADO' | 'AVISA' | 'IMPEDE';

export interface RegrasComerciais {
  cliente_bloqueado: ModoRegra;
  limite_credito: ModoRegra;
  valor_minimo: ModoRegra;
  estoque: ModoRegra;
  multiplo: ModoRegra;
  exige_plano: boolean;
  mostrar_estoque: boolean;
}

// Pedido de Venda digitado pelo vendedor (docs/38-PEDIDO-VENDEDOR.md) — espelha
// PedidoVendaResource da API. Diferente de `pedidos-loja` (somente leitura, espelho do ERP).
export type StatusPedidoVenda = 'RASCUNHO' | 'PENDENTE_AUTORIZACAO' | 'APROVADO' | 'CONCLUIDO' | 'CANCELADO';

export interface PedidoVendaItem {
  id: string;
  produto: {
    id: string;
    descricao: string;
    codigo_barras: string | null;
    codigo_externo: string | null;
    imagem_url: string | null;
  } | null;
  quantidade: number;
  preco_tabela: number;
  desconto_maximo_pct: number | null;
  preco_minimo: number;
  preco: number;
  desconto_pct: number;
  subtotal: number;
  requer_autorizacao: boolean;
  // Embalagem escolhida (docs/120). Quantidade é sempre em unidade.
  codigo_barras_embalagem?: string | null;
  fator_embalagem?: number | null;
  // Quanto o ERP cortou (docs/141, docs/152). null/ausente = o ERP não informou (não é "sem corte").
  quantidade_cortada?: number | null;
  // Campanhas de venda e saldo flex (docs/153 §3.6, docs/160). Ausentes na API anterior.
  // Linha de brinde: o servidor gera (preço 0, bonificação); o app não manda nem edita.
  brinde?: boolean;
  // `preco` já vem reduzido pela campanha; o que o vendedor digitou fica em `preco_informado`.
  campanha?: CampanhaDoItem | null;
  // Abaixo do mínimo, mas o saldo flex cobriu no envio (não pediu autorização).
  coberto_flex?: boolean;
}

export interface CampanhaDoItem {
  id: string | null;
  nome: string | null;
  tipo: 'PROGRESSIVO' | 'BRINDE' | null;
  desconto_pct: number | null;
  preco_campanha: number | null;
  preco_informado: number | null;
  motivo: string | null;
}

// GET /pedidos-venda/{uuid}/acompanhamento (docs/141 §5): faltas/cortes por item e críticas do ERP.
export type SituacaoItemErp = 'SEM_RETORNO' | 'CORTADO' | 'CORTE_PARCIAL' | 'FATURADO' | 'ATENDIDO';
export type NivelCriticaErp = 'INFO' | 'ALERTA' | 'ERRO';

export interface ItemAcompanhamentoErp {
  id: string;
  produto_id: string | null;
  codigo_externo_produto: string | null;
  descricao: string | null;
  preco: number;
  quantidade_pedida: number;
  quantidade_atendida: number | null;
  quantidade_faturada: number | null;
  quantidade_cortada: number | null;
  situacao: SituacaoItemErp;
  motivo: string | null;
  motivo_codigo: string | null;
  // Só para quem vê faturamento (Faturamento::podeVer); a tela não conta com eles.
  numero_nf: string | null;
  data_nf: string | null;
  atualizado_em: string | null;
}

export interface CriticaErp {
  id: string;
  nivel: NivelCriticaErp;
  codigo: string | null;
  mensagem: string;
  item: { id: string; produto_id: string | null; descricao: string | null } | null;
  origem: 'ERP' | 'RETORNO';
  ocorreu_em: string | null;
}

export interface AcompanhamentoErpPedido {
  pedido_venda_id: string;
  status_integracao: string | null;
  numero_pedido_erp: string | null;
  posicao_erp: string | null;
  posicao_erp_em: string | null;
  tem_retorno_itens: boolean;
  resumo: {
    itens: number;
    itens_com_corte: number;
    valor_pedido: number;
    valor_cortado: number;
    criticas: number;
    criticas_erro: number;
    criticas_alerta: number;
  };
  itens: ItemAcompanhamentoErp[];
  criticas: CriticaErp[];
}

export interface PedidoVendaHistorico {
  id: string;
  acao: string;
  descricao: string;
  motivo: string | null;
  usuario: { id: string; nome: string } | null;
  // Ex.: MENSAGEM_ERP traz { tipo: 'INFO' | 'ALERTA' | 'ERRO' } (docs/118); duplicação traz as mudanças.
  snapshot?: Record<string, unknown> | null;
  created_at: string;
}

// docs/118 — situação do pedido na fila do ERP (null = fora da fila).
export type SituacaoErpPedidoVenda = 'AGUARDANDO' | 'RECEBIDO' | 'IMPORTADO' | 'ERRO' | 'CANCELADO_NO_ERP';

export interface PedidoVendaErp {
  situacao: SituacaoErpPedidoVenda | null;
  numero_pedido: string | null;
  mensagem: string | null;
  posicao: string | null;
  posicao_em?: string | null;
  atualizado_em?: string | null;
  // Pedido do ERP que nasceu deste: previsão e entrega (NF/faturamento só pra quem tem permissão).
  pedido: { numero_nf?: string; status_faturamento?: string; faturado_em?: string; data_previsao_entrega?: string; entregue_em?: string } | null;
}

export interface PedidoVenda {
  id: string;
  // Número na empresa (docs/124 §2.9), dado na entrada na fila do ERP; ausente na API anterior.
  numero?: number | null;
  status: StatusPedidoVenda;
  // Orçamento (docs/136): RASCUNHO marcado, com validade (AAAA-MM-DD); nunca vai ao ERP.
  orcamento?: boolean;
  orcamento_validade?: string | null;
  orcamento_vencido?: boolean | null;
  // Opcional: API anterior ao docs/118 não manda.
  erp?: PedidoVendaErp;
  ponto_venda?: { id: string; fantasia: string; razao_social: string | null; cnpj: string | null } | null;
  vendedor?: { id: string; nome: string } | null;
  // Camada comercial (docs/120); null quando a empresa não usa.
  plano_pagamento?: { id: string; descricao: string } | null;
  cobranca?: { id: string; descricao: string } | null;
  // Cabeçalho (docs/121). Ausentes na API anterior.
  filial?: { id: string; nome: string } | null;
  tipo_venda?: { id: string; descricao: string; natureza: TipoVenda['natureza'] } | null;
  numero_pedido_cliente?: string | null;
  previsao_entrega?: string | null;
  observacao_entrega?: string | null;
  visita_id?: string | null;
  observacao: string | null;
  total: number | null;
  total_itens: number | null;
  requer_autorizacao: boolean | null;
  itens: PedidoVendaItem[] | null;
  // O que o pedido lançou no saldo flex e não foi estornado (docs/153 §2.4); null = nada.
  flex_valor?: number | null;
  historico?: PedidoVendaHistorico[];
  concluido_em: string | null;
  created_at: string;
  updated_at: string;
}

export interface Visita {
  id: string;
  ponto_venda?: { id: string; razao_social: string; fantasia: string };
  usuario?: { id: string; nome: string };
  // Só vem preenchido quando havia exatamente uma campanha ativa/vigente no momento do
  // check-in (ver VisitaController::resolverCampanhaUnica) — com zero ou mais de uma, null.
  campanha?: { id: string; descricao: string } | null;
  // Presente só quando a visita nasceu de uma OrdemServico direcionada — null pra visita
  // espontânea, que continua sendo o caso comum.
  ordem_servico?: { id: string } | null;
  status: StatusVisita;
  inicio_data: string;
  inicio_latitude: number;
  inicio_longitude: number;
  inicio_distancia_metros: number;
  fim_data: string | null;
  fim_latitude: number | null;
  fim_longitude: number | null;
  fim_distancia_metros: number | null;
  // PROMOTOR, ADMIN, SAIDA_DETECTADA ou AUTOMATICO (docs/92) — null enquanto aberta.
  checkout_tipo?: 'PROMOTOR' | 'ADMIN' | 'SAIDA_DETECTADA' | 'AUTOMATICO' | null;
  registros?: VisitaRegistro[];
  // Só presente quando a API usa withCount('registros') (ver VisitaController::index) — hoje
  // é o caso de GET /visitas (lista), mas não de GET /visitas/{uuid} (que já carrega
  // `registros` inteiro, tornando a contagem redundante).
  registros_count?: number;
  created_at: string;
  updated_at: string;
}

// "Ainda está lá?" (docs/83) — acompanhamento aberto da loja, da carga do detalhe do PDV.
export type RespostaAcompanhamento = 'CONTINUA' | 'ACABOU' | 'NAO_CONSEGUI_VER';

export interface AcompanhamentoAberto {
  id: string;
  tipo_registro: { id: string; descricao: string };
  /** AAAA-MM-DD: a partir de quando volta a aparecer. */
  proxima_verificacao_em: string | null;
  ultima_resposta_em: string | null;
  expira_em: string | null;
  rotulo_continua: string;
  rotulo_acabou: string;
  ao_continuar: 'CONFIRMA' | 'FORMULARIO_PREENCHIDO' | 'FORMULARIO_CEGO';
  formulario_acabou: { id: string; descricao: string } | null;
  origem: {
    id: string | null;
    criado_em: string | null;
    usuario_nome: string | null;
    miniatura_url: string | null;
    produto: { id: string; descricao: string } | null;
    tipo_vinculo: TipoVinculoRegistro | null;
    secao_uuid: string | null;
    departamento_uuid: string | null;
    marca_uuid: string | null;
    vinculo_descricao: string | null;
    /** Vazio no modo cego. */
    resumo: { rotulo: string; valor: string }[];
    /** Só no modo "preenchido": a última coleta, pra abrir o formulário com ela. */
    valores_campos: Record<string, string> | null;
  };
}

// ---- Régua de XP (docs/88 §12) ----

export interface ClasseLoja {
  nome: string;
  icone: string | null;
  cor: string | null;
}

export interface VisitaDoDiaXp {
  ordem_servico_id: string;
  visita_id: string | null;
  loja: string | null;
  horario: string | null;
  quando: string | null;
  classe: ClasseLoja | null;
  possivel: number;
  ganho: number | null;
  feita: boolean;
}

export interface IniciativaXp {
  descricao: string;
  loja: string | null;
  pontos: number;
  situacao: 'ok' | 'pendente';
}

export interface PosicaoLiga {
  posicao: number;
  participantes: number;
  faltam_para_subir: number | null;
  nome_acima: string | null;
}

export interface PontuacaoHoje {
  dia: string;
  total: number;
  plano: number;
  possivel: number;
  iniciativa: number;
  pendente: number | null;
  ofensiva: number;
  liga: PosicaoLiga | null;
  visitas: VisitaDoDiaXp[];
  iniciativas: IniciativaXp[];
  dica: string | null;
}

export interface Conquista {
  chave: string;
  titulo: string;
  descricao: string;
  conquistada: boolean;
  progresso: number;
  meta: number;
}

export interface PontuacaoSemana {
  semana_inicio: string;
  total: number;
  dias: { dia: string; xp: number; possivel: number; hoje: boolean }[];
  aproveitamento: number | null;
  aproveitamento_semana_passada: number | null;
  ofensiva: number;
  liga: PosicaoLiga | null;
  conquistas: Conquista[];
}

export interface ParteXp {
  parte: string;
  rotulo: string;
  ganho: number;
  maximo: number;
  pendente: number;
  explicacao: string;
}

export interface PontuacaoVisita {
  visita_id: string;
  loja: string | null;
  quando: string | null;
  dia: string | null;
  classe: ClasseLoja | null;
  possivel: number;
  total: number;
  faltou: number;
  completa: boolean;
  partes: ParteXp[];
  iniciativas: { registro_id: number; descricao: string; pontos: number; situacao: string }[];
  ajustes: { pontos: number; motivo: string | null; por: string | null; em: string }[];
  fora_da_agenda: boolean;
}

export interface RankingEquipe {
  periodo?: 'semana' | 'mes';
  semana_inicio: string;
  fechada: boolean;
  fecha_em: string | null;
  grupo: string;
  minimo_visitas: number;
  participantes: number;
  linhas: { posicao: number; nome: string; xp: number; eu: boolean; foto_url?: string | null }[];
  escondidos: number;
  eu: { posicao: number; xp: number; plano: number; iniciativa: number; aproveitamento: number | null } | null;
  alvo: { nome: string; faltam: number; de: number; ate: number } | null;
}

// Não venda (docs/120): o vendedor passou no cliente e não vendeu — motivo do catálogo da empresa.
export interface MotivoNaoCompra {
  id: string;
  descricao: string;
  ativo: boolean;
}

export interface NaoVenda {
  id: string;
  uuid_aparelho: string | null;
  ponto_venda?: { id: string; fantasia: string };
  motivo?: { id: string; descricao: string };
  observacao: string | null;
  registrado_em: string | null;
}

// Pontos do vendedor (docs/162) — App\Support\Xp\Vendedor\PainelVendedorXp.
export interface DesafioVendedor {
  id: string;
  titulo: string;
  tipo: 'POSITIVAR_PRODUTO' | 'POSITIVAR_CLIENTES' | 'REATIVAR_CLIENTES';
  produto: string | null;
  meta: number;
  feito: number;
  concluido: boolean;
  pontos: number;
  premio: string | null;
  inicio: string;
  fim: string;
  prazo: string;
  /** Só no bloco da visita: os pedidos desta visita aumentaram o progresso. */
  contou?: boolean;
}

export interface PosicaoLigaVendedor {
  posicao: number;
  participantes: number;
  faltam_para_subir: number | null;
  nome_acima: string | null;
}

export type SituacaoVisitaHoje = 'PEDIDO' | 'VISITADA' | 'EM_VISITA' | 'A_VISITAR';

/** Uma linha de "Visitas de hoje" (docs/205): um cliente da rota ou visitado hoje. */
export interface VisitaHojeVendedor {
  ponto_venda_id: string | null;
  loja: string | null;
  situacao: SituacaoVisitaHoje;
  /** Hora do pedido (PEDIDO), do check-in (VISITADA/EM_VISITA) ou a prevista (A_VISITAR). */
  hora: string | null;
  pontos: number;
  pedidos: number;
}

export interface PontuacaoVendedor {
  estado: EstadoPontosVendedor;
  hoje: string;
  totais: { hoje: number; semana: number; mes: number };
  liga: { semana: PosicaoLigaVendedor | null; mes: PosicaoLigaVendedor | null } | null;
  desafios: DesafioVendedor[];
  regras: { chave: string; nome: string; sub: string; pontos: number; por_produto: boolean }[];
  pedidos_hoje: { pedido_id: string; loja: string | null; hora: string; pontos: number; aguarda_faturar: boolean }[];
  /**
   * "Visitas de hoje" (docs/205, XP_VENDEDOR_VISITAS_HOJE): null/ausente = parâmetro desligado (ou
   * API antiga), a tela mostra só "Pedidos de hoje".
   */
  visitas_hoje?: VisitaHojeVendedor[] | null;
  dica: string | null;
}

export interface RankingVendedor {
  periodo: 'semana' | 'mes';
  inicio: string;
  fecha_em: string;
  grupo: string;
  participantes: number;
  linhas: { posicao: number; nome: string; pontos: number; eu: boolean; foto_url: string | null }[];
  escondidos: number;
  eu: { posicao: number; pontos: number } | null;
  alvo: { nome: string; faltam: number } | null;
}

export type SituacaoPontoVisita = 'ok' | 'aguarda' | 'cortado' | 'nao_se_aplica' | 'desligado' | 'sem_pedido';

export interface PontosDaVisitaVendedor {
  estado: EstadoPontosVendedor;
  com_pedido: boolean;
  total: number;
  linhas: { chave: string; rotulo: string; pontos: number; situacao: SituacaoPontoVisita }[];
  desafio: DesafioVendedor | null;
}
