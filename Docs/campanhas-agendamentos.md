# Campanhas e mensagens agendadas

Este guia documenta o fluxo de campanhas de WhatsApp e o job recorrente de
mensagens agendadas. Ele foi verificado contra os controllers, services, jobs
Bull e telas Vue existentes no projeto.

## Codepaths cobertos

Backend:

- `backend/src/controllers/CampaignController.ts`
- `backend/src/controllers/CampaignContactsController.ts`
- `backend/src/routes/campaignRoutes.ts`
- `backend/src/routes/campaignContactsRoutes.ts`
- `backend/src/services/CampaignServices/*`
- `backend/src/services/CampaignContactsServices/*`
- `backend/src/jobs/SendMessageWhatsappCampaign.ts`
- `backend/src/jobs/SendMessageSchenduled.ts`
- `backend/src/services/WbotServices/SendMessagesSchenduleWbot.ts`
- `backend/src/libs/Queue.ts`
- `backend/src/app/bull.ts`
- `backend/src/models/Campaign.ts`
- `backend/src/models/CampaignContacts.ts`
- `backend/src/services/WbotServices/helpers/HandleMsgAck.ts`

Frontend:

- `frontend/src/service/campanhas.js`
- `frontend/src/pages/campanhas/Index.vue`
- `frontend/src/pages/campanhas/ModalCampanha.vue`
- `frontend/src/pages/campanhas/ContatosCampanha.vue`

## Visao geral

Uma campanha agrupa contatos e agenda disparos via WhatsApp usando Bull. O
operador cria a campanha, associa contatos, inicia a campanha e acompanha os
contadores de ACK. Cada contato recebe uma das tres mensagens configuradas,
escolhida aleatoriamente no momento do agendamento.

O backend tambem possui um job separado para mensagens agendadas normais
(`SendMessageSchenduled`), que roda a cada minuto e processa mensagens pendentes
da tabela `Messages`.

## Fluxo de campanha

1. A UI em `pages/campanhas/ModalCampanha.vue` envia um `FormData` para
   `POST /campaigns` com nome, data de inicio, tres mensagens, sessao WhatsApp,
   delay e, opcionalmente, uma midia.
2. `CampaignController.store` exige perfil `admin`, valida campos obrigatorios
   com Yup e chama `CreateCampaignService`.
3. `CreateCampaignService` salva a campanha com status inicial `pending`. Quando
   ha midia, o nome do arquivo salvo pelo upload e usado em `mediaUrl`.
4. A tela de contatos usa filtros do relatorio de contatos e envia a selecao
   para `POST /campaigns/contacts/:campaignId`.
5. `CreateCampaignContactsService` evita contatos duplicados na mesma campanha e
   cria registros em `CampaignContacts` com `ack = 0`.
6. Ao iniciar, `POST /campaigns/start/:campaignId` chama
   `StartCampaignService`, que busca os contatos, monta um job por contato e
   adiciona todos em `Queue.add("SendMessageWhatsappCampaign", data)`.
7. `SendMessageWhatsappCampaign` obtem a sessao com `getWbot`, envia texto ou
   midia para `<numero>@c.us` e atualiza `CampaignContacts` com `messageId`,
   `body`, `messageRandom`, `mediaName`, `timestamp` e `jobId`.
8. Quando o WhatsApp emite ACK, `HandleMsgAck` procura `CampaignContacts` pelo
   `messageId` e atualiza o campo `ack`.

## Interfaces HTTP

Todas as rotas usam `isAuth`. As operacoes de escrita de campanha exigem
`req.user.profile === "admin"` no controller.

