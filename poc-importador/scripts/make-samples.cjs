// Gera documentos 100% fictícios em samples/. Requer Playwright: node scripts/make-samples.cjs
const { chromium } = require('playwright');
const { readFileSync, writeFileSync } = require('node:fs');

const css = `<style>body{font:12px Arial;margin:30px;color:#222}table{width:100%;border-collapse:collapse}td,th{padding:5px 4px;text-align:left;border-bottom:1px solid #ddd}.r{text-align:right}h1{font-size:18px}.two{display:flex;gap:30px}.two>*{flex:1}</style>`;
const table = (head, rows, right) => `<table>${head ? `<tr>${head.map((h, i) => `<th class="${right.includes(i) ? 'r' : ''}">${h}</th>`).join('')}</tr>` : ''}${rows.map((r) => `<tr>${r.map((c, i) => `<td class="${right.includes(i) ? 'r' : ''}">${c}</td>`).join('')}</tr>`).join('')}</table>`;

const fatura = css + `<h1>Banco Fictício S.A. - Fatura do cartão de crédito</h1>
<p>FULANO DE TAL &nbsp; Cartão final 0000</p>
<div class="two"><p>Total desta fatura<br><b>R$ 1.386,37</b></p><p>Vencimento<br><b>10/01/2026</b></p><p>Limite total<br><b>R$ 8.000,00</b></p></div>
<p>Pagamento mínimo: R$ 207,96 &nbsp; Juros do rotativo 14,99% a.m.</p>
<h3>Lançamentos: compras e saques</h3><div class="two">
${table(null, [['08/12', 'PAGAMENTO EFETUADO', '-1.120,00'], ['09/12', 'SUPERMERCADO BOM PRECO', '356,48'], ['11/12', 'UBER *TRIP HELP.UBER', '27,90'], ['14/12', 'IFOOD *PIZZARIA NAPOLI', '89,90'], ['15/12', 'NETFLIX.COM', '44,90']], [2])}
${table(null, [['20/09', 'MOVEIS CASA NOVA 04/10', '249,90'], ['18/12', 'DROGARIA CENTRAL', '63,27'], ['21/12', 'POSTO AVENIDA', '220,00'], ['28/12', 'RENNER LOJA 12', '379,02'], ['02/01', 'ESTORNO RENNER LOJA 12', '-45,00']], [2])}
</div><h3>Compras parceladas - próximas faturas</h3>${table(null, [['20/09', 'MOVEIS CASA NOVA 05/10', '249,90']], [2])}`;

const extrato = css + `<h1>Sample Bank Ltd - Account statement</h1><p>IBAN XX00 0000 0000 0000 &nbsp; EUR</p><p>1 Nov 2026 to 30 Nov 2026</p>
${table(['Date', 'Description', 'Money out', 'Money in', 'Balance'], [
  ['', 'Opening balance', '', '', '€2,310.55'], ['2 Nov 2026', 'Rent November<br>To: Landlord Example', '€850.00', '', '€1,460.55'],
  ['3 Nov 2026', 'Lidl', '€64.32', '', '€1,396.23'], ['5 Nov 2026', 'Bolt', '€7.80', '', '€1,388.43'], ['5 Nov 2026', 'Bolt', '€7.80', '', '€1,380.63'],
  ['12 Nov 2026', 'Credit card payment', '€410.00', '', '€970.63'], ['20 Nov 2026', 'Vodafone', '€35.99', '', '€934.64'],
  ['27 Nov 2026', 'Payroll Example Company', '', '€2,150.00', '€3,084.64'], ['28 Nov 2026', 'Transfer from Maria Example', '', '€40.00', '€3,124.64'],
  ['', 'Closing balance', '', '', '€3,124.64']], [2, 3, 4])}`;

