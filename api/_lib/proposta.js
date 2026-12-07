// Template HTML da folha de proposta, convertido em PDF pelo Chromium em api/pdf.js.
// Colunas na mesma ordem da tela: preço máximo primeiro (decisão da sessão de 16/09).
// Paleta ZURI: Deep Forest, Mineral Green, Soft Stone, Limestone (sem Black Ink).

const LINHAS = [
  { key: 'preco_venda', label: 'Preço de venda', tipo: 'euro' },
  { key: 'preco_compra', label: 'Preço de compra', tipo: 'euro' },
  { calc: (c, area) => c.preco_venda / area, label: 'Preço de venda por m²', tipo: 'euro', precisaArea: true },
  { calc: (c, area) => c.preco_compra / area, label: 'Preço de compra por m²', tipo: 'euro', precisaArea: true },
  { key: 'remodelacao', label: 'Remodelação', tipo: 'euro' },
  { key: 'custos_juridicos', label: 'Custos jurídicos', tipo: 'euro' },
  { key: 'total_outros_custos', label: 'Total de outros custos', tipo: 'euro' },
  { key: 'imt', label: 'IMT', tipo: 'euro', isento: true },
  { key: 'comissao_venda_com_iva', label: 'Comissão de venda + IVA', tipo: 'euro' },
  { key: 'capital_total_investido', label: 'Capital total investido', tipo: 'euro', destaque: true },
  { key: 'lucro_liquido', label: 'Lucro líquido', tipo: 'euro', destaque: true },
  { key: 'receita_liquida_venda', label: 'Receita líquida da venda', tipo: 'euro' },
  { key: 'roi', label: 'ROI sobre capital investido', tipo: 'pct', destaque: true },
  { calc: (c, area, n) => n.prazo_meses, label: 'Prazo do negócio', tipo: 'prazo', semConta: true },
  { key: 'compra_venda_pct', label: 'Compra / Venda', tipo: 'pct' },
];

const TEXTO_ESTADO = {
  incluido: 'Nas páginas seguintes',
  nao_suportado: 'Somente listado',
  falhou: 'Não foi possível incluir',
};

