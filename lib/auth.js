// Autenticação HTTP Basic simples pra proteger o painel.
// Usuário/senha vêm das env vars DASHBOARD_USER e DASHBOARD_PASS (Vercel → Settings → Environment Variables).
// Se nenhuma das duas estiver configurada, libera acesso (evita travar o site por engano).

function checkAuth(req) {
  const user = process.env.DASHBOARD_USER;
  const pass = process.env.DASHBOARD_PASS;
  if (!user || !pass) return true;

  const header = req.headers['authorization'] || '';
  if (!header.startsWith('Basic ')) return false;

  let decoded;
  try {
    decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
  } catch (e) {
    return false;
  }
  const sep = decoded.indexOf(':');
  if (sep === -1) return false;
  const u = decoded.slice(0, sep);
  const p = decoded.slice(sep + 1);
  return u === user && p === pass;
}

function requireAuth(res) {
  res.setHeader('WWW-Authenticate', 'Basic realm="Petit Chellit", charset="UTF-8"');
  res.status(401).send('Acesso restrito. Informe usuário e senha.');
}

module.exports = { checkAuth, requireAuth };
