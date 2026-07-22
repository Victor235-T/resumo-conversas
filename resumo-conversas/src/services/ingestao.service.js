const { query } = require('../db');
const logger = require('../shared/logger');

/**
 * Normaliza o payload "ao receber" da Z-API.
 * Retorna null quando a mensagem deve ser descartada.
 */
function normalizarZapi(body) {
  if (!body || typeof body !== 'object') return null;
  if (body.isStatusReply) return null;
  if (body.isNewsletter) return null;
  if (body.type && body.type !== 'ReceivedCallback') return null;

  const texto =
    body.text?.message ??
    body.image?.caption ??
    body.video?.caption ??
    body.document?.caption ??
    body.buttonsResponseMessage?.message ??
    body.listResponseMessage?.title ??
    null;

  let tipo = 'texto';
  if (body.image) tipo = 'imagem';
  else if (body.audio) tipo = 'audio';
  else if (body.video) tipo = 'video';
  else if (body.document) tipo = 'documento';
  else if (body.sticker) tipo = 'sticker';
  else if (body.location) tipo = 'localizacao';
  else if (body.contact) tipo = 'contato';

  const telefone = body.phone || null;
  const chatLid = body.chatLid || null;
  const remoteJid = chatLid || telefone;
  if (!remoteJid) return null;

  return {
    instancia: body.instanceId || null,
    remoteJid,
    telefone,
    chatLid,
    nomeContato: body.chatName || body.senderName || telefone,
    fromMe: Boolean(body.fromMe),
    isGrupo: Boolean(body.isGroup),
    tipo,
    mensagem: texto,
    messageId: body.messageId || null,
    momento: body.momment ? new Date(Number(body.momment)) : new Date(),
  };
}

async function salvarMensagem(msg) {
  const sql = `
    insert into conversas_mensagens
      (instancia, remote_jid, telefone, chat_lid, nome_contato,
       from_me, is_grupo, tipo, mensagem, message_id, momento)
    values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
    on conflict (message_id) do nothing
    returning id
  `;
  const params = [
    msg.instancia,
    msg.remoteJid,
    msg.telefone,
    msg.chatLid,
    msg.nomeContato,
    msg.fromMe,
    msg.isGrupo,
    msg.tipo,
    msg.mensagem,
    msg.messageId,
    msg.momento,
  ];
  const { rows } = await query(sql, params);
  return rows[0]?.id || null;
}

async function processarWebhook(body) {
  const msg = normalizarZapi(body);
  if (!msg) return { ignorado: true };

  const id = await salvarMensagem(msg);
  if (!id) return { duplicado: true };

  logger.info(`mensagem gravada: ${msg.nomeContato} (${msg.tipo})`);
  return { id };
}

module.exports = { normalizarZapi, salvarMensagem, processarWebhook };
