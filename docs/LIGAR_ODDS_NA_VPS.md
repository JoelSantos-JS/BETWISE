# Ligar as odds na VPS: guia para quem vai implementar

O BetWise tem a área **Odds** (Super Odds, Surebets, Comparador, Situação das casas), mais o servidor que lê as casas. O código está pronto. Falta ligar o servidor na VPS e colocar duas variáveis na Vercel.

```
casas de aposta  <-  odds-servidor (VPS, Node)  <-  /api/odds/* (Vercel)  <-  navegador logado
                     exige Bearer ODDS_API_TOKEN     confere o login do Firebase
```

O navegador nunca recebe o endereço nem a senha da VPS. Apostas e login continuam no Firebase, sem mudança nos dados.

## Regras do Joel

1. **Nunca ligue o servidor real no computador do Joel** (`node server.js`, `ABRIR.bat`, `conferir-casas.js`). Ele não quer que as casas bloqueiem o IP de casa. Lá, use só `odds-servidor/exemplo/servidor.js`, que não faz pedidos às casas.
2. O repositório é **público**. Senha, token, IP da VPS e arquivo `.env` não entram em commit, issue nem PR.
3. Push na `main` publica o site na Vercel. Só faça merge com o ok do Joel.
4. As cinco casas com `"coleta": null` recusam acesso automático. Deixe desligadas; não tente contornar. Se outra casa passar a recusar a VPS, desligue-a também e avise o Joel.
5. Não diminua os intervalos de leitura (`T` em `odds-servidor/lib/superodds.js`, `INTERVALO_MS` em `odds-servidor/server.js`) nem ponha `"mercados"` numa casa do `casas.json` sem o ok dele: isso aumenta os pedidos.

## Peça ao Joel antes de começar

- Acesso SSH à VPS (Linux com systemd) e o que já roda nela: porta 3000, 80 e 443 livres? Já existe Nginx ou Caddy?
- Um domínio ou subdomínio apontando para a VPS.
- Acesso ao projeto na Vercel.

## 1. VPS

Precisa do Node 20 ou mais novo instalado no sistema (`/usr/bin` ou `/usr/local/bin`; um Node do `nvm` não é visto pelo serviço). O servidor não tem dependências: não há `npm install`.

```bash
git clone https://github.com/JoelSantos-JS/BETWISE.git
cd BETWISE/odds-servidor
sudo bash vps/instalar.sh                 # copia para /opt/betwise-odds e cria a senha; não liga
```

Confira se as casas ligadas respondem ao IP da VPS:

```bash
ODDS_CONFERIR=vps node vps/conferir-casas.js ID-DA-CASA
ODDS_CONFERIR=vps node vps/conferir-casas.js todas
```

`HTTP 403` ou `429` quer dizer que a casa recusou este IP. Ligado, o servidor já deixa essa casa em pausa sozinho, mas a decisão de desligar é sua. Para desligar uma casa, ponha `"coleta": null` e um `"motivo"` em `casas.json`: vale para o comparador, as surebets e as Super Odds. Para religar, copie o valor de `"formato"` de volta para `"coleta"`. Faça isso na branch e rode o `instalar.sh` de novo.

Depois ligue:

```bash
sudo bash vps/instalar.sh --ligar
sudo journalctl -u betwise-odds -f        # a primeira busca aparece em segundos
```

Rodar `instalar.sh --ligar` de novo atualiza o código e mantém a senha. Ele também sobrescreve `casas.json` e `lib/`, então faça mudanças na branch, não direto em `/opt`.

### Dividir a VPS com outro programa

Antes de instalar, veja quem usa as portas. Nenhuma linha quer dizer que estão livres:

```bash
sudo ss -ltnp | grep -E ':(3000|80|443)\b'
```

