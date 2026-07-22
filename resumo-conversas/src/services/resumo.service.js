const { query } = require('../db');
const { config } = require('../config');
const { chamarIA, parseJson, calcularCusto } = require('./openai.service');
const relatorio = require('./relatorio.service');
const whatsapp = require('./whatsapp.service');
const email = require('./email.service');
const logger = require('../shared/logger');
const {
  dataLocalHoje,
  intervaloDia,
  somarDias,
  ehRuido,
  truncarTranscricao,
  formatarHora,
  comLimite,
} = require('../shared/utils');

const SISTEMA_DIARIO = `Voce resume conversas de WhatsApp de uma operacao logistica brasileira.
Responda SOMENTE com JSON valido no formato:
{"resumo":"2 a 4 frases objetivas do que foi tratado","pendencias":["acao pendente 1"],"sentimento":"positivo|neutro|negativo|urgente","prioridade":"alta|media|baixa"}
Regras: seja factual, nao invente informacao, use portugues do Brasil, cite valores, prazos e enderecos mencionados.
Se nao houver pendencias, retorne lista vazia.`;

const SISTEMA_SEMANAL = `Voce consolida varios resumos diarios de um mesmo contato em um resumo semanal.
Responda SOMENTE com JSON valido no formato:
{"resumo":"3 a 5 frases da evolucao da semana","pendencias":["pendencia ainda aberta"],"sentimento":"positivo|neutro|negativo|urgente","prioridade":"alta|media|baixa"}
Regras: destaque o que evoluiu e o que continua em aberto. Ignore pendencias ja resolvidas. Use portugues do Brasil.`;

// ------------------------------------------------------------
// Coleta e agrupamento
// ------------------------------------------------------------
async function buscarConversasDoPeriodo(inicio, fim) {
  const sql = `
    select remote_jid, nome_contato, from_me, tipo, mensagem, momento
      from conversas_mensagens
     where momento >= $1
       and momento < $2
       and ($3 = true or is_grupo = false)
     order by remote_jid, momento asc
  `;
  const { rows } = await query(sql, [inicio, fim, config.regras.incluirGrupos]);

  const mapa = new Map();
  for (const linha of rows) {
    if (!mapa.has(linha.remote_jid)) {
      mapa.set(linha.remote_jid, {
        remoteJid: linha.remote_jid,
        nomeContato: linha.nome_contato,
        mensagens: [],
      });
    }
    const conversa = mapa.get(linha.remote_jid);
    if (linha.nome_contato) conversa.nomeContato = linha.nome_contato;
    conversa.mensagens.push(linha);
  }
  return [...mapa.values()];
}

/**
 * Aplica os filtros de economia.
 * Retorna null quando a conversa nao justifica uma chamada de IA.
 */
function prepararTranscricao(conversa) {
  const uteis = conversa.mensagens.filter((m) => {
    if (!m.mensagem) return false;
    return !ehRuido(m.mensagem);
  });

  const recebidas = uteis.filter((m) => !m.from_me);
  if (uteis.length < config.regras.minMensagens) return null;
  if (recebidas.length === 0) return null;

  const linhas = uteis.map((m) => {
    const quem = m.from_me ? 'Eu' : (conversa.nomeContato || 'Contato');
    const conteudo = m.mensagem || `[${m.tipo}]`;
    return `[${formatarHora(m.momento)}] ${quem}: ${conteudo}`;
  });

  const { linhas: finais, truncado } = truncarTranscricao(linhas, config.regras.maxTokensConversa);
  return {
    texto: finais.join('\n'),
    qtdMensagens: conversa.mensagens.length,
    truncado,
  };
}

// ------------------------------------------------------------
// Persistencia
// ------------------------------------------------------------
async function salvarResumo(r) {
  const sql = `
    insert into resumos_conversas
      (remote_jid, nome_contato, periodo, data_inicio, data_fim, resumo,
       pendencias, sentimento, prioridade, qtd_mensagens,
       tokens_entrada, tokens_saida, modelo)
    values ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11,$12,$13)
    on conflict on constraint uq_resumo_periodo do update set
      resumo         = excluded.resumo,
      pendencias     = excluded.pendencias,
      sentimento     = excluded.sentimento,
      prioridade     = excluded.prioridade,
      qtd_mensagens  = excluded.qtd_mensagens,
      tokens_entrada = excluded.tokens_entrada,
      tokens_saida   = excluded.tokens_saida,
      criado_em      = now()
    returning id
  `;
  const params = [
    r.remoteJid,
    r.nomeContato,
    r.periodo,
    r.dataInicio,
    r.dataFim,
    r.resumo,
    JSON.stringify(r.pendencias || []),
    r.sentimento,
    r.prioridade,
    r.qtdMensagens,
    r.tokensEntrada || 0,
    r.tokensSaida || 0,
    config.openai.modelo,
  ];
  const { rows } = await query(sql, params);
  return rows[0].id;
}

