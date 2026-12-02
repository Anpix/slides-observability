# Slides Observability

Apresentação sobre os pilares da observabilidade. Parte 1: os três pilares.

Uma página web para o time: métricas, traces e logs com exemplos do nosso stack (monolito ACMS em .NET 8 no IIS com NHibernate, APIs satélite com EF Core, MassTransit/SQS e Datadog).

- **Página publicada:** https://claude.ai/artifact/FcT7vqnkYn4kHSV8xrZEiU
- **Roteiro:** https://claude.ai/artifact/LwmqmZoDWvwf7pNSDwYc1n
- 23 slides (mais o 13b, opcional), cerca de 30 min de apresentação e 15 de perguntas.

![Slide 13: trace real da Auditoria](docs/slide-13.png)

## Como apresentar

| Tecla | O que faz |
|---|---|
| ← → (ou espaço, PageUp/PageDown) | Slide anterior e próximo |
| F | Tela cheia (a barra some até o mouse mexer) |
| N | Liga e desliga o modo Apresentador (só para o dono) |
| Home / End | Primeiro e último slide |

No celular, deslize para os lados.

### Os três modos

1. **Apresentador** (só o dono da página): mostra as notas e transmite o slide atual e os cliques dos slides interativos (13 e 20).
2. **Navegar sozinho:** cada pessoa anda no seu ritmo.
3. **Acompanhar:** a tela segue o apresentador em tempo real. Quem mexer em algo sai para "Navegar sozinho" e pode clicar em "Voltar para o apresentador".

Quem abre o link enquanto o apresentador está ao vivo já entra em Acompanhar.

### Sem internet

A página continua funcionando no notebook do apresentador: navegação, animação e slides interativos são locais. Só a sincronização e a enquete param até a conexão voltar. As notas ficam guardadas no navegador depois da primeira vez que carregam.

### Enquete (slide 17)

Votar grava um documento por pessoa no banco da página. Para votar, a pessoa precisa de acesso de **colaborador** (Contributor) ou entrar por um link da organização; quem tem só leitura vê os resultados mas não vota. O dono tem o botão "Zerar votos".

## Estrutura

```
src/deck.html            estilos e slides (marcadores /*ENGINE*/ e /*APP*/)
src/app.js               navegação, modos, sincronização, enquete, slides 13 e 20
src/opening-engine.js    animação de abertura (gerada do projeto do After Effects)
notes/notas.json         notas do apresentador (vão para o banco da página, não para o HTML)
build.mjs                junta tudo em dist/ (npm run build)
package.json             scripts npm (sem dependências)
dist/observabilidade.html  a página pronta
```

## Alterar e publicar

1. Edite os arquivos em `src/` e rode `npm run build` (Node 18 ou mais novo, sem `npm install`).
2. Abra `dist/observabilidade.html` no navegador para conferir (sem sincronização, que só existe na página publicada).
3. Peça ao Claude para republicar `dist/observabilidade.html` no mesmo link.

As notas ficam fora do HTML de propósito: o banco da página só deixa o dono lê-las. Depois de mudar `notes/notas.json`, peça ao Claude para gravar o arquivo no documento `notes/all` da página.

## Versão no Firebase (observability.anpix.dev)

O build também gera `dist/site/index.html`, a mesma página com `src/firebase-backend.js`, que implementa `window.claude.use('db' | 'user' | 'room')` em cima do Firestore e do Firebase Auth. O `app.js` é o mesmo nas duas versões.

- Quem abre a página entra com login anônimo: navega, acompanha e vota (um voto por navegador).
- O apresentador abre `https://observability.anpix.dev/?entrar` e entra com Google. A conta só vira apresentador se existir o documento `owners/{uid}` no Firestore.
- No mesmo painel do `?entrar`, o apresentador usa "Enviar notas" para gravar `notes/notas.json` em `notes/all`.
- As permissões estão em `firestore.rules`.

Publicar: `npm run deploy` (roda o build e depois `firebase deploy`).

## Dados

- Slides 13 e 13b: traces reais de produção no Datadog (01/12/2026). Só o cenário "Com carga em lote" do 13 é ilustrativo.
- Slide 22: números reais do Datadog em 01/12/2026.
- Slides 9, 11, 14, 18 e 20: dados ilustrativos montados a partir do caso do 7vote.