- **Porta 3000 ocupada:** depois do `instalar.sh` sem `--ligar`, troque `PORT=3000` em `/etc/betwise-odds.env` por uma livre, como `3010`, e use a mesma no Caddy ou no Nginx.
- **Portas 80 e 443 ocupadas:** já existe um servidor web. Não instale outro: acrescente nele um site para o subdomínio das odds.

O serviço já vem com limites: 512 MB de memória, meio núcleo e a menor prioridade. Se passar da memória, só ele reinicia, a pasta `data` fica como estava e a próxima leitura das casas espera a vez dela. Depois de 5 quedas em meia hora ele para; para voltar, `sudo systemctl reset-failed betwise-odds && sudo systemctl start betwise-odds`.

```bash
systemctl status betwise-odds             # memória e processador usados
systemd-cgtop                             # uso ao vivo de todos os serviços; q sai
sudo systemctl disable --now betwise-odds # desliga e não volta ao reiniciar a VPS
```

## 2. HTTPS

O site recusa endereço `http`. Com Caddy, use `odds-servidor/vps/Caddyfile.exemplo`. Se já houver Nginx, crie um site com certificado e `proxy_pass http://127.0.0.1:3000;` (o cabeçalho `Authorization` passa sozinho). Não abra a porta 3000 no firewall.

Teste de fora da VPS, com a senha que está em `/etc/betwise-odds.env` (`sudo cat` na VPS):

```bash
read -rs ODDS_API_TOKEN                   # cole a senha e tecle Enter; ela não aparece
curl -s -o /dev/null -w '%{http_code}\n' https://SEU-DOMINIO/api/v1/estado                          # 401
curl -s -H "Authorization: Bearer $ODDS_API_TOKEN" https://SEU-DOMINIO/api/v1/estado | head -c 600  # casas e contagens
unset ODDS_API_TOKEN
```

### Pasta `data`

Guarda só `odds.json`: a última leitura e as pausas das casas. Não há histórico. Ela pode ficar na memória, desde que sobreviva a um `systemctl restart`: sem ela, o servidor esquece a pausa e lê as casas de novo na hora.
O `instalar.sh` troca o arquivo do serviço. Ajustes seus vão num complemento (`sudo systemctl edit betwise-odds`), que ele não apaga.

## 3. Vercel

Em Settings > Environment Variables, para Production e Preview:

| Nome | Valor |
| --- | --- |
| `ODDS_API_URL` | `https://SEU-DOMINIO` |
| `ODDS_API_TOKEN` | a mesma senha da VPS, marcada como Sensitive |

Nunca use `NEXT_PUBLIC_` nesses nomes. Faça um novo deploy: variável nova não vale para o deploy antigo. As outras variáveis do projeto continuam como estão.

O deploy de Preview da branch usa o **Firebase real** do Joel. Para olhar, tudo bem; não crie nem apague apostas nele. Sem as duas variáveis, a área Odds mostra "As odds ainda não estão ligadas" e o resto do site funciona.

### Golden no celular

Golden nova com odd de 1,50 a 2,00 vira aviso no celular, mesmo com o site fechado. O servidor de odds chama `/api/golden/lancou` no site com a mesma `ODDS_API_TOKEN`; o site manda o aviso só aos celulares cadastrados em Super Odds.

Na VPS, acrescente em `/etc/betwise-odds.env` o endereço do site, sem barra no fim e sem redirecionamento, e reinicie:

```bash
BETWISE_URL=https://ENDERECO-DO-SITE
```

`sudo node /opt/betwise-odds/vps/testar-golden.js` confere a ligação sem mandar aviso. Sem `BETWISE_URL`, fica desligado. A Vercel não precisa de variável nova: usa `ODDS_API_TOKEN` e `FIREBASE_SERVICE_ACCOUNT`, que o aviso de resultado já usa.

## 4. Conferir antes de avisar que está pronto

