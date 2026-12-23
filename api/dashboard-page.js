// Serve o HTML do painel só depois de validar usuário/senha (HTTP Basic Auth).
// Mantém o conteúdo embutido (base64) em vez de arquivo estático público,
// pra ninguém conseguir acessar o HTML direto sem passar pela checagem abaixo.

const { checkAuth, requireAuth } = require('../lib/auth');
const HTML_B64 = require('./_dashboard_html');

module.exports = (req, res) => {
  if (!checkAuth(req)) {
    requireAuth(res);
    return;
  }
  const html = Buffer.from(HTML_B64, 'base64').toString('utf8');
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).send(html);
};