async function registrarExecucao(dados) {
  const sql = `
    insert into resumo_execucoes
      (periodo, data_inicio, data_fim, conversas_lidas, conversas_puladas,
       chamadas_ia, tokens_entrada, tokens_saida, custo_estimado,
       canais_enviados, status, erro, duracao_ms)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
  `;
  await query(sql, [
    dados.periodo,
    dados.dataInicio,
    dados.dataFim,
    dados.lidas,
    dados.puladas,
    dados.chamadas,
    dados.tokensEntrada,
    dados.tokensSaida,
    dados.custo,
    dados.canais,
    dados.status,
    dados.erro || null,
    dados.duracao,
  ]);
}

// ------------------------------------------------------------
// Execucao diaria
// ------------------------------------------------------------
async function executarDiario({ data } = {}) {
  const inicioMs = Date.now();
  const dataAlvo = data || dataLocalHoje();
  const { inicio, fim } = intervaloDia(dataAlvo);
  logger.info(`iniciando resumo diario de ${dataAlvo}`);

  const conversas = await buscarConversasDoPeriodo(inicio, fim);
  const candidatas = [];
  let puladas = 0;

  for (const conversa of conversas) {
    const preparada = prepararTranscricao(conversa);
    if (!preparada) {
      puladas++;
      continue;
    }
    candidatas.push({ conversa, preparada });
  }

  const selecionadas = candidatas.slice(0, config.regras.maxConversas);
  let tokensEntrada = 0;
  let tokensSaida = 0;
  let chamadas = 0;

  const resumos = await comLimite(
    selecionadas,
    config.regras.concorrencia,
    async ({ conversa, preparada }) => {
      const resposta = await chamarIA({
        sistema: SISTEMA_DIARIO,
        usuario: `Contato: ${conversa.nomeContato}\nData: ${dataAlvo}\n\nConversa:\n${preparada.texto}`,
      });
      if (!resposta) return null;

      chamadas++;
      tokensEntrada += resposta.tokensEntrada;
      tokensSaida += resposta.tokensSaida;

      const dados = parseJson(resposta.conteudo);
      if (!dados?.resumo) {
        logger.aviso(`resposta invalida para ${conversa.nomeContato}`);
        return null;
      }

      const registro = {
        remoteJid: conversa.remoteJid,
        nomeContato: conversa.nomeContato,
        periodo: 'diario',
        dataInicio: dataAlvo,
        dataFim: dataAlvo,
        resumo: dados.resumo,
        pendencias: Array.isArray(dados.pendencias) ? dados.pendencias : [],
        sentimento: dados.sentimento || 'neutro',
        prioridade: dados.prioridade || 'baixa',
        qtdMensagens: preparada.qtdMensagens,
        tokensEntrada: resposta.tokensEntrada,
        tokensSaida: resposta.tokensSaida,
      };
      await salvarResumo(registro);
      return registro;
    },
  );

  const validos = resumos.filter(Boolean);
  const custo = calcularCusto(tokensEntrada, tokensSaida);

  const canais = await enviarRelatorio({
    periodo: 'diario',
    dataInicio: dataAlvo,
    dataFim: dataAlvo,
    resumos: validos,
    custo,
  });

  await registrarExecucao({
    periodo: 'diario',
    dataInicio: dataAlvo,
    dataFim: dataAlvo,
    lidas: conversas.length,
    puladas,
    chamadas,
    tokensEntrada,
    tokensSaida,
    custo,
    canais,
    status: 'ok',
    duracao: Date.now() - inicioMs,
  });

  logger.info(`diario concluido: ${validos.length} resumos, ${puladas} puladas, US$ ${custo.toFixed(4)}`);
  return { resumos: validos, custo, puladas };
}

