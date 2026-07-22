const { config, validarConfig } = require('./config');
const { criarServidor } = require('./server');
const { iniciarAgendamentos } = require('./worker');
const logger = require('./shared/logger');

validarConfig();

if (config.modo === 'all' || config.modo === 'api') {
  criarServidor().listen(config.porta, () =>
    logger.info(`API ouvindo na porta ${config.porta}`));
}

if (config.modo === 'all' || config.modo === 'worker') {
  iniciarAgendamentos();
}

process.on('unhandledRejection', (erro) => logger.erro('unhandledRejection:', erro));
process.on('uncaughtException', (erro) => logger.erro('uncaughtException:', erro));
