const { config } = require('../config');

const OFFSET = config.offsetFuso;

const FORMATADOR_DATA = new Intl.DateTimeFormat('en-CA', {
  timeZone: config.fuso,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Data local (fuso da Bahia) no formato YYYY-MM-DD */
function dataLocalHoje(diasAtras = 0) {
  return FORMATADOR_DATA.format(new Date(Date.now() - diasAtras * 86400000));
}

/** Intervalo [inicio, fim) de um dia local, como objetos Date */
function intervaloDia(dataStr) {
  const inicio = new Date(`${dataStr}T00:00:00${OFFSET}`);
  const fim = new Date(inicio.getTime() + 86400000);
  return { inicio, fim };
}

/** Intervalo [inicio, fim) cobrindo varios dias locais */
function intervaloPeriodo(dataInicioStr, dataFimStr) {
  const inicio = new Date(`${dataInicioStr}T00:00:00${OFFSET}`);
  const fim = new Date(new Date(`${dataFimStr}T00:00:00${OFFSET}`).getTime() + 86400000);
  return { inicio, fim };
}

function somarDias(dataStr, dias) {
  const d = new Date(`${dataStr}T12:00:00${OFFSET}`);
  d.setDate(d.getDate() + dias);
  return FORMATADOR_DATA.format(d);
}

function formatarDataBR(dataStr) {
  if (!dataStr) return '';
  const texto = String(dataStr).slice(0, 10);
  const [ano, mes, dia] = texto.split('-');
  return `${dia}/${mes}/${ano}`;
}

function formatarHora(data) {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: config.fuso,
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(data));
}

/** Estimativa barata de tokens (~4 caracteres por token em portugues) */
function estimarTokens(texto) {
  return Math.ceil((texto || '').length / 4);
}

const RUIDOS = new Set([
  'ok', 'okk', 'okay', 'blz', 'beleza', 'certo', 'ta', 'tá', 'sim', 'nao', 'não',
  'obrigado', 'obrigada', 'obg', 'vlw', 'valeu', 'de nada', 'por nada',
  'bom dia', 'boa tarde', 'boa noite', 'oi', 'ola', 'olá', 'opa', 'e ai', 'eai',
  '👍', '🙏', '👌', '✅', '.', '..', '...',
]);

/** True quando a mensagem nao agrega nada ao resumo (economiza tokens) */
function ehRuido(texto) {
  if (!texto) return true;
  const limpo = String(texto).trim().toLowerCase().replace(/[!?.,]/g, '');
  return limpo.length <= 2 || RUIDOS.has(limpo);
}

/**
 * Trunca a transcricao mantendo inicio (contexto) e fim (desfecho).
 * 30% do orcamento para as primeiras linhas, 70% para as ultimas.
 */
function truncarTranscricao(linhas, maxTokens) {
  const total = linhas.reduce((soma, l) => soma + estimarTokens(l), 0);
  if (total <= maxTokens) return { linhas, truncado: false };

  const orcamentoInicio = Math.floor(maxTokens * 0.3);
  const orcamentoFim = maxTokens - orcamentoInicio;

  const inicio = [];
  let usado = 0;
  for (const linha of linhas) {
    const t = estimarTokens(linha);
    if (usado + t > orcamentoInicio) break;
    inicio.push(linha);
    usado += t;
  }

  const fim = [];
  usado = 0;
  for (let i = linhas.length - 1; i >= inicio.length; i--) {
    const t = estimarTokens(linhas[i]);
    if (usado + t > orcamentoFim) break;
    fim.unshift(linhas[i]);
    usado += t;
  }

  return { linhas: [...inicio, '[...trecho omitido...]', ...fim], truncado: true };
}

/** Divide texto longo em blocos (limite de mensagem do WhatsApp) */
function dividirTexto(texto, tamanho = 3800) {
  const blocos = [];
  let atual = '';
  for (const linha of String(texto).split('\n')) {
    if ((atual + linha + '\n').length > tamanho && atual) {
      blocos.push(atual.trimEnd());
      atual = '';
    }
    atual += linha + '\n';
  }
  if (atual.trim()) blocos.push(atual.trimEnd());
  return blocos;
}

/** Executa tarefas assincronas com limite de concorrencia */
async function comLimite(itens, limite, tarefa) {
  const resultados = [];
  let indice = 0;
  const trabalhadores = Array.from(
    { length: Math.max(1, Math.min(limite, itens.length)) },
    async () => {
      while (indice < itens.length) {
        const meu = indice++;
        resultados[meu] = await tarefa(itens[meu], meu);
      }
    },
  );
  await Promise.all(trabalhadores);
  return resultados;
}

const dormir = (ms) => new Promise((resolver) => setTimeout(resolver, ms));

module.exports = {
  dataLocalHoje,
  intervaloDia,
  intervaloPeriodo,
  somarDias,
  formatarDataBR,
  formatarHora,
  estimarTokens,
  ehRuido,
  truncarTranscricao,
  dividirTexto,
  comLimite,
  dormir,
};
