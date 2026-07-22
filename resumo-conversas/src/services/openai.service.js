const { config } = require('../config');
const { dormir } = require('../shared/utils');
const logger = require('../shared/logger');

/**
 * Chamada ao endpoint de chat completions com retry exponencial.
 * Retorna { conteudo, tokensEntrada, tokensSaida } ou null em caso de falha.
 */
async function chamarIA({ sistema, usuario, maxTokens = 450, json = true }) {
  const corpo = {
    model: config.openai.modelo,
    max_tokens: maxTokens,
    temperature: 0.2,
    messages: [
      { role: 'system', content: sistema },
      { role: 'user', content: usuario },
    ],
  };
  if (json) corpo.response_format = { type: 'json_object' };

  let ultimoErro;
  for (let tentativa = 1; tentativa <= 3; tentativa++) {
    try {
      const resposta = await fetch(`${config.openai.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.openai.apiKey}`,
        },
        body: JSON.stringify(corpo),
      });

      // 429 e 5xx valem nova tentativa
      if (resposta.status === 429 || resposta.status >= 500) {
        throw new Error(`OpenAI ${resposta.status}: ${await resposta.text()}`);
      }

      // 4xx definitivo: repetir nao resolve
      if (!resposta.ok) {
        logger.erro(`OpenAI ${resposta.status}: ${await resposta.text()}`);
        return null;
      }

      const dados = await resposta.json();
      return {
        conteudo: dados.choices?.[0]?.message?.content || '',
        tokensEntrada: dados.usage?.prompt_tokens || 0,
        tokensSaida: dados.usage?.completion_tokens || 0,
      };
    } catch (erro) {
      ultimoErro = erro;
      logger.aviso(`tentativa ${tentativa}/3 falhou: ${erro.message}`);
      if (tentativa < 3) await dormir(tentativa * 2000);
    }
  }

  logger.erro(`OpenAI falhou apos 3 tentativas: ${ultimoErro?.message}`);
  return null;
}

function parseJson(conteudo) {
  if (!conteudo) return null;
  try {
    return JSON.parse(String(conteudo).replace(/```json|```/g, '').trim());
  } catch {
    return null;
  }
}

function calcularCusto(tokensEntrada, tokensSaida) {
  return (
    (tokensEntrada / 1000000) * config.openai.precoEntrada +
    (tokensSaida / 1000000) * config.openai.precoSaida
  );
}

module.exports = { chamarIA, parseJson, calcularCusto };
