const express = require('express');
const { config } = require('./config');
const { processarWebhook } = require('./services/ingestao.service');
const { executarDiario, executarSemanal } = require('./services/resumo.service');
const logger = require('./shared/logger');

function criarServidor() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req, res) => res.json({ ok: true, modo: config.modo }));

  // Webhook Z-API
  // Configure em "Ao receber": https://SEU-HOST/webhook/zapi/SEU_WEBHOOK_TOKEN
  app.post('/webhook/zapi/:token', async (req, res) => {
    if (req.params.token !== config.webhookToken) {
      return res.status(401).json({ erro: 'token invalido' });
    }

    // Responde imediatamente: a Z-API espera 200 rapido
    res.status(200).json({ recebido: true });

    try {
      await processarWebhook(req.body);
    } catch (erro) {
      logger.erro(`falha ao gravar mensagem: ${erro.message}`);
    }
  });

  // Disparo manual
  // POST /admin/executar/diario?data=2026-07-21  (header x-admin-token)
  app.post('/admin/executar/:periodo', async (req, res) => {
    if (req.headers['x-admin-token'] !== config.adminToken) {
      return res.status(401).json({ erro: 'nao autorizado' });
    }

    const { periodo } = req.params;
    if (!['diario', 'semanal'].includes(periodo)) {
      return res.status(400).json({ erro: 'periodo deve ser diario ou semanal' });
    }

    try {
      const resultado =
        periodo === 'diario'
          ? await executarDiario({ data: req.query.data })
          : await executarSemanal({ dataFim: req.query.data });

      return res.json({
        ok: true,
        resumos: resultado.resumos.length,
        puladas: resultado.puladas,
        custoUsd: Number(resultado.custo.toFixed(5)),
      });
    } catch (erro) {
      logger.erro(erro);
      return res.status(500).json({ erro: erro.message });
    }
  });

  app.use((_req, res) => res.status(404).json({ erro: 'rota nao encontrada' }));

  return app;
}

module.exports = { criarServidor };