const row = (a, b) => `<div class="i"><span>${a}</span><span>${b}</span></div>`;
const paper = (body) => `<style>*{box-sizing:border-box}body{margin:0}.p{width:400px;padding:24px 20px;background:#fdfcf8;color:#2b2b2b;font:15px/1.5 "DejaVu Sans Mono",monospace}.c{text-align:center}.i{display:flex;justify-content:space-between}hr{border:0;border-top:1px dashed #555}</style><div class="p">${body}</div>`;
const reciboBR = paper(`<div class="c">SUPERMERCADO BOM PREÇO<br>CNPJ 00.000.000/0001-00<br>RUA EXEMPLO, 100 - CENTRO<br>DOCUMENTO AUXILIAR NFC-e</div><hr>
001 7890000000017 ARROZ TIPO 1 5KG${row('1 UN X 27,90', '27,90')}002 7890000000024 FEIJAO PRETO 1KG${row('2 UN X 8,49', '16,98')}003 7890000000031 LEITE INTEGRAL 1L${row('6 UN X 4,79', '28,74')}004 0000000000048 BANANA PRATA${row('1,135 KG X 5,99', '6,80')}005 7890000000055 CAFE TORRADO 500G${row('1 UN X 21,90', '21,90')}<hr>
${row('QTD. TOTAL DE ITENS', '5')}${row('VALOR TOTAL R$', '102,32')}${row('DESCONTO R$', '5,00')}${row('VALOR A PAGAR R$', '97,32')}${row('CARTAO DE CREDITO', '97,32')}<hr><div class="c">15/12/2026 18:32:10</div>`);
const reciboEU = paper(`<div class="c">EXAMPLE FOODSTORE LTD<br>12 Sample Street<br>VAT NO XX00000000</div><hr>
${row('BREAD WHOLEMEAL', '1.85')}${row('MILK 1L', '1.12')}${row('CHICKEN BREAST', '7.49')}${row('TOMATOES', '2.36')}${row('OLIVE OIL 750ML', '9.95')}<hr>${row('SUBTOTAL', '22.77')}${row('TOTAL EUR', '22.77')}${row('CASH', '25.00')}${row('CHANGE', '2.23')}<hr><div class="c">08/12/2026 12:14<br>THANK YOU</div>`);

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const pdf = async (html, name) => { await page.setContent(html); await page.pdf({ path: `samples/${name}`, format: 'A4', printBackground: true }); };
  await pdf(fatura, 'fatura-cartao.pdf');
  await pdf(extrato, 'extrato-banco.pdf');

  // Simula foto de celular: mesa, perspectiva, inclinação, sombra, desfoque e ruído
  const photo = async (html, name, { rot = 0, persp = 0, blur = 0, noise = 0, shadow = 0, quality = 80, scale = 3 }) => {
    const shot = await browser.newPage({ viewport: { width: 400, height: 300 }, deviceScaleFactor: 3 });
    await shot.setContent(html);
    const paperUrl = 'data:image/png;base64,' + (await shot.locator('.p').screenshot()).toString('base64');
    await shot.close();
    const p = await browser.newPage({ viewport: { width: 520, height: 720 }, deviceScaleFactor: scale });
    await p.setContent(`<style>body{margin:0;height:720px;background:linear-gradient(120deg,#6b4a30,#8d6846);display:grid;place-items:center;perspective:1400px;filter:blur(${blur}px)}img{width:400px;transform:rotateX(${persp}deg) rotateZ(${rot}deg);box-shadow:0 4px 18px #0008}i{position:fixed;inset:0;background:linear-gradient(105deg,transparent 35%,rgba(0,0,0,${shadow}) 60%)}</style><img src="${paperUrl}"><i></i>`);
    await p.waitForTimeout(200);
    const raw = 'data:image/png;base64,' + (await p.screenshot()).toString('base64');
    const jpg = await p.evaluate(async ([src, n, q]) => {
      const img = new Image(); img.src = src; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const x = c.getContext('2d'); x.drawImage(img, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height);
      let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647 - 0.5;
      for (let i = 0; i < d.data.length; i += 4) { const k = rnd() * n; for (let j = 0; j < 3; j++) d.data[i + j] += k; }
      x.putImageData(d, 0, 0);
      return c.toDataURL('image/jpeg', q / 100);
    }, [raw, noise, quality]);
    writeFileSync(`samples/${name}`, Buffer.from(jpg.split(',')[1], 'base64'));
    await p.close();
  };
  await photo(reciboBR, 'recibo-mercado-foto.jpg', { rot: 2.5, persp: 6, blur: 0.3, noise: 30, shadow: 0.35 });
  await photo(reciboEU, 'recibo-eur-foto.jpg', { rot: -4, persp: 8, blur: 0.4, noise: 40, shadow: 0.45 });
  await photo(reciboBR, 'recibo-foto-ruim.jpg', { rot: 7, persp: 14, blur: 1.1, noise: 70, shadow: 0.65, quality: 45, scale: 1.6 });

  // "Escaneado": PDF que só contém imagem
  const p = await browser.newPage({ viewport: { width: 800, height: 700 }, deviceScaleFactor: 2 });
  await p.setContent(extrato);
  const img = (await p.screenshot({ type: 'jpeg', quality: 70 })).toString('base64');
  await pdf(`<body style="margin:0"><img style="width:100%;transform:rotate(.6deg)" src="data:image/jpeg;base64,${img}">`, 'extrato-escaneado.pdf');
  await browser.close();
})();
