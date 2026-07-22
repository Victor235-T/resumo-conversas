function timestamp() {
  return new Date().toISOString();
}

module.exports = {
  info: (...args) => console.log(`[${timestamp()}] [info]`, ...args),
  aviso: (...args) => console.warn(`[${timestamp()}] [aviso]`, ...args),
  erro: (...args) => console.error(`[${timestamp()}] [erro]`, ...args),
};
