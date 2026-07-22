const cron = require('node-cron');
const { config } = require('./config');
const { executarDiario, executarSemanal } = require('./services/resumo.service');
const logger = require('./shared/logger');

function iniciarAgendamentos() {
  cron.schedule(
    config.cron.diario,
    async () => {
      try {
        await executarDiario();
      } catch (erro) {
        logger.erro(`cron diario falhou: ${erro.message}`);
      }
    },
    { timezone: config.fuso },
  );
  logger.info(`cron diario agendado: ${config.cron.diario} (${config.fuso})`);

  if (config.cron.habilitarSemanal) {
    cron.schedule(
      config.cron.semanal,
      async () => {
        try {
          await executarSemanal();
        } catch (erro) {
          logger.erro(`cron semanal falhou: ${erro.message}`);
        }
      },
      { timezone: config.fuso },
    );
    logger.info(`cron semanal agendado: ${config.cron.semanal} (${config.fuso})`);
  }
}

module.exports = { iniciarAgendamentos };