const fmtEuro = v => new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0, useGrouping: 'always' }).format(v);
const fmtPct = v => new Intl.NumberFormat('pt-PT', { style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(v);
const fmtData = v => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long', timeZone: 'Europe/Lisbon' }).format(v);

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function fmtPrazo(m) { return `${m} ${m === 1 ? 'mês' : 'meses'}`; }

function valor(conta, linha, aplicarImt, area, negocio) {
  if (!conta && !linha.semConta) return 'Não informado';
  if (linha.isento && !aplicarImt) return 'Isento';
  const v = linha.calc ? linha.calc(conta, area, negocio) : conta[linha.key];
  if (linha.tipo === 'prazo') return fmtPrazo(v);
  return linha.tipo === 'pct' ? fmtPct(v) : fmtEuro(v);
}

function blocoMargem(direta, reversa) {
  const maximo = reversa.preco_compra;
  if (!direta) {
    return `<div class="margem"><p class="margem-texto">Preço máximo de compra para atingir o ROI alvo: <strong>${fmtEuro(maximo)}</strong></p></div>`;
  }
  const informado = direta.preco_compra;
  const diff = maximo - informado;
  const diffPct = maximo !== 0 ? Math.abs(diff / maximo) : 0;
  const abaixo = diff >= 0;
  const escala = Math.max(maximo, informado, 1);
  const texto = abaixo
    ? `O preço informado está <strong>${fmtEuro(Math.abs(diff))} (${fmtPct(diffPct)}) abaixo</strong> do preço máximo para o ROI alvo.`
    : `O preço informado está <strong>${fmtEuro(Math.abs(diff))} (${fmtPct(diffPct)}) acima</strong> do preço máximo para o ROI alvo.`;
  return `
  <div class="margem ${abaixo ? 'ok' : 'alerta'}">
    <p class="margem-texto">${texto}</p>
    <div class="barra-linha"><span class="barra-rotulo">Preço máximo (ROI alvo)</span>
      <div class="barra"><div class="seg maximo" style="width:${(maximo / escala) * 100}%"></div></div>
      <span class="barra-valor">${fmtEuro(maximo)}</span></div>
    <div class="barra-linha"><span class="barra-rotulo">Preço informado</span>
      <div class="barra"><div class="seg informado" style="width:${(informado / escala) * 100}%"></div></div>
      <span class="barra-valor">${fmtEuro(informado)}</span></div>
  </div>`;
}

// Link do anúncio, no lugar do antigo título "Prazos". Só aceita http(s); sem link, nada aparece.
function linkAnuncio(negocio) {
  const url = negocio.link_anuncio;
  if (!url || !/^https?:\/\//i.test(url)) return '';
  return `<div class="anuncio"><a href="${esc(url)}">${esc(url)}</a></div>`;
}

// Cartões do topo: data de criação, preço de compra informado, preço máximo de compra e preço de venda.
// Linhas por m² só aparecem com a área informada.
// ROI equivalente de 4 meses = (1 + ROI real do preço informado)^(4 / prazo) - 1, mesma base composta do motor
// (prazos de 4 meses ou menos não são ajustados).
function blocoPrazos(negocio) {
  const dataCriacao = new Date(negocio.criado_em);
  const area = Number(negocio.area_m2) || 0;
  const direta = negocio.resultado_conta_direta;
  const reversa = negocio.resultado_conta_reversa;
  const porM2 = v => (area ? `${fmtEuro(v / area)} / m²` : null);
  const fmtArea = new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 2 });

  const compraInformada = direta ? direta.preco_compra : null;
  const prazoEfetivo = Math.max(negocio.prazo_meses, 4);
  const roiEq4 = direta ? fmtPct(Math.pow(1 + direta.roi, 4 / prazoEfetivo) - 1) : null;

  const itens = [
    { rotulo: 'Data de criação', linhas: [fmtData(dataCriacao)] },
    {
      rotulo: 'Preço de compra informado',
      linhas: [
        compraInformada != null ? fmtEuro(compraInformada) : 'Não informado',
        area ? `${fmtArea.format(area)} m²` : null,
      ],
    },
    {
      rotulo: 'Preço máximo de compra',
      linhas: [fmtEuro(reversa.preco_compra), porM2(reversa.preco_compra)],
    },
    {
      rotulo: 'Preço de venda',
      linhas: [
        fmtEuro(negocio.preco_venda),
        porM2(negocio.preco_venda),
        roiEq4 ? `ROI equivalente a 4 meses: ${roiEq4}` : null,
      ],
    },
  ];

  const celula = i => {
    const [principal, ...extras] = i.linhas.filter(Boolean);
    return `<div class="prazo-item"><div class="prazo-rotulo">${esc(i.rotulo)}</div><div class="prazo-valor">${esc(principal)}</div>${extras.map(e => `<div class="prazo-extra">${esc(e)}</div>`).join('')}</div>`;
  };

  return `
  <section class="bloco evitar-quebra">
    ${linkAnuncio(negocio)}
    <div class="prazos">
      ${itens.map(celula).join('')}
    </div>
  </section>`;
}

function tipoDoNome(nome) {
  const ext = nome.includes('.') ? nome.split('.').pop().toUpperCase() : '';
  return ext || 'Arquivo';
}

// fotos: { miniaturas, grandes }, listas de data URIs já baixados do Storage.
// Página 1 mostra 3 miniaturas; todas as fotos (grandes) ganham páginas próprias, duas por página.
// docs: [{ nome, estado }], estado = incluido | nao_suportado | falhou (ver anexos.js)
export function renderProposta(negocio, { miniaturas, grandes }, docs = []) {
  const direta = negocio.resultado_conta_direta;
  const reversa = negocio.resultado_conta_reversa;
  const aplicarImt = negocio.aplicar_imt;
  const data = new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Lisbon',
  }).format(new Date());

  const area = negocio.area_m2;
  const linhas = LINHAS.filter(l => !l.precisaArea || area).map(l => `
      <tr class="${l.destaque ? 'destaque' : ''}">
        <td>${l.label}</td>
        <td>${valor(reversa, l, aplicarImt, area, negocio)}</td>
        <td>${valor(direta, l, aplicarImt, area, negocio)}</td>
      </tr>`).join('');

  // Colunas conforme a quantidade, para 20 miniaturas não ocuparem a página inteira.
  const colunas = miniaturas.length <= 4 ? Math.max(1, miniaturas.length) : miniaturas.length <= 8 ? 4 : miniaturas.length <= 10 ? 5 : 6;
  const gradeFotos = miniaturas.length ? `
    <section class="bloco evitar-quebra">
      <h2>Fotos do imóvel</h2>
      <div class="fotos${miniaturas.length === 1 ? ' n1' : miniaturas.length > 4 ? ' muitas' : miniaturas.length >= 2 ? ' poucas' : ''}" style="grid-template-columns: repeat(${colunas}, 1fr)">
        ${miniaturas.map(src => `<div class="foto"><img src="${src}"></div>`).join('')}
      </div>
    </section>` : '';

  const paginasFotos = [];
  for (let i = 0; i < grandes.length; i += 2) {
    const par = grandes.slice(i, i + 2);
    paginasFotos.push(`
    <section class="pagina-fotos">
      <div class="pagina-topo"><span class="pagina-marca">ZURI</span><span>Fotos do imóvel, ${i + 1}${par.length > 1 ? ' e ' + (i + 2) : ''} de ${grandes.length}</span></div>
      ${par.map(src => `<div class="foto-grande"><img src="${src}"></div>`).join('')}
    </section>`);
  }

  const listaDocs = docs.length ? `
    <section class="bloco evitar-quebra">
      <h2>Documentos anexados</h2>
      <table class="docs">
        <thead><tr><th>Arquivo</th><th>Tipo</th><th>No arquivo</th></tr></thead>
        <tbody>
          ${docs.map(d => `<tr><td>${esc(d.nome)}</td><td>${esc(tipoDoNome(d.nome))}</td><td>${TEXTO_ESTADO[d.estado] || 'Somente listado'}</td></tr>`).join('')}
        </tbody>
      </table>
    </section>` : '';

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600&family=Inter:wght@400;500;600&display=block" rel="stylesheet">
<style>
  :root {
    --forest: #3E5148;
    --mineral: #68766D;
    --stone: #D9D5CC;
    --limestone: #EEEAE2;
  }
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; }
  body {
    font-family: 'Inter', 'Helvetica Neue', Arial, sans-serif;
    color: var(--forest);
    font-size: 10.5pt;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  header {
    background: var(--forest);
    color: var(--limestone);
    padding: 24px 48px 18px;
    display: flex; justify-content: space-between; align-items: flex-end;
  }
  .marca { font-family: 'Cormorant Garamond', Georgia, serif; font-size: 34pt; letter-spacing: 0.32em; line-height: 1; font-weight: 600; }
  .marca-sub { font-size: 8pt; letter-spacing: 0.4em; text-transform: uppercase; margin-top: 8px; color: var(--stone); }
  .titulo-doc { text-align: right; font-size: 9pt; letter-spacing: 0.12em; text-transform: uppercase; color: var(--stone); }
  .titulo-doc strong { display: block; font-family: 'Cormorant Garamond', Georgia, serif; font-size: 18pt; letter-spacing: 0.04em; text-transform: none; color: var(--limestone); font-weight: 500; margin-top: 4px; }
  .titulo-doc .morada-doc { display: block; font-size: 9pt; letter-spacing: 0.04em; text-transform: none; color: var(--stone); margin-top: 6px; }
  .titulo-doc .tag-doc { display: block; font-size: 7.5pt; letter-spacing: 0.06em; text-transform: none; color: var(--stone); margin-top: 6px; }
  .criado-por { padding: 6px 48px 0; text-align: right; font-size: 8pt; letter-spacing: 0.04em; color: var(--mineral); }
  main { padding: 18px 48px 0; }
  h2 { font-family: 'Cormorant Garamond', Georgia, serif; font-weight: 600; font-size: 15pt; margin: 0 0 12px; color: var(--forest); }
  .bloco { margin-bottom: 16px; }
  .evitar-quebra { break-inside: avoid; }
  table { width: 100%; border-collapse: collapse; }
  .contas th { text-align: right; font-size: 8pt; letter-spacing: 0.08em; text-transform: uppercase; color: var(--mineral); font-weight: 600; padding: 0 12px 10px; border-bottom: 1.5px solid var(--forest); }
  .contas th:first-child { text-align: left; padding-left: 0; }
  .contas td { padding: 5px 12px; border-bottom: 1px solid var(--stone); text-align: right; font-variant-numeric: tabular-nums; }
  .contas td:first-child { text-align: left; padding-left: 0; color: var(--mineral); }
  .contas tr.destaque td { background: var(--limestone); font-weight: 600; color: var(--forest); }
  .contas tr.destaque td:first-child { padding-left: 10px; }
  .anuncio { margin: 0 0 10px; font-size: 9pt; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .anuncio a { color: var(--forest); text-decoration: underline; }
  .prazos { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
  .prazo-item { background: var(--limestone); padding: 10px 14px; }
  .prazo-rotulo { font-size: 8pt; letter-spacing: 0.08em; text-transform: uppercase; color: var(--mineral); margin-bottom: 4px; }
  .prazo-valor { font-family: 'Cormorant Garamond', Georgia, serif; font-weight: 600; font-size: 13pt; color: var(--forest); }
  .prazo-extra { font-size: 9pt; color: var(--mineral); margin-top: 3px; }
  .margem { background: var(--limestone); border-left: 3px solid var(--forest); padding: 14px 18px; }
  .margem.alerta { border-left-color: #9A5B4A; }
  .margem-texto { margin: 0 0 12px; }
  .margem .margem-texto:last-child { margin: 0; }
  .barra-linha { display: grid; grid-template-columns: 150px 1fr 90px; align-items: center; gap: 12px; margin-top: 6px; font-size: 9pt; }
  .barra-rotulo { color: var(--mineral); }
  .barra-valor { text-align: right; font-variant-numeric: tabular-nums; }
  .barra { height: 10px; background: var(--stone); border-radius: 5px; overflow: hidden; }
  .seg { height: 100%; border-radius: 5px; }
  .seg.maximo { background: var(--forest); }
  .seg.informado { background: var(--mineral); }
  .fotos { display: grid; gap: 8px; }
  .fotos.muitas .foto { aspect-ratio: 16 / 9; }
  .foto { aspect-ratio: 3 / 2; overflow: hidden; background: var(--stone); }
  .fotos.poucas .foto { aspect-ratio: 2.4 / 1; }
  .fotos.n1 .foto { aspect-ratio: 16 / 9; }
  .foto img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .docs th { text-align: left; font-size: 8pt; letter-spacing: 0.08em; text-transform: uppercase; color: var(--mineral); font-weight: 600; padding: 0 0 8px; border-bottom: 1.5px solid var(--forest); }
  .docs td { padding: 5px 0; border-bottom: 1px solid var(--stone); }
  .docs td:nth-child(n+2), .docs th:nth-child(n+2) { text-align: right; color: var(--mineral); white-space: nowrap; }
  .docs td:nth-child(2), .docs th:nth-child(2) { width: 70px; }
  .docs td:nth-child(3), .docs th:nth-child(3) { width: 190px; }
  .pagina-fotos { break-before: page; padding: 40px 48px 0; height: 297mm; overflow: hidden; }
  .pagina-topo { display: flex; justify-content: space-between; align-items: baseline; padding-bottom: 10px; margin-bottom: 18px; border-bottom: 1.5px solid var(--forest); font-size: 9pt; letter-spacing: 0.08em; text-transform: uppercase; color: var(--mineral); }
  .pagina-marca { font-family: 'Cormorant Garamond', Georgia, serif; font-size: 16pt; letter-spacing: 0.32em; color: var(--forest); font-weight: 600; }
  .foto-grande { height: 118mm; margin-bottom: 14px; background: var(--limestone); display: flex; align-items: center; justify-content: center; overflow: hidden; }
  .foto-grande img { max-width: 100%; max-height: 100%; display: block; }
  .fecho { break-inside: avoid; }
  .fecho-docs { padding: 0 48px; }
  footer { margin: 4px 48px 0; padding: 12px 0 24px; border-top: 1px solid var(--stone); display: flex; justify-content: space-between; font-size: 8pt; color: var(--mineral); }
</style>
</head>
<body>
  <header>
    <div>
      <div class="marca">ZURI</div>
      <div class="marca-sub">Real Estate</div>
    </div>
    <div class="titulo-doc"><strong>${esc(negocio.nome || 'Análise de flip imobiliário')}</strong>${negocio.morada ? `<span class="morada-doc">${esc(negocio.morada)}</span>` : ''}${negocio.tag ? `<span class="tag-doc">${esc(negocio.tag)}</span>` : ''}</div>
  </header>
  ${negocio.criado_por ? `<div class="criado-por">Criado por ${esc(negocio.criado_por)}</div>` : ''}
  <main>
    ${blocoPrazos(negocio)}
    <section class="bloco">
      <table class="contas">
        <thead><tr><th>Indicador</th><th>Preço máximo (ROI alvo)</th><th>Com preço de compra informado</th></tr></thead>
        <tbody>${linhas}</tbody>
      </table>
    </section>
    <section class="bloco evitar-quebra">
      <h2>Margem de negociação</h2>
      ${blocoMargem(direta, reversa)}
    </section>
    ${gradeFotos}
  </main>
  <div class="fecho">
    <div class="fecho-docs">${listaDocs}</div>
    <footer>
      <span>Gerado em ${esc(data)}</span>
      <span>${negocio.tag ? esc(negocio.tag) : `Negócio ${esc(negocio.id)}`}</span>
    </footer>
  </div>
  ${paginasFotos.join('')}
</body>
</html>`;
}

// Página(s) de um documento de texto anexado (TXT, CSV, MD), convertida em PDF pelo Chromium.
export function renderTexto(nome, texto) {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@600&family=Inter:wght@400;500&display=block" rel="stylesheet">
<style>
  @page { size: A4; margin: 18mm 16mm; }
  body { margin: 0; font-family: 'Inter', 'Helvetica Neue', Arial, sans-serif; color: #3E5148; -webkit-print-color-adjust: exact; }
  .topo { display: flex; justify-content: space-between; align-items: baseline; padding-bottom: 8px; margin-bottom: 14px; border-bottom: 1.5px solid #3E5148; font-size: 9pt; color: #68766D; }
  .marca { font-family: 'Cormorant Garamond', Georgia, serif; font-size: 16pt; letter-spacing: 0.32em; color: #3E5148; font-weight: 600; }
  pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font-family: 'Inter', Arial, sans-serif; font-size: 9.5pt; line-height: 1.5; color: #3E5148; }
</style>
</head>
<body>
  <div class="topo"><span class="marca">ZURI</span><span>${esc(nome)}</span></div>
  <pre>${esc(texto)}</pre>
</body>
</html>`;
}
