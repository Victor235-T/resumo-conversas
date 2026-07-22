const { config } = require('../config');
const { dividirTexto, dormir } = require('../shared/utils');

function urlZapi(rota) {
  const { instanceId, token } = config.zapi;
  return `https://api.z-api.io/instances/${instanceId}/token/${token}/${rota}`;
}

/** Envia texto pela Z-API, quebrando em blocos quando necessario */
async function enviarTexto(telefone, mensagem) {
  if (!telefone) throw new Error('MEU_NUMERO nao configurado');

  const blocos = dividirTexto(mensagem);
  for (const [indice, bloco] of blocos.entries()) {
    const resposta = await fetch(urlZapi('send-text'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Client-Token': config.zapi.clientToken,
      },
      body: JSON.stringify({ phone: telefone, message: bloco }),
    });

    if (!resposta.ok) {
      throw new Error(`Z-API ${resposta.status}: ${await resposta.text()}`);
    }
    if (indice < blocos.length - 1) await dormir(1200);
  }
  return true;
}

module.exports = { enviarTexto };