| Metodo | Rota | Uso |
| --- | --- | --- |
| `GET` | `/campaigns` | Lista campanhas do tenant do usuario autenticado. |
| `POST` | `/campaigns` | Cria campanha. Exige admin e aceita upload `medias`. |
| `PUT` | `/campaigns/:campaignId` | Atualiza campanha pendente ou cancelada. Exige admin. |
| `DELETE` | `/campaigns/:campaignId` | Remove campanha. Exige admin. |
| `POST` | `/campaigns/start/:campaignId` | Agenda os jobs de disparo. Exige admin. |
| `POST` | `/campaigns/cancel/:campaignId` | Cancela campanha e tenta remover jobs Bull. Exige admin. |
| `GET` | `/campaigns/contacts/:campaignId` | Lista contatos associados a campanha. |
| `POST` | `/campaigns/contacts/:campaignId` | Adiciona contatos. Exige admin. |
| `DELETE` | `/campaigns/contacts/:campaignId/:contactId` | Remove um contato. Exige admin. |
| `DELETE` | `/campaigns/deleteall/contacts/:campaignId` | Remove todos os contatos. Exige admin. |

Exemplo de criacao via `multipart/form-data`:

```text
POST /campaigns
Authorization: Bearer <token>

name=Reativacao dezembro
start=2026-12-10T12:00:00.000Z
message1=Ola, {name}
message2=Temos uma novidade para voce
message3=Posso te chamar no atendimento?
sessionId=1
delay=20
medias=<arquivo opcional>
```

> Observacao: o job de campanha envia `data.message` diretamente. Ao contrario
> de mensagens de atendimento e chat flow, o fluxo de campanha atual nao chama
> `pupa`; placeholders como `{name}`, `{protocol}` ou `{greeting}` nao sao
> interpolados pelo disparo de campanha.

## Estados e contadores

`Campaign.status` aceita:

- `pending`: campanha criada e ainda nao iniciada.
- `scheduled`: jobs adicionados na fila.
- `processing`: atualizado pelo hook `AfterFind` do model quando ja existe
  progresso parcial.
- `canceled`: definido por `CancelCampaignService`.
- `finished`: atualizado pelo hook `AfterFind` quando todos os contatos foram
  transacionados.

A listagem inclui contadores calculados em SQL sobre `CampaignContacts`:

- `contactsCount`: total de contatos associados.
- `pendentesEnvio`: `ack = 0`.
- `pendentesEntrega`: `ack = 1`.
- `recebidas`: `ack = 2`.
- `lidas`: `ack = 3`.

A UI tambem mostra `ack = 4` como "Reproduzido" na tela de contatos, embora os
contadores agregados da campanha contem apenas `0` a `3`.

## Agendamento e filas

### Campanhas

`StartCampaignService` usa a data `campaign.start` como ponto inicial e soma o
delay configurado para cada contato. Se `campaign.delay` nao existir, o fallback
e `20000` ms. A rota de start passa `options.delay = 2000`, mas o delay final do
job e sobrescrito por contato em `jobData.options.delay`.

O `jobId` segue o formato abaixo, incluindo a grafia atual `campaginId`:

```text
campaginId_<campaignId>_contact_<contactId>_id_<campaignContactId>
```

Essa grafia tambem e usada em `CancelCampaignService.removeJobs`; scripts de
operacao devem preservar o nome atual enquanto o codigo nao for alterado.

### Mensagens agendadas normais

Na inicializacao, `backend/src/app/bull.ts` chama:

```text
Queue.add("VerifyTicketsChatBotInactives", {})
Queue.add("SendMessageSchenduled", {})
```

`SendMessageSchenduled` possui `repeat.every = 60000`, ou seja, executa a cada
minuto. O service `SendMessagesSchenduleWbot` busca mensagens com:

- `fromMe = true`;
- `messageId IS NULL`;
- `status = "pending"`;
- `scheduleDate <= data atual`;
- `scheduleDate >= data atual - 24h`;
- ticket com status `open` ou `pending`.

Para tickets que nao sao WhatsApp, o envio passa por `SendMessageSystemProxy`.
Para WhatsApp, o envio usa `SendMessage`.

## Variaveis e dependencias operacionais

