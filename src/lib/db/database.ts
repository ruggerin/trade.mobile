import * as SQLite from 'expo-sqlite';

/**
 * SQLite local com duas responsabilidades bem separadas:
 *
 * 1. Cache de LEITURA (`parametros`, `pontos_venda`, `produtos_disponiveis`, `tipos_registro`,
 *    `ordens_servico`) — dado de referência que o promotor precisa mesmo sem internet.
 *    Estratégia "rede primeiro, cache como fallback": cada função de `lib/api/*.ts` tenta a API
 *    normalmente; se der certo, guarda o resultado aqui (best-effort, nunca trava a tela) e
 *    devolve; se falhar por problema de rede (sem resposta — timeout, sem sinal), lê daqui em
 *    vez de propagar o erro. Erro de servidor (4xx/5xx com resposta) não cai pro cache — isso
 *    esconderia um problema real atrás de dado desatualizado. Cada linha guarda o JSON do
 *    recurso inteiro (`dados`) em vez de uma coluna por campo — não tem consulta SQL complexa
 *    aqui, então espelhar campo por campo só custaria manutenção sem ganhar nada.
 *
 * 2. Fila de ENVIO (`fila_visitas`, `fila_registros`) — check-in, registros (foto/ruptura/
 *    observação) e checkout coletados em campo, ainda não confirmados pelo servidor. Ver
 *    `lib/sync/filaEnvio.ts` e docs/04-APP-MOBILE.md "Fila offline de envio". **Nunca** entra em
 *    `limparCacheLocal` — são dados que o promotor coletou de verdade, apagar isso por causa de
 *    logout/sessão revogada seria perda de trabalho de campo (ver comentário na função abaixo).
 *    Cada linha carrega `usuario_id`: aparelho pode ser compartilhado entre promotores (trava de
 *    1 sessão por vez, ver docs/02-API-BACKEND.md), então tudo que lê/sincroniza a fila filtra
 *    pelo usuário logado agora — a fila de quem usou o aparelho antes fica intacta e invisível
 *    até esse promotor logar de novo, nunca é apagada nem sincronizada por engano em nome de
 *    outra pessoa.
 */

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

/**
 * Fila única de ESCRITAS no SQLite. O expo-sqlite tem UMA conexão e `withTransactionAsync` não
 * isola nada: qualquer instrução que outra parte do app dispare enquanto uma transação está aberta
 * entra NA MESMA transação — e some se ela der ROLLBACK. Era isso que fazia a visita recém-criada
 * (INSERT na fila) desaparecer sem ninguém apagar: o cache de leitura (pontos de venda, ordens de
 * serviço, parâmetros…) gravava em transação ao mesmo tempo, falhava e o rollback levava junto o
 * INSERT da visita. Agora toda transação de cache e toda escrita da fila passam por aqui, uma de
 * cada vez.
 */
let filaDeEscritas: Promise<unknown> = Promise.resolve();

export function serializarDb<T>(fn: () => Promise<T>): Promise<T> {
  const execucao = filaDeEscritas.then(fn);
  filaDeEscritas = execucao.catch(() => undefined);
  return execucao;
}

/** Transação de cache que nunca se mistura com outra escrita (ver serializarDb). */
export function comTransacao(db: SQLite.SQLiteDatabase, fn: () => Promise<void>): Promise<void> {
  return serializarDb(() => db.withTransactionAsync(fn));
}

/** Escrita avulsa (INSERT/UPDATE/DELETE) na mesma fila das transações — usada pela fila de envio. */
export function escrever(sql: string, params: SQLite.SQLiteBindParams = []): Promise<SQLite.SQLiteRunResult> {
  return serializarDb(async () => (await getDatabase()).runAsync(sql, params));
}

export function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = abrirEMigrar();
  }
  return dbPromise;
}

