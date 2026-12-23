// Petit Chellit — dashboard data API
// Lê as 5 bases do Notion ao vivo a cada requisição (sem cache de longa duração),
// calcula os mesmos agregados do dashboard interno e devolve JSON pronto pro front.
//
// Requer a env var NOTION_TOKEN (o "Internal Integration Secret" da integração
// "Painel Petit Chellit") configurada no projeto Vercel (Settings → Environment Variables).

const NOTION_VERSION = '2025-09-03';

const DATA_SOURCES = {
  materiaPrima: '439d7bd7-00a3-8192-acea-000b35aee7ab',
  estoque: '439d7bd7-00a3-81b8-8994-000b8eedad62',
  fluxoCaixa: '43dd7bd7-00a3-8182-b882-000b01f2bd6a',
  producao: '43fd7bd7-00a3-8157-b2a9-000bbb6f5e91',
  feiras: '439d7bd7-00a3-81a6-929e-000bfe637598',
};

const YIELD_PER_KG = { Classic: 25, Premium: 25, Supreme: 8 };
const SPLIT = { Premium: 0.70, Classic: 0.15, Supreme: 0.15 };

function headers(token) {
  return {
    Authorization: `Bearer ${token}`,
    'Notion-Version': NOTION_VERSION,
    'Content-Type': 'application/json',
  };
}

async function queryAll(dataSourceId, token) {
  const results = [];
  let cursor;
  do {
    const body = { page_size: 100 };
    if (cursor) body.start_cursor = cursor;
    const r = await fetch(`https://api.notion.com/v1/data_sources/${dataSourceId}/query`, {
      method: 'POST',
      headers: headers(token),
      body: JSON.stringify(body),
    });
    const json = await r.json();
    if (!r.ok) {
      throw new Error(`Notion API error (${dataSourceId}): ${json.message || r.statusText}`);
    }
    results.push(...json.results);
    cursor = json.has_more ? json.next_cursor : null;
  } while (cursor);
  return results;
}

function getTitle(page, name) {
  const p = page.properties[name];
  if (!p || !p.title) return '';
  return p.title.map((t) => t.plain_text).join('');
}
function getNumber(page, name) {
  const p = page.properties[name];
  return p && typeof p.number === 'number' ? p.number : 0;
}
function getSelect(page, name) {
  const p = page.properties[name];
  return p && p.select ? p.select.name : null;
}
function getDate(page, name) {
  const p = page.properties[name];
  return p && p.date ? p.date.start : null;
}
function getText(page, name) {
  const p = page.properties[name];
  if (p && p.rich_text) return p.rich_text.map((t) => t.plain_text).join('');
  return '';
}

function inRange(dateStr, start, end) {
  if (!dateStr) return false;
  return dateStr >= start && dateStr <= end;
}
function fmtKg(kg) {
  return (kg || 0).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' kg';
}

const { checkAuth, requireAuth } = require('../lib/auth');

