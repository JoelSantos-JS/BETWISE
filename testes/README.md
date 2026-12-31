# Testar sem tocar nos dados de verdade

Quatro terminais, na pasta do projeto:

1. `firebase emulators:start --project demo-betwise --only auth,firestore`
2. `node testes/semear.mjs` (apostas fictícias; login `teste@betwise.local`, senha `teste-local-123`)
3. `node odds-servidor/exemplo/servidor.js` (odds salvas, sem pedido às casas)
4. `npm run dev:teste` e abra http://localhost:9102