// ------------------------------------------------------------
// Execucao semanal (consolida os diarios - economia de ~90%)
// ------------------------------------------------------------
async function executarSemanal({ dataFim } = {}) {
  const inicioMs = Date.now();
  const fimStr = dataFim || dataLocalHoje();
  const inicioStr = somarDias(fimStr, -6);
  logger.info(`iniciando resumo semanal de ${inicioStr} a ${fimStr}`);

  const { rows } = await query(
    `select remote_jid,
            nome_contato,
            to_char(data_inicio, 'YYYY-MM-DD') as data_inicio,
            resumo,
            pendencias,
            qtd_mensagens
       from resumos_conversas
      where periodo = 'diario'
        and data_inicio between $1 and $2
      order by remote_jid, data_inicio asc`,
    [inicioStr, fimStr],
  );

  const mapa = new Map();
  for (const linha of rows) {
    if (!mapa.has(linha.remote_jid)) {
      mapa.set(linha.remote_jid, {
        remoteJid: linha.remote_jid,
        nomeContato: linha.nome_contato,
        diarios: [],
      });
    }
    mapa.get(linha.remote_jid).diarios.push(linha);
  }

  const contatos = [...mapa.values()];
  let tokensEntrada = 0;
  let tokensSaida = 0;
  let chamadas = 0;

  const resumos = await comLimite(contatos, config.regras.concorrencia, async (contato) => {
    const totalMensagens = contato.diarios.reduce((soma, d) => soma + (d.qtd_mensagens || 0), 0);

    // Economia: um unico dia nao precisa de nova chamada de IA
    if (contato.diarios.length === 1) {
      const unico = contato.diarios[0];
      const registro = {
        remoteJid: contato.remoteJid,
        nomeContato: contato.nomeContato,
        periodo: 'semanal',
        dataInicio: inicioStr,
        dataFim: fimStr,
        resumo: unico.resumo,
        pendencias: unico.pendencias || [],
        sentimento: 'neutro',
        prioridade: unico.pendencias?.length ? 'media' : 'baixa',
        qtdMensagens: totalMensagens,
        tokensEntrada: 0,
        tokensSaida: 0,
      };
      await salvarResumo(registro);
      return registro;
    }

    const bloco = contato.diarios
      .map(
        (d) =>
          `${d.data_inicio}: ${d.resumo}` +
          (d.pendencias?.length ? ` | Pendencias: ${d.pendencias.join('; ')}` : ''),
      )
      .join('\n');

    const resposta = await chamarIA({
      sistema: SISTEMA_SEMANAL,
      usuario: `Contato: ${contato.nomeContato}\nPeriodo: ${inicioStr} a ${fimStr}\n\nResumos diarios:\n${bloco}`,
      maxTokens: 550,
    });
    if (!resposta) return null;

    chamadas++;
    tokensEntrada += resposta.tokensEntrada;
    tokensSaida += resposta.tokensSaida;

    const dados = parseJson(resposta.conteudo);
    if (!dados?.resumo) return null;

    const registro = {
      remoteJid: contato.remoteJid,
      nomeContato: contato.nomeContato,
      periodo: 'semanal',
      dataInicio: inicioStr,
      dataFim: fimStr,
      resumo: dados.resumo,
      pendencias: Array.isArray(dados.pendencias) ? dados.pendencias : [],
      sentimento: dados.sentimento || 'neutro',
      prioridade: dados.prioridade || 'baixa',
      qtdMensagens: totalMensagens,
      tokensEntrada: resposta.tokensEntrada,
      tokensSaida: resposta.tokensSaida,
    };
    await salvarResumo(registro);
    return registro;
  });

  const validos = resumos.filter(Boolean);
  const custo = calcularCusto(tokensEntrada, tokensSaida);

  const canais = await enviarRelatorio({
    periodo: 'semanal',
    dataInicio: inicioStr,
    dataFim: fimStr,
    resumos: validos,
    custo,
  });

  await registrarExecucao({
    periodo: 'semanal',
    dataInicio: inicioStr,
    dataFim: fimStr,
    lidas: contatos.length,
    puladas: 0,
    chamadas,
    tokensEntrada,
    tokensSaida,
    custo,
    canais,
    status: 'ok',
    duracao: Date.now() - inicioMs,
  });

  logger.info(`semanal concluido: ${validos.length} resumos, US$ ${custo.toFixed(4)}`);
  return { resumos: validos, custo, puladas: 0 };
}

// ------------------------------------------------------------
// Entrega do relatorio
// ------------------------------------------------------------
async function enviarRelatorio(dados) {
  if (!dados.resumos.length) {
    logger.aviso('nenhum resumo gerado - relatorio nao enviado');
    return '';
  }

  const enviados = [];

  if (config.entrega.canais.includes('whatsapp')) {
    try {
      await whatsapp.enviarTexto(config.entrega.meuNumero, relatorio.montarTexto(dados));
      enviados.push('whatsapp');
    } catch (erro) {
      logger.erro(`falha no envio WhatsApp: ${erro.message}`);
    }
  }

  if (config.entrega.canais.includes('email')) {
    try {
      await email.enviar({
        assunto: relatorio.montarAssunto(dados),
        html: relatorio.montarHtml(dados),
      });
      enviados.push('email');
    } catch (erro) {
      logger.erro(`falha no envio e-mail: ${erro.message}`);
    }
  }

  return enviados.join(',');
}

module.exports = { executarDiario, executarSemanal, enviarRelatorio };
