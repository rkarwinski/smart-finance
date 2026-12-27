# POC: importador offline

Lê fatura de cartão, extrato bancário e recibo (PDF ou foto) e preenche o Smart Finance.
Tudo roda no navegador: nenhum documento é enviado a servidores e não há API de IA.

## Rodar

Requer Node 20.19+ ou 22.12+. A internet só é usada no `npm install`.

    npm install
    npm run dev

Abra o endereço mostrado e use os arquivos de `samples/` (fictícios; a senha do protegido é `1234`).

Para gravar, deixe o Smart Finance em http://localhost:8000 ou aponte outro endereço com
`SMART_FINANCE_URL=http://... npm run dev`. Sem ele, a leitura e o "Baixar JSON" funcionam.

Testes do núcleo: `npm test`.

`npm run artifact` gera em `dist-artifact/` uma versão só de teste, sem ligação com o Smart Finance.

## Como funciona

1. **Extração** (`src/extract`): PDF com texto usa pdf.js. Foto ou PDF escaneado passa por limpeza
   (sombra, inclinação, ruído) e OCR com Tesseract.js, em português e inglês.
2. **Interpretação** (`src/core`): regras em JavaScript puro acham datas, valores, sinais, parcelas e total.
3. **Conferência**: soma das compras = total da fatura; saldo inicial + movimentos = saldo final;
   soma dos itens = total do recibo. Se não fechar, a tela avisa.
4. **Revisão**: nada é gravado sem o usuário confirmar. Categorias corrigidas são lembradas (localStorage).

## Decisões

- Recibo vira **uma** despesa com o total; os itens vão na nota.
- "Pagamento de fatura" no extrato vem desmarcado, para não contar o gasto duas vezes.
- Investimento/poupança vem desmarcado (não grava em `savings`).
- Estorno entra como despesa negativa.
- Parcela antiga (3/10) é lançada no mês da cobrança; a data da compra fica na nota.
- Duplicado = mesma data, valor e moeda já existentes no sistema.

## Limites

- Regras genéricas: cada banco tem seu layout e alguns vão exigir ajuste.
- Só BRL e EUR. Datas no formato dia/mês.
- HEIC só abre em navegadores que suportam o formato.

## Privacidade

O `Content-Security-Policy` em `index.html` faz o navegador bloquear conexões externas.
Coloque documentos reais em `privado/`, que está no `.gitignore`. **Não** os ponha em `samples/`.