- [ ] Situação das casas: leitura recente, e nenhum aviso "Dados de exemplo".
- [ ] Super Odds: compare três odds com o site da própria casa.
- [ ] Situação das casas: "Incompleta", "Sem jogos" ou "Em pausa" dizem o que faltou em cada uma. Casa em pausa mantém as últimas odds por até 6 minutos; depois elas somem.
- [ ] Surebets e duplo green: confira cada perna na casa. Lucro acima de 5% costuma ser erro de junção de jogos.
- [ ] Comparador: abra uma liga e um jogo.
- [ ] Deslogado, `/api/odds/estado` responde 401.
- [ ] Histórico, Operação e Visão geral mostram os mesmos valores do site atual com a conta do Joel.
- [ ] Depois de algumas horas, `sudo journalctl -u betwise-odds` sem recusas repetidas.

**Voltar atrás:** `sudo systemctl disable --now betwise-odds` para os pedidos às casas; apagar as duas variáveis e refazer o deploy desliga a área Odds; reverter o merge volta o desenho antigo. Nenhum dado do Firebase muda de formato.

## O que foi testado e o que não foi

Testado no computador do Joel, com Firebase de mentira e odds de exemplo:

- Fluxos no navegador: cadastrar casa, registrar pelo formulário e por texto, finalizar, editar, excluir, exportar, meta do dia e ajuste na Operação.
- Tipos, build de produção e os testes de cálculo do site.
- O servidor real ligado com a rede para fora cortada: senha obrigatória, 401 sem ela, telas antigas fechadas e saída com erro se a porta estiver ocupada.

Não testado:

- O serviço e os limites num systemd ligado, e o proxy. O `instalar.sh` rodou num Linux com o `systemctl` de mentira. Leia o script antes de rodar.
- O servidor atual lendo as casas ao vivo. Os coletores são os do painel original, que leu as casas ao vivo em dezembro de 2026; a Bettou ficou de fora dessa leitura.
- A conta real do Joel, a Vercel, a voz e a leitura de prints por IA no desenho novo.

## Para o Joel decidir

- **Quem vê as odds:** hoje, qualquer conta logada no BetWise, e o cadastro é aberto. Para restringir, filtre o `uid` em `src/app/api/odds/[rota]/route.ts`.
- **Limite de leituras:** as 240 por minuto por pessoa valem em cada instância da Vercel, não no total. Basta para uso pessoal; se abrir para muita gente, use um contador compartilhado.
- **"Lucro do mês" diferente na Visão geral e na Operação:** já é assim no site atual. A Operação (`betNet` em `src/lib/operation-day.ts`) não soma surebet finalizada sem valor final confirmado. Não foi alterado.

## Mapa do código

| Onde | O quê |
| --- | --- |
| `odds-servidor/server.js`, `lib/api.js` | servidor e as rotas `/api/v1/*` |
| `odds-servidor/lib/adaptadores.js`, `casas.json` | leitura do resultado final (1/X/2) de cada casa |
| `odds-servidor/lib/mercados.js`, `pares.js`, `estante.js` | surebets e intervalos dos outros mercados e da NBA |
| `odds-servidor/lib/superodds.js` | vigia das Super Odds |
| `odds-servidor/vps/` | instalação, serviço, https e conferência das casas |
| `src/app/api/odds/[rota]/route.ts`, `src/lib/odds/` | ponte da Vercel para a VPS |
| `src/app/dashboard/odds/`, `src/components/odds/` | telas de Odds |
| `src/components/dashboard/use-bets-workspace.ts` | lógica das apostas, separada das telas |
| `src/components/base/`, `src/app/globals.css` | peças e cores do desenho novo |

## Ver as telas sem ligar nada

Na prévia da Vercel ou no computador, abra `/odds-exemplo`: odds salvas, sem login e sem VPS. Na produção esse endereço não existe.

## Testes

```bash
npm ci && npx tsc --noEmit && npm run build
npx tsx --test tests/*.test.ts
npm run teste:odds
```

Para abrir o site inteiro sem tocar em dados reais, siga `testes/README.md`.