| Variavel | Uso |
| --- | --- |
| `IO_REDIS_SERVER` | Host do Redis usado por Bull, Socket.IO e outros clientes Redis. |
| `IO_REDIS_PORT` | Porta do Redis. `Queue.ts` usa `6379` como fallback. |
| `IO_REDIS_PASSWORD` | Senha opcional do Redis. |
| `IO_REDIS_DB_SESSION` | Usado por alguns clientes Redis; em cancelamento de campanha define o DB do Bull criado localmente. |
| `TIMEZONE` | Timezone do job de mensagens agendadas; fallback `America/Sao_Paulo`. |
| `BACKEND_URL` e `PROXY_PORT` | Montagem de URL publica de `Campaign.mediaUrl`. |

`Queue.ts` cria as filas Bull no Redis DB `3` fixo. O cancelamento de campanha
instancia uma fila Bull separada usando `IO_REDIS_DB_SESSION || 2`. Se esse DB
nao apontar para o mesmo banco Redis dos jobs de campanha, `removeJobs` pode nao
remover jobs ja programados, mesmo que a campanha seja marcada como `canceled`.

## Runbook rapido

### Criar e iniciar uma campanha

1. Confirme que existe uma sessao WhatsApp ativa e nao deletada.
2. Crie a campanha em `Campanhas > Adicionar`, preenchendo tres mensagens.
3. Entre em "Lista de Contatos da Campanha" e inclua contatos.
4. Volte para a listagem e clique em "Programar Envio".
5. Verifique se o status mudou para `scheduled` e se os contadores aparecem.
6. Acompanhe os logs do job `SendMessageWhatsappCampaign` e os ACKs na tela de
   contatos da campanha.

### Cancelar uma campanha

1. Use "Cancelar Campanha" na UI ou `POST /campaigns/cancel/:campaignId`.
2. Confirme se o status mudou para `canceled`.
3. Se mensagens continuarem sendo enviadas, valide se o Redis DB usado por
   `CancelCampaignService` e o mesmo DB `3` usado por `Queue.ts`.
4. Verifique tambem se os jobs possuem `jobId` com prefixo `campaginId_`.

### Investigar mensagens agendadas que nao saem

1. Confirme se o backend passou por `bullMQ started` na inicializacao.
2. Verifique Redis (`IO_REDIS_*`) e se a fila `SendMessageSchenduled` existe.
3. Confirme que `scheduleDate` esta dentro da janela de 24 horas anteriores ate
   agora, considerando `TIMEZONE`.
4. Confirme que o ticket esta `open` ou `pending`.
5. Para WhatsApp, valide se a sessao do ticket esta ativa; para outros canais,
   siga o fluxo de `SendMessageSystemProxy`.

## Cuidados e limitacoes atuais

- A UI informa que campanhas sempre sao enviadas em horario comercial e dias
  uteis, mas `StartCampaignService` nao chama o helper `nextDayHoursValid`.
  Atualmente os jobs sao calculados a partir de `campaign.start` mais o delay por
  contato.
- Campanhas nao interpolam placeholders com `pupa`. As tres mensagens sao
  persistidas e enviadas como texto literal.
- `CancelCampaignService` pode usar um DB Redis diferente do DB fixo `3` de
  `Queue.ts`; isso afeta a remocao de jobs programados.
- `Campaign.mediaUrl` monta URL publica com `BACKEND_URL:PROXY_PORT/public`.
  Ambientes atras de proxy precisam manter esses valores coerentes com a URL
  externa usada pelo frontend.
- A tela permite editar campanhas apenas em `pending` ou `canceled`; o backend
  reforca essa regra em `UpdateCampaignService`.
- `DeleteCampaignService` bloqueia exclusao fora de `pending` ou `canceled`.
  A tela tambem tenta impedir exclusao quando ha contatos vinculados, mas essa
  segunda regra nao aparece no service de exclusao atual.
