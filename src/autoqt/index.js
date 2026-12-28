// Загрузчик для Node (тесты и скрипты). В окне приложения файлы подключаются обычными <script>.
globalThis.AQ = globalThis.AQ || {};
require('./lexicon.js');
require('./recipes1.js');
require('./recipes2.js');
require('./recipes3.js');
require('./recipes4.js');
require('./docs.js');
require('./explain.js');
require('./ps.js');
module.exports = require('./engine.js');