async function abrirEMigrar(): Promise<SQLite.SQLiteDatabase> {
  const db = await SQLite.openDatabaseAsync('pdv-app-cache.db');

  await db.execAsync(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS usuario_sessao (
      id INTEGER PRIMARY KEY NOT NULL,
      json TEXT NOT NULL,
      atualizado_em TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS parametros (
      chave TEXT PRIMARY KEY NOT NULL,
      valor TEXT NOT NULL,
      ativo INTEGER NOT NULL DEFAULT 1,
      atualizado_em TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pontos_venda (
      id TEXT PRIMARY KEY NOT NULL,
      dados TEXT NOT NULL,
      atualizado_em TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS produtos_disponiveis (
      ponto_venda_id TEXT NOT NULL,
      produto_uuid TEXT NOT NULL,
      dados TEXT NOT NULL,
      atualizado_em TEXT NOT NULL,
      PRIMARY KEY (ponto_venda_id, produto_uuid)
    );

    -- Sortimento do PDV (produtos que a loja compra, ver docs/14-SORTIMENTO-PONTO-VENDA.md) —
    -- mesmo padrão de cache de produtos_disponiveis, só que a fonte é o cadastro de sortimento
    -- em vez da resolução por campanha.
    -- Último registro de cada formulário com intervalo, por loja (docs/80 §5.2) — vem junto do
    -- detalhe do PDV (lib/api/sortimentoPontoVenda.ts) e decide offline se a Ação já voltou.
    CREATE TABLE IF NOT EXISTS ultimos_registros_pdv (
      ponto_venda_id TEXT PRIMARY KEY NOT NULL,
      dados TEXT NOT NULL,
      atualizado_em TEXT NOT NULL
    );

    -- "Ainda está lá?" (docs/83): acompanhamentos abertos da loja, da carga do detalhe do PDV.
    CREATE TABLE IF NOT EXISTS acompanhamentos_pdv (
      ponto_venda_id TEXT PRIMARY KEY NOT NULL,
      dados TEXT NOT NULL,
      atualizado_em TEXT NOT NULL
    );

    -- Respostas ao "ainda está lá?" esperando envio (docs/83 §5.4). id = idempotency_key. Saem
    -- depois dos registros da visita (podem apontar pro registro do formulário) e antes do checkout.
    CREATE TABLE IF NOT EXISTS fila_acompanhamentos (
      id TEXT PRIMARY KEY NOT NULL,
      visita_local_id TEXT NOT NULL,
      acompanhamento_uuid TEXT NOT NULL,
      resposta TEXT NOT NULL,
      registro_local_id TEXT,
      status TEXT NOT NULL,
      erro TEXT,
      criado_em TEXT NOT NULL,
      atualizado_em TEXT NOT NULL
    );

    -- Respostas da aba Pendências (docs/186) esperando envio. id = uuid do envio (idempotente). Saem
    -- depois do check-in aceito (precisam do uuid da visita no servidor) e antes do checkout.
    CREATE TABLE IF NOT EXISTS fila_conferencias_alerta (
      id TEXT PRIMARY KEY NOT NULL,
      visita_local_id TEXT NOT NULL,
      registro_uuid TEXT NOT NULL,
      resposta TEXT NOT NULL,
      pedido TEXT,
      status TEXT NOT NULL,
      erro TEXT,
      criado_em TEXT NOT NULL,
      atualizado_em TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sortimento_ponto_venda (
      ponto_venda_id TEXT NOT NULL,
      item_uuid TEXT NOT NULL,
      dados TEXT NOT NULL,
      atualizado_em TEXT NOT NULL,
      PRIMARY KEY (ponto_venda_id, item_uuid)
    );

    CREATE TABLE IF NOT EXISTS tipos_registro (
      id TEXT PRIMARY KEY NOT NULL,
      dados TEXT NOT NULL,
      atualizado_em TEXT NOT NULL
    );

    -- Checklist já resolvido de um campo SORTIMENTO pra um PDV (ver lib/api/campoSortimento.ts)
    -- — docs/26-MELHORIAS-PRODUTIVIDADE-PROMOTOR.md §6 item 12: antes esse campo dependia sempre
    -- de rede ("sem cache local"), o que quebrava a promessa de offline-first bem no meio do
    -- formulário se o promotor estivesse sem sinal dentro da loja. Chave composta (campo × PDV)
    -- porque o mesmo campo resolve produtos diferentes conforme o PDV (sortimento real da loja).
    CREATE TABLE IF NOT EXISTS sortimento_campo_cache (
      campo_uuid TEXT NOT NULL,
      ponto_venda_id TEXT NOT NULL,
      dados TEXT NOT NULL,
      atualizado_em TEXT NOT NULL,
      PRIMARY KEY (campo_uuid, ponto_venda_id)
    );

    CREATE TABLE IF NOT EXISTS ordens_servico (
      id TEXT PRIMARY KEY NOT NULL,
      dados TEXT NOT NULL,
      atualizado_em TEXT NOT NULL
    );

    -- Detalhe da OS da visita em andamento (formulários do Direcionamento). Separado de
    -- ordens_servico porque aquela guarda só as PENDENTES e é substituída inteira a cada lista —
    -- depois do check-in a OS vira EM_ANDAMENTO e sumiria de lá no meio da visita.
    CREATE TABLE IF NOT EXISTS ordem_servico_detalhe (
      id TEXT PRIMARY KEY NOT NULL,
      dados TEXT NOT NULL,
      atualizado_em TEXT NOT NULL
    );

    -- Últimas visitas do próprio promotor já confirmadas pelo servidor (HistoricoScreen) — só
    -- pra continuar dando pra ver o que já foi feito enquanto offline; a fila de envio
    -- (fila_visitas) é quem cobre o que ainda não foi confirmado.
    CREATE TABLE IF NOT EXISTS visitas_historico (
      id TEXT PRIMARY KEY NOT NULL,
      dados TEXT NOT NULL,
      atualizado_em TEXT NOT NULL
    );

    -- Seções/departamentos/marcas do catálogo — só usados pelo seletor opcional "Vincular a" do
    -- formulário de registro (TipoRegistro.permite_vincular_catalogo). Uma tabela genérica com
    -- a coluna tipo discriminando os 3 (em vez de 3 tabelas quase idênticas) porque são
    -- exatamente o mesmo formato (id, descricao) e nunca precisam ser consultados juntos.
    CREATE TABLE IF NOT EXISTS catalogo_auditoria (
      tipo TEXT NOT NULL,
      id TEXT NOT NULL,
      dados TEXT NOT NULL,
      atualizado_em TEXT NOT NULL,
      PRIMARY KEY (tipo, id)
    );

    -- Fila de envio (offline-first de verdade — ver lib/filaEnvio.ts e docs/04-APP-MOBILE.md
    -- "Fila offline de envio"). Diferente das tabelas acima (cache de LEITURA, best-effort),
    -- estas duas são a fonte da verdade enquanto a visita não terminou de sincronizar: check-in,
    -- registros e checkout nascem aqui, nunca direto na API.
    --
    -- 'id' é um uuid gerado no aparelho (expo-crypto) no instante do check-in — existe *antes*
    -- do servidor conhecer essa visita. 'servidor_id' só é preenchido depois que o POST
    -- /visitas é aceito. status:
    --   RASCUNHO         check-in ainda não foi tentado, ou tentou e caiu por falta de rede
    --   CHECKIN_ENVIADO  servidor aceitou o check-in (servidor_id preenchido)
    --   FINALIZADA_LOCAL promotor tocou "finalizar" localmente; falta confirmar o checkout
    --   SINCRONIZADA     check-in + checkout confirmados pelo servidor — linha é apagada em
    --                    seguida (o dado definitivo já mora no servidor, ver
    --                    filaVisitas.excluirVisitaLocal), nunca fica "SINCRONIZADA" visível
    --   REJEITADA        servidor recusou o check-in (ex.: fora do raio) — estado terminal,
    --                    promotor precisa ver isso e descartar (ver HistoricoScreen)
    CREATE TABLE IF NOT EXISTS fila_visitas (
      id TEXT PRIMARY KEY NOT NULL,
      usuario_id TEXT NOT NULL,
      servidor_id TEXT,
      status TEXT NOT NULL,
      ponto_venda_id TEXT NOT NULL,
      ponto_venda_json TEXT NOT NULL,
      ordem_servico_id TEXT,
      latitude_inicio REAL NOT NULL,
      longitude_inicio REAL NOT NULL,
      inicio_em TEXT NOT NULL,
      latitude_fim REAL,
      longitude_fim REAL,
      fim_em TEXT,
      erro TEXT,
      criado_em TEXT NOT NULL,
      atualizado_em TEXT NOT NULL
    );

    -- Um registro (foto/ruptura/observação) criado durante uma visita que ainda está em
    -- fila_visitas. 'imagens_locais_json' é um array JSON de cópias persistentes dos arquivos
    -- (expo-file-system) — nunca a uri transitória do image picker, que o SO pode limpar antes
    -- da fila conseguir enviar num dia inteiro sem sinal. 'imagem_local_path' é a coluna antiga
    -- (1 foto só), mantida sem uso em INSERTs novos — só como fallback de leitura pra uma linha
    -- que já estava na fila (não sincronizada ainda) no momento em que o app atualizou pra N
    -- fotos, ver paraRegistroLocal em filaRegistros.ts. status: PENDENTE → ENVIADO | ERRO |
    -- DESCARTADO (DESCARTADO só acontece quando a visita-mãe é REJEITADA, ver filaEnvio.ts).
    CREATE TABLE IF NOT EXISTS fila_registros (
      id TEXT PRIMARY KEY NOT NULL,
      visita_local_id TEXT NOT NULL,
      status TEXT NOT NULL,
      -- uuid do registro no servidor, preenchido só depois que ENVIADO é confirmado — precisa
      -- dele pra poder cancelar um registro que já sincronizou mas a visita ainda está em
      -- andamento (ver lib/visitaLocal.ts::cancelarRegistroVisitaLocal).
      servidor_id TEXT,
      tipo_registro_uuid TEXT NOT NULL,
      produto_auditoria_uuid TEXT,
      produto_descricao TEXT,
      tipo_vinculo TEXT,
      secao_uuid TEXT,
      departamento_uuid TEXT,
      marca_uuid TEXT,
      vinculo_descricao TEXT,
      valores_campos_json TEXT,
      ruptura INTEGER,
      observacao TEXT,
      momento TEXT,
      imagem_local_path TEXT,
      erro TEXT,
      criado_em TEXT NOT NULL,
      atualizado_em TEXT NOT NULL
    );

    -- Rascunho da coleta guiada (formulário com lista predefinida de produtos) — o promotor
    -- preenche produto por produto e só no "Salvar" final tudo entra em fila_registros. Uma linha
    -- por visita × formulário, produtos num JSON. Ver lib/db/rascunhosColeta.ts.
    CREATE TABLE IF NOT EXISTS rascunhos_coleta (
      visita_local_id TEXT NOT NULL,
      tipo_registro_uuid TEXT NOT NULL,
      dados_json TEXT NOT NULL,
      atualizado_em TEXT NOT NULL,
      PRIMARY KEY (visita_local_id, tipo_registro_uuid)
    );

    -- Separação da visita do vendedor (docs/187): o "+" da aba Mix junta aqui, por visita local, o
    -- que entra no pedido da visita quando ele for aberto. Ver lib/db/separacaoVisita.ts.
    CREATE TABLE IF NOT EXISTS separacao_visita (
      visita_local_id TEXT PRIMARY KEY NOT NULL,
      dados_json TEXT NOT NULL,
      atualizado_em TEXT NOT NULL
    );

    -- Rascunho de formulário comum (docs/99): o promotor começa, sai e volta pra terminar. Um por
    -- formulário + recorte/produto (chave). Ver lib/db/rascunhosRegistro.ts.
    CREATE TABLE IF NOT EXISTS rascunhos_registro (
      id TEXT PRIMARY KEY NOT NULL,
      visita_local_id TEXT NOT NULL,
      tipo_registro_uuid TEXT NOT NULL,
      descricao TEXT NOT NULL,
      chave TEXT NOT NULL,
      dados_json TEXT NOT NULL,
      atualizado_em TEXT NOT NULL
    );

    -- Posições do GPS ainda não enviadas (docs/101) — sobem em lote quando a internet volta.
    -- Ver lib/db/filaLocalizacoes.ts.
    CREATE TABLE IF NOT EXISTS fila_localizacoes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      capturado_em TEXT NOT NULL,
      simulada INTEGER NOT NULL DEFAULT 0,
      -- Bateria do aparelho (docs/94) — só na leitura mais recente de cada pacote, e só com
      -- RASTREAMENTO_BATERIA ligado.
      bateria_nivel INTEGER,
      bateria_carregando INTEGER,
      bateria_economia INTEGER
    );

    -- Mudanças da situação do rastreamento (GPS desligado, sem permissão...) com o horário em que
    -- o app viu — sobem pela mesma descarga das posições (docs/94).
    CREATE TABLE IF NOT EXISTS fila_situacoes_rastreamento (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      situacao TEXT NOT NULL,
      detalhe TEXT,
      ocorrido_em TEXT NOT NULL
    );

    -- Pedido de venda fechado sem internet (docs/120). id = uuid_aparelho: reenviar devolve o mesmo
    -- pedido no servidor, sem duplicar. Sai da fila quando o servidor aceita; ERRO = recusa de regra.
    CREATE TABLE IF NOT EXISTS fila_pedidos_venda (
      id TEXT PRIMARY KEY NOT NULL,
      usuario_id TEXT NOT NULL,
      dados_json TEXT NOT NULL,
      status TEXT NOT NULL,
      erro TEXT,
      servidor_id TEXT,
      criado_em TEXT NOT NULL,
      atualizado_em TEXT NOT NULL
    );

    -- "Não vendeu" feito sem internet (docs/120). id = uuid_aparelho: reenviar não duplica. Sai da
    -- fila quando o servidor aceita; ERRO = recusa de regra. Ver lib/db/filaNaoVendas.ts.
    CREATE TABLE IF NOT EXISTS fila_nao_vendas (
      id TEXT PRIMARY KEY NOT NULL,
      usuario_id TEXT NOT NULL,
      dados_json TEXT NOT NULL,
      status TEXT NOT NULL,
      erro TEXT,
      criado_em TEXT NOT NULL,
      atualizado_em TEXT NOT NULL
    );

    -- Correção de localização do cliente feita sem internet (docs/151). id = uuid_aparelho. Sai da
    -- fila quando o servidor aceita; ERRO = recusa. Ver lib/db/filaCorrecoesLocalizacao.ts.
    CREATE TABLE IF NOT EXISTS fila_correcoes_localizacao (
      id TEXT PRIMARY KEY NOT NULL,
      usuario_id TEXT NOT NULL,
      ponto_venda_id TEXT NOT NULL,
      dados_json TEXT NOT NULL,
      status TEXT NOT NULL,
      erro TEXT,
      criado_em TEXT NOT NULL,
      atualizado_em TEXT NOT NULL
    );

    -- Comunicado lido/confirmado sem internet (docs/159). id = usuario:comunicado:acao (tocar de novo
    -- não duplica). Sai quando o servidor aceita ou recusa de vez. Ver lib/db/filaComunicados.ts.
    CREATE TABLE IF NOT EXISTS fila_comunicados (
      id TEXT PRIMARY KEY NOT NULL,
      usuario_id TEXT NOT NULL,
      comunicado_id TEXT NOT NULL,
      acao TEXT NOT NULL,
      em TEXT NOT NULL,
      criado_em TEXT NOT NULL
    );

    -- Central de notificações (Praxis #602): lida, não lida e "marcar todas" feitas sem internet.
    -- id = usuario:notificacao (a última escolha vale) ou usuario:ler-todas:ate. Sai quando o servidor
    -- aceita ou recusa de vez. Ver lib/db/filaNotificacoes.ts.
    CREATE TABLE IF NOT EXISTS fila_notificacoes (
      id TEXT PRIMARY KEY NOT NULL,
      usuario_id TEXT NOT NULL,
      acao TEXT NOT NULL,
      alvo TEXT NOT NULL,
      em TEXT NOT NULL,
      criado_em TEXT NOT NULL
    );

    -- Material de apoio lido / "Li e entendi" sem internet (tarefa #604). id =
    -- usuario:material:acao:versao (tocar de novo não duplica; arquivo trocado é outra leitura).
    -- Sai quando o servidor aceita ou recusa de vez. Ver lib/db/filaMaterialApoio.ts.
    CREATE TABLE IF NOT EXISTS fila_material_apoio (
      id TEXT PRIMARY KEY NOT NULL,
      usuario_id TEXT NOT NULL,
      material_id TEXT NOT NULL,
      acao TEXT NOT NULL,
      versao INTEGER NOT NULL,
      em TEXT NOT NULL,
      criado_em TEXT NOT NULL
    );

    -- Etapa de plano de ação concluída, travada ou "não se aplica" no aparelho (docs/172). id =
    -- uuid_aparelho (reenviar não movimenta de novo). Sai quando o servidor aceita ou recusa de vez;
    -- ERRO = recusa de regra. As fotos ficam na pasta do app até sair. Ver lib/db/filaAcoesPlano.ts.
    CREATE TABLE IF NOT EXISTS fila_acoes_plano (
      id TEXT PRIMARY KEY NOT NULL,
      usuario_id TEXT NOT NULL,
      etapa_id TEXT NOT NULL,
      dados_json TEXT NOT NULL,
      status TEXT NOT NULL,
      erro TEXT,
      criado_em TEXT NOT NULL,
      atualizado_em TEXT NOT NULL
    );

    -- Reposição depois da entrega concluída no aparelho (docs/173 §2). id = uuid_aparelho (reenviar
    -- não duplica). Sai quando o servidor aceita; ERRO = recusa. Ver lib/db/filaReposicoes.ts.
    CREATE TABLE IF NOT EXISTS fila_reposicoes (
      id TEXT PRIMARY KEY NOT NULL,
      usuario_id TEXT NOT NULL,
      reposicao_id TEXT NOT NULL,
      dados_json TEXT NOT NULL,
      status TEXT NOT NULL,
      erro TEXT,
      criado_em TEXT NOT NULL,
      atualizado_em TEXT NOT NULL
    );

    -- Planos de pagamento e cobranças (docs/120) — uma linha só, com o JSON da API. Cache de leitura.
    -- A mesma tabela guarda, com id 'motivos_nao_compra', os motivos do "não vendeu".
    CREATE TABLE IF NOT EXISTS condicoes_pagamento (
      id TEXT PRIMARY KEY NOT NULL,
      dados TEXT NOT NULL,
      atualizado_em TEXT NOT NULL
    );

    -- Catálogo de venda (produtos com preço) para o pedido sem internet (docs/120). Cache de leitura.
    CREATE TABLE IF NOT EXISTS produtos_venda (
      id TEXT PRIMARY KEY NOT NULL,
      busca TEXT NOT NULL,
      dados TEXT NOT NULL,
      atualizado_em TEXT NOT NULL
    );

    -- Última resposta de cada consulta, pela chave (docs/122 §2.3). Ver db/consultasCache.ts.
    CREATE TABLE IF NOT EXISTS consultas_cache (
      chave TEXT PRIMARY KEY NOT NULL,
      dados TEXT NOT NULL,
      atualizado_em TEXT NOT NULL
    );

    -- OS concluídas neste aparelho (docs/128 P1): checkout confirmado pelo servidor, guardado até a
    -- Agenda do servidor mostrar a conclusão (ou 7 dias). Uma linha por usuário, lista em JSON.
    -- Não sai no limparCacheLocal: não é cópia de dado do servidor. Ver db/osConcluidasLocal.ts.
    CREATE TABLE IF NOT EXISTS os_concluidas_local (
      usuario_id TEXT PRIMARY KEY NOT NULL,
      dados TEXT NOT NULL
    );

    -- Diário de eventos (docs/112): o que aconteceu com fotos, rascunhos, registros e o ciclo do
    -- app, pra provar (ou descartar) "sumiu minha foto". 7 dias. Ver lib/diario.ts.
    CREATE TABLE IF NOT EXISTS diario_eventos (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      em TEXT NOT NULL,
      tipo TEXT NOT NULL,
      visita_local_id TEXT,
      dados_json TEXT
    );
  `);

  // Aparelho que já tinha o app instalado antes da coluna `ativo` existir — `CREATE TABLE IF
  // NOT EXISTS` não adiciona coluna em tabela já criada. SQLite não tem "ADD COLUMN IF NOT
  // EXISTS", por isso o try/catch (erro esperado e ignorado quando a coluna já existe).
  try {
    await db.execAsync('ALTER TABLE parametros ADD COLUMN ativo INTEGER NOT NULL DEFAULT 1');
  } catch {
    // Coluna já existe (instalação nova, ou migração já rodou antes) — nada a fazer.
  }

  try {
    await db.execAsync('ALTER TABLE fila_registros ADD COLUMN servidor_id TEXT');
  } catch {
    // Coluna já existe — nada a fazer.
  }

  try {
    await db.execAsync('ALTER TABLE fila_registros ADD COLUMN imagens_locais_json TEXT');
  } catch {
    // Coluna já existe — nada a fazer.
  }

  // A OS da visita foi escolhida pelo promotor (card da Agenda) — a API vincula exatamente ela.
  try {
    await db.execAsync('ALTER TABLE fila_visitas ADD COLUMN ordem_servico_escolhida INTEGER NOT NULL DEFAULT 0');
  } catch {
    // Coluna já existe — nada a fazer.
  }

  // Visita fora da agenda autorizada pelo gestor (docs/74) — o uuid da liberação vai no check-in.
  try {
    await db.execAsync('ALTER TABLE fila_visitas ADD COLUMN liberacao_id TEXT');
  } catch {
    // Coluna já existe — nada a fazer.
  }

  // OS que o servidor ligou à visita no check-in (docs/128 P1) — pode não ser a que o app mandou
  // (OrdemDoCheckin troca por outra da loja). NULL = check-in ainda não confirmado; '' = sem OS.
  try {
    await db.execAsync('ALTER TABLE fila_visitas ADD COLUMN ordem_servico_servidor_id TEXT');
  } catch {
    // Coluna já existe — nada a fazer.
  }

  // Visita avulsa por OS que já não estava pendente (docs/128 P2). `os_encerrada_id`: a OS encerrada
  // que o promotor tocou (vai no check-in para a API gravar a visita avulsa) ou a que o servidor
  // tirou da visita. `aviso_avulsa`: a mensagem do servidor, mostrada na tela da visita.
  try {
    await db.execAsync('ALTER TABLE fila_visitas ADD COLUMN os_encerrada_id TEXT');
  } catch {
    // Coluna já existe — nada a fazer.
  }
  try {
    await db.execAsync('ALTER TABLE fila_visitas ADD COLUMN aviso_avulsa TEXT');
  } catch {
    // Coluna já existe — nada a fazer.
  }

  // Precisão do GPS do check-in e posição simulada (docs/185): check-in no raio com GPS bom confirma a loja.
  for (const coluna of ['precisao_inicio REAL', 'simulada_inicio INTEGER']) {
    try {
      await db.execAsync(`ALTER TABLE fila_visitas ADD COLUMN ${coluna}`);
    } catch {
      // Coluna já existe — nada a fazer.
    }
  }

  // Registro gerado ao responder um acompanhamento (docs/83).
  try {
    await db.execAsync('ALTER TABLE fila_registros ADD COLUMN acompanhamento_uuid TEXT');
  } catch {
    // Coluna já existe — nada a fazer.
  }

  // Concorrentes por marca e embalagem (docs/85): marca cadastrada offline e a embalagem.
  for (const coluna of ['marca_nova_descricao TEXT', 'embalagem_quantidade REAL', 'embalagem_unidade TEXT']) {
    try {
      await db.execAsync(`ALTER TABLE fila_registros ADD COLUMN ${coluna}`);
    } catch {
      // Coluna já existe — nada a fazer.
    }
  }

  // Completude declarada no check-out (régua de XP, docs/88 §5.1).
  for (const coluna of ['obrigatorias_feitas INTEGER', 'obrigatorias_total INTEGER']) {
    try {
      await db.execAsync(`ALTER TABLE fila_visitas ADD COLUMN ${coluna}`);
    } catch {
      // Coluna já existe — nada a fazer.
    }
  }

  // Fotos já confirmadas pelo servidor, quando sobem separadas do registro (rede lenta).
  try {
    await db.execAsync('ALTER TABLE fila_registros ADD COLUMN imagens_enviadas_json TEXT');
  } catch {
    // Coluna já existe — nada a fazer.
  }

  // Fotos nomeadas (docs/98): pergunta/origem/captura de cada foto, fotos de visita anterior e a
  // contagem por pergunta que vai pro servidor.
  for (const coluna of ['fotos_meta_json TEXT', 'imagens_historico_json TEXT', 'imagens_por_campo_json TEXT']) {
    try {
      await db.execAsync(`ALTER TABLE fila_registros ADD COLUMN ${coluna}`);
    } catch {
      // Coluna já existe — nada a fazer.
    }
  }

  // O promotor escolheu finalizar no horário em que saiu da loja (docs/92) — vai no check-out.
  try {
    await db.execAsync('ALTER TABLE fila_visitas ADD COLUMN usar_saida_detectada INTEGER NOT NULL DEFAULT 0');
  } catch {
    // Coluna já existe — nada a fazer.
  }

  // Ciente nas ocorrências e desfecho da visita do vendedor (docs/161) — vão no check-out.
  try {
    await db.execAsync('ALTER TABLE fila_visitas ADD COLUMN encerramento_json TEXT');
  } catch {
    // Coluna já existe — nada a fazer.
  }

  return db;
}

/**
 * Apaga o cache de LEITURA — chamado no logout e quando o token é revogado por outro login no
 * mesmo aparelho (AuthContext). Sem isso, um segundo promotor logando no mesmo aparelho
 * compartilhado poderia ver, offline, a carteira de PDVs de quem usou o app antes dele.
 *
 * Deliberadamente NÃO toca em `fila_visitas`/`fila_registros` — isso é trabalho de campo já
 * coletado, ainda não confirmado pelo servidor. Apagar aqui destruiria visitas/fotos de verdade
 * bem na hora que o promotor mais precisa (ex.: sessão revogada logo que o sinal volta, no meio
 * da tentativa de sincronizar). Cada linha da fila já carrega `usuario_id` e todo código que lê
 * a fila filtra pelo usuário logado agora — isso sozinho já resolve o compartilhamento de
 * aparelho pra fila, sem precisar apagar nada.
 */
export async function limparCacheLocal(): Promise<void> {
  const db = await getDatabase();
  await db.execAsync(`
    DELETE FROM usuario_sessao;
    DELETE FROM parametros;
    DELETE FROM pontos_venda;
    DELETE FROM produtos_disponiveis;
    DELETE FROM sortimento_ponto_venda;
    DELETE FROM sortimento_campo_cache;
    DELETE FROM tipos_registro;
    DELETE FROM ordens_servico;
    DELETE FROM ordem_servico_detalhe;
    DELETE FROM visitas_historico;
    DELETE FROM catalogo_auditoria;
    DELETE FROM produtos_venda;
    DELETE FROM condicoes_pagamento;
    DELETE FROM consultas_cache;
  `);
}

/** true só quando o axios não recebeu resposta nenhuma do servidor (sem sinal, timeout, DNS). */
export function ehErroDeRede(err: unknown): boolean {
  return Boolean(
    err && typeof err === 'object' && 'isAxiosError' in err && (err as { response?: unknown }).response === undefined,
  );
}

/**
 * Falha sem chance de dar certo tentando de novo com o MESMO payload — validação de negócio
 * (4xx: fora do raio, campo obrigatório faltando, etc.) — usado por `lib/filaEnvio.ts` pra
 * decidir o que a fila retenta sozinha e o que fica esperando o promotor notar/corrigir.
 * Diferente disso: rede caída (`ehErroDeRede`) e erro 5xx (o servidor recebeu, mas falhou por
 * conta própria — reinício, timeout de banco) não são culpa do que foi enviado, então os dois
 * merecem a mesma retentativa automática na próxima passada da fila.
 *
 * Um erro que nem chegou a ser uma resposta HTTP (ex.: `expo-file-system` falhando ao ler o
 * arquivo da foto antes do multipart sequer sair, ver lib/api/visitas.ts::criarRegistro) também
 * cai aqui como transitório — não é uma rejeição de negócio do servidor, então marcar ERRO
 * definitivo e mostrar "recusado pelo servidor" seria um diagnóstico errado pro promotor. A
 * fila tenta de novo sozinha na próxima passada, mesma lógica de rede caída/5xx.
 */
export function ehErroTransitorio(err: unknown): boolean {
  if (ehErroDeRede(err)) return true;
  if (!(err && typeof err === 'object' && 'isAxiosError' in err)) return true;
  const status = (err as { response?: { status?: number } }).response?.status;
  // 426 = app abaixo da versão mínima (docs/201): não é recusa do que foi enviado. Fica na fila e vai
  // depois de atualizar; tratar como recusa marcaria visita/registro/pedido como ERRO.
  if (status === 426) return true;
  return typeof status === 'number' && status >= 500;
}

/**
 * Horário da sincronização bem-sucedida mais recente, olhando as tabelas de cache de leitura —
 * usado pra mostrar "Última sincronização: ..." na tela de Perfil. `null` quando o cache está
 * inteiramente vazio (nunca sincronizou, ou acabou de deslogar).
 */
export async function obterUltimaSincronizacao(): Promise<string | null> {
  const db = await getDatabase();
  const linha = await db.getFirstAsync<{ ultima: string | null }>(`
    SELECT MAX(atualizado_em) AS ultima FROM (
      SELECT atualizado_em FROM parametros
      UNION ALL SELECT atualizado_em FROM pontos_venda
      UNION ALL SELECT atualizado_em FROM produtos_disponiveis
      UNION ALL SELECT atualizado_em FROM sortimento_ponto_venda
      UNION ALL SELECT atualizado_em FROM sortimento_campo_cache
      UNION ALL SELECT atualizado_em FROM tipos_registro
      UNION ALL SELECT atualizado_em FROM ordens_servico
      UNION ALL SELECT atualizado_em FROM catalogo_auditoria
      UNION ALL SELECT atualizado_em FROM visitas_historico
    )
  `);
  return linha?.ultima ?? null;
}