module.exports = async (req, res) => {
  if (!checkAuth(req)) {
    requireAuth(res);
    return;
  }
  const token = process.env.NOTION_TOKEN;
  if (!token) {
    res.status(500).json({ error: 'NOTION_TOKEN não configurado nas variáveis de ambiente do projeto Vercel.' });
    return;
  }

  const today = new Date().toISOString().slice(0, 10);
  const daysParam = parseInt(req.query?.days, 10);
  const days = Number.isFinite(daysParam) && daysParam > 0 ? daysParam : 30;
  const startDate = new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
  const start = req.query?.start || startDate;
  const end = req.query?.end || today;

  try {
    const [materiaPrimaRaw, estoqueRaw, fluxoCaixaRaw, producaoRaw] = await Promise.all([
      queryAll(DATA_SOURCES.materiaPrima, token),
      queryAll(DATA_SOURCES.estoque, token),
      queryAll(DATA_SOURCES.fluxoCaixa, token),
      queryAll(DATA_SOURCES.producao, token),
    ]);

    // ---- Matéria-prima (insumo) ----
    const materiaPrima = materiaPrimaRaw.map((pg) => ({
      lote: getTitle(pg, 'Lote'),
      custoTotal: getNumber(pg, 'Custo total'),
      data: getDate(pg, 'Data da compra'),
      kg: getNumber(pg, 'Quantidade (kg)'),
      status: getSelect(pg, 'Status'),
    }));
    const kgDisponivel = materiaPrima
      .filter((r) => r.status === 'Em estoque')
      .reduce((s, r) => s + (r.kg || 0), 0);
    const insumoPotencial = { kgDisponivel };
    ['Premium', 'Classic', 'Supreme'].forEach((l) => {
      const kg = kgDisponivel * SPLIT[l];
      insumoPotencial[l.toLowerCase() + 'Kg'] = kg;
      insumoPotencial[l.toLowerCase() + 'Un'] = Math.floor(kg * YIELD_PER_KG[l]);
    });

    // ---- Produção ----
    const producao = producaoRaw.map((pg) => ({
      nome: getTitle(pg, 'Produção'),
      data: getDate(pg, 'Data'),
      linha: getSelect(pg, 'Linha'),
      sabor: getSelect(pg, 'Sabor'),
      quantidade: getNumber(pg, 'Quantidade produzida'),
      responsavel: getSelect(pg, 'Responsável'),
    }));
    const producaoFiltrada = producao.filter((r) => inRange(r.data, start, end));
    const porLinha = { Classic: 0, Premium: 0, Supreme: 0 };
    producaoFiltrada.forEach((r) => {
      if (porLinha.hasOwnProperty(r.linha)) porLinha[r.linha] += r.quantidade || 0;
    });
    const kpisLinha = {};
    let kgTotal = 0;
    ['Classic', 'Premium', 'Supreme'].forEach((l) => {
      const un = porLinha[l];
      const kg = un / YIELD_PER_KG[l];
      kgTotal += kg;
      kpisLinha[l.toLowerCase() + 'Un'] = un;
      kpisLinha[l.toLowerCase() + 'Kg'] = kg;
    });

    // ---- Estoque ----
    // Só Premium tem embalagem pronta em estoque (Classic/Supreme são montados na hora,
    // mas ainda aparecem na tabela, com Qtd "—", pois têm preço de venda cadastrado).
    const estoqueTabela = estoqueRaw
      .map((pg) => {
        const propQtd = pg.properties['Qtd. em estoque'];
        const temQtd = propQtd && typeof propQtd.number === 'number';
        return {
          produto: getTitle(pg, 'Produto'),
          linha: getSelect(pg, 'Linha'),
          sabor: getSelect(pg, 'Sabor'),
          qtd: temQtd ? propQtd.number : null,
          precoVenda: getNumber(pg, 'Preço de venda'),
        };
      })
      .sort((a, b) => (b.qtd ?? -1) - (a.qtd ?? -1));
    const estoqueAtual = estoqueTabela
      .filter((r) => r.linha === 'Premium')
      .map((r) => ({ sabor: r.sabor, qtd: r.qtd }))
      .sort((a, b) => (b.qtd || 0) - (a.qtd || 0));

    // ---- Fluxo de Caixa (vendas e custos) ----
    const fluxoCaixa = fluxoCaixaRaw.map((pg) => ({
      nome: getTitle(pg, 'Lançamento'),
      tipo: getSelect(pg, 'Tipo'),
      canal: getSelect(pg, 'Canal'),
      linha: getSelect(pg, 'Linha'),
      quantidade: getNumber(pg, 'Quantidade'),
      data: getDate(pg, 'Data'),
      valor: getNumber(pg, 'Valor (R$)'),
    }));
    const fcFiltrado = fluxoCaixa.filter((r) => inRange(r.data, start, end));
    const vendas = fcFiltrado.filter((r) => r.tipo === 'Venda');
    const custos = fcFiltrado.filter((r) => r.tipo === 'Compra de insumos' || r.tipo === 'Despesa operacional');
    const receitaTotal = vendas.reduce((s, r) => s + (r.valor || 0), 0);
    const unidadesVendidas = vendas.reduce((s, r) => s + (r.quantidade || 0), 0);
    const custoTotal = Math.abs(custos.reduce((s, r) => s + (r.valor || 0), 0));
    const lucro = receitaTotal - custoTotal;
    const margem = receitaTotal > 0 ? (lucro / receitaTotal) * 100 : 0;
    const ticketMedio = unidadesVendidas > 0 ? receitaTotal / unidadesVendidas : 0;

    const porCanal = {};
    vendas.forEach((r) => {
      const c = r.canal || 'Outro';
      porCanal[c] = (porCanal[c] || 0) + (r.valor || 0);
    });

    const porLinhaReceita = { Classic: 0, Premium: 0, Supreme: 0 };
    vendas.forEach((r) => {
      if (porLinhaReceita.hasOwnProperty(r.linha)) porLinhaReceita[r.linha] += r.valor || 0;
    });

    // vendas "cruas" do período, para o front montar a série temporal (dia/mês) e
    // os gráficos por linha sem precisar de outra chamada
    const vendasSerie = vendas
      .filter((r) => r.data)
      .map((r) => ({ data: r.data, linha: r.linha, canal: r.canal, quantidade: r.quantidade || 0, valor: r.valor || 0 }))
      .sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));

    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      geradoEm: new Date().toISOString(),
      periodo: { start, end, days },
      visaoGeral: {
        receitaTotal,
        unidadesVendidas,
        custoTotal,
        lucro,
        margem,
        ticketMedio,
        porCanal,
        porLinhaReceita,
        vendasSerie,
      },
      producao: {
        kgTotalLabel: fmtKg(kgTotal),
        kgTotal,
        porLinha: kpisLinha,
      },
      estoqueAtual,
      estoqueTabela,
      insumoPotencial: {
        ...insumoPotencial,
        kgDisponivelLabel: fmtKg(kgDisponivel),
      },
    });
  } catch (err) {
    res.status(500).json({ error: String(err && err.message ? err.message : err) });
  }
};
