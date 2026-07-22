require('dotenv').config();

function num(valor, padrao) {
  const n = Number(valor);
  return Number.isFinite(n) ? n : padrao;
}
function bool(valor, padrao = false) {
  if (valor === undefined || valor === '') return padrao;
  return ['true', '1', 'sim', 'yes'].includes(String(valor).toLowerCase());
}

const config = {
  porta: num(process.env.PORT, 3000),
  modo: process.env.START_MODE || 'all',
  fuso: process.env.TZ || 'America/Bahia',
  offsetFuso: '-03:00', // Bahia nao tem horario de verao desde 2019

  databaseUrl: process.env.DATABASE_URL,

  zapi: {
    instanceId: process.env.ZAPI_INSTANCE_ID,
    token: process.env.ZAPI_TOKEN,
    clientToken: process.env.ZAPI_CLIENT_TOKEN,
  },
  webhookToken: process.env.WEBHOOK_TOKEN,
  adminToken: process.env.ADMIN_TOKEN,

  openai: {
    apiKey: process.env.OPENAI_API_KEY,
    modelo: process.env.OPENAI_MODEL || 'gpt-4o-mini',
    baseUrl: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
    precoEntrada: num(process.env.OPENAI_PRECO_ENTRADA, 0.15),
    precoSaida: num(process.env.OPENAI_PRECO_SAIDA, 0.60),
  },

  regras: {
    minMensagens: num(process.env.MIN_MENSAGENS, 4),
    maxTokensConversa: num(process.env.MAX_TOKENS_CONVERSA, 3000),
    incluirGrupos: bool(process.env.INCLUIR_GRUPOS, false),
    maxConversas: num(process.env.MAX_CONVERSAS_POR_EXECUCAO, 200),
    concorrencia: num(process.env.CONCORRENCIA_IA, 3),
  },

  entrega: {
    canais: (process.env.CANAIS || 'whatsapp').split(',').map((c) => c.trim()).filter(Boolean),
    meuNumero: process.env.MEU_NUMERO,
    emailDestino: process.env.EMAIL_DESTINO,
    smtp: {
      host: process.env.SMTP_HOST,
      porta: num(process.env.SMTP_PORT, 465),
      usuario: process.env.SMTP_USER,
      senha: process.env.SMTP_PASS,
      remetente: process.env.EMAIL_REMETENTE,
    },
  },

  cron: {
    diario: process.env.CRON_DIARIO || '30 23 * * *',
    semanal: process.env.CRON_SEMANAL || '45 23 * * 0',
    habilitarSemanal: bool(process.env.HABILITAR_SEMANAL, true),
  },
};

function validarConfig() {
  const faltando = [];
  if (!config.databaseUrl) faltando.push('DATABASE_URL');
  if (!config.openai.apiKey) faltando.push('OPENAI_API_KEY');
  if (!config.webhookToken) faltando.push('WEBHOOK_TOKEN');
  if (config.entrega.canais.includes('whatsapp') && !config.zapi.instanceId) faltando.push('ZAPI_INSTANCE_ID');
  if (config.entrega.canais.includes('email') && !config.entrega.smtp.host) faltando.push('SMTP_HOST');
  if (faltando.length) throw new Error(`Variaveis de ambiente ausentes: ${faltando.join(', ')}`);
}

module.exports = { config, validarConfig };
