const nodemailer = require('nodemailer');
const { config } = require('../config');

let transportador;

function obterTransportador() {
  if (!transportador) {
    const { host, porta, usuario, senha } = config.entrega.smtp;
    transportador = nodemailer.createTransport({
      host,
      port: porta,
      secure: porta === 465,
      auth: { user: usuario, pass: senha },
    });
  }
  return transportador;
}

async function enviar({ assunto, html }) {
  if (!config.entrega.emailDestino) throw new Error('EMAIL_DESTINO nao configurado');

  return obterTransportador().sendMail({
    from: config.entrega.smtp.remetente,
    to: config.entrega.emailDestino,
    subject: assunto,
    html,
  });
}

module.exports = { enviar };
