# Fluxo de envio, leitura e notificacoes do WhatsApp

Este guia descreve o caminho verificado no codigo para envio de mensagens, marcacao de leitura, recuperacao de sessao WhatsApp e notificacoes via Socket.IO. Ele cobre principalmente os arquivos alterados recentemente em `backend/src/helpers/SetTicketMessagesAsRead.ts`, `backend/src/libs/socket.ts`, `backend/src/services/WbotServices/SendWhatsAppMedia.ts` e `backend/src/libs/decodeTokenSocket.ts`.

## Codepaths cobertos

### Backend

- `backend/src/routes/messageRoutes.ts`: expoe `GET /messages/:ticketId`, `POST /messages/:ticketId`, `POST /forward-messages/` e `DELETE /messages/:messageId`.
- `backend/src/controllers/MessageController.ts`: lista mensagens, cria mensagens do atendimento e dispara a marcacao de leitura.
- `backend/src/services/MessageServices/CreateMessageSystemService.ts`: monta o registro de mensagem, aplica templates com `pupa`, baixa midias da API externa quando necessario, envia imediatamente quando nao ha `scheduleDate` e persiste o resultado.
- `backend/src/helpers/SendMessageSystemProxy.ts`: escolhe o sender por canal. Instagram e Telegram usam seus bots; os demais caem no fluxo WhatsApp.
- `backend/src/services/WbotServices/SendWhatsAppMessage.ts`: envia texto com `whatsapp-web.js`, atualiza `lastMessage`/`lastMessageAt` e registra `UserMessagesLog` quando ha usuario.
- `backend/src/services/WbotServices/SendWhatsAppMedia.ts`: envia midia, atualiza o ticket, remove o arquivo local enviado e tenta recuperar a sessao em caso de erro.
- `backend/src/helpers/SetTicketMessagesAsRead.ts`: marca mensagens locais como lidas, zera `unreadMessages`, chama `sendSeen` no WhatsApp ou `markSeen` no Messenger e emite `ticket:update`.
- `backend/src/services/WbotServices/StartWhatsAppSessionVerify.ts`: tenta reabrir a sessao WhatsApp para erros conhecidos.
- `backend/src/libs/wbot.ts`: inicializa o client `whatsapp-web.js`, controla sessoes em memoria, publica eventos de sessao e sincroniza mensagens nao lidas.
- `backend/src/libs/socket.ts` e `backend/src/helpers/socketEmit.ts`: autenticam sockets com JWT, conectam o adapter Redis e emitem eventos por tenant.

### Frontend

- `frontend/src/utils/socket.js`: cria a conexao Socket.IO usando `process.env.VUE_URL_API` e envia o JWT no `auth.token`.
- `frontend/src/layouts/socketInitial.js`: entra no canal de notificacoes, escuta `ticketList`, `whatsappSession` e eventos de bateria.
- `frontend/src/pages/atendimento/TicketList.vue`: cria uma conexao por lista de tickets, entra em canais de status e escuta eventos de ticket/mensagem.

## Sequencia de envio pelo atendimento

1. O frontend chama `POST /messages/:ticketId` com corpo de texto e/ou arquivos no campo `medias`.
2. `MessageController.store` carrega o ticket com `ShowTicketService`, dispara `SetTicketMessagesAsRead(ticket)` e chama `CreateMessageSystemService`.
3. `CreateMessageSystemService` cria `messageData` com `tenantId`, `ticketId`, `quotedMsg`, `sendType`, `scheduleDate`, `status` e `idFront`.
4. Se a mensagem nao esta agendada, `SendMessageSystemProxy` envia a mensagem antes de persistir o registro local:
   - midia: `SendWhatsAppMedia` para WhatsApp;
   - texto: `SendWhatsAppMessage` para WhatsApp;
   - Instagram/Telegram: servicos especificos do canal.
5. O registro e criado em `Message`, o ticket recebe `lastMessage` e `lastMessageAt`, e `socketEmit` publica `chat:create` em `<tenantId>:ticketList`.

Mensagens com `scheduleDate` seguem outro caminho: elas sao persistidas como pendentes e nao sao enviadas neste ponto do fluxo. O envio agendado passa pelos jobs existentes, como `SendMessagesSchenduleWbot`.

## Marcacao de leitura

`SetTicketMessagesAsRead` executa tres acoes principais:

1. Atualiza mensagens locais do ticket para `read: true`.
2. Zera `ticket.unreadMessages`.
3. Tenta refletir a leitura no provedor:
   - WhatsApp: chama `sendSeen` com o JID montado a partir de `ticket.contact.number` e `ticket.isGroup`;
   - Messenger: chama `markSeen` com `ticket.contact.messengerId`.

Depois disso, o ticket e recarregado com `ShowTicketService` e emitido como `ticket:update`.

### Restricao importante

Em `MessageController.index` e `MessageController.store`, `SetTicketMessagesAsRead(ticket)` e chamado sem `await`. Isso significa que a resposta HTTP pode ser enviada antes de concluir `sendSeen`, `markSeen` ou o `ticket:update`. Ao depurar contadores de nao lidos ou eventos de leitura, confira logs e eventos assincronos alem da resposta da rota.

## Recuperacao de sessao WhatsApp

`StartWhatsAppSessionVerify` reabre uma sessao quando o erro contem uma das assinaturas esperadas:

- `session closed`;
- `ERR_WAPP_NOT_INITIALIZED`;
- `TypeError: Cannot read property 'sendSeen' of undefined`.

Quando ha match, o servico:

1. busca o `Whatsapp` pelo id;
2. atualiza o status para `OPENING`;
3. emite `<tenantId>:whatsappSession` com `action: "update"`;
4. chama `initWbot`;
5. registra `wbotMessageListener` e `wbotMonitor`.

### Onde a recuperacao e chamada

- `SendWhatsAppMedia` chama `StartWhatsAppSessionVerify(ticket.whatsappId, err)` no `catch`.
- `SetTicketMessagesAsRead` chama a recuperacao no `.catch` de `wbot.sendSeen`.
- `SendWhatsAppMessage` apenas registra o erro e lanca `ERR_SENDING_WAPP_MSG`; a chamada para recuperacao esta comentada.

### Limitacoes observadas

- A comparacao normaliza o erro recebido com `toLowerCase()`, mas a constante `TypeError: Cannot read property 'sendSeen' of undefined` nao e normalizada antes de `indexOf`. Essa assinatura pode nao casar como esperado.
- As sessoes de `wbot.ts` ficam em memoria no processo (`sessions: Session[]`). Reinicios de processo dependem de `StartAllWhatsAppsSessions` e do estado salvo no banco.
- No boot, `StartAllWhatsAppsSessions` nao reinicia sessoes WhatsApp com status `DISCONNECTED` ou `qrcode`.
- Recuperacao depende de Socket.IO ja estar inicializado, pois usa `getIO()`.

## Socket.IO e canais por tenant

O backend inicializa Socket.IO em `backend/src/app/index.ts` depois de subir o servidor HTTP e antes de `StartAllWhatsAppsSessions`.

### Autenticacao

- O frontend envia o JWT em `handshake.auth.token`.
- `decodeTokenSocket` valida o token com `JWT_SECRET`.
- Quando valido, `socket.ts` injeta `id`, `tenantId`, `profile` e `user` em `socket.handshake.auth`.
- Quando invalido, o backend emite `tokenInvalid:<socket.id>` e encerra a autenticacao.

### Rooms e eventos do backend

No backend, `socket.ts` registra listeners com prefixo direto do tenant:

- `<tenantId>:joinChatBox`
- `<tenantId>:joinNotification`
- `<tenantId>:joinTickets`

`socketEmit` envia eventos para a room do tenant e usa:

- `<tenantId>:ticketList` para tickets, chats e notificacoes;
- `<tenantId>:contactList` para contatos.

Eventos diretos de sessao WhatsApp usam `<tenantId>:whatsappSession`.

### Atencao ao prefixo no frontend

`socketInitial.js` usa o padrao direto, por exemplo `<tenantId>:joinNotification`.

`TicketList.vue`, entretanto, emite eventos com prefixo `tenant:<tenantId>`, como `tenant:<tenantId>:joinTickets`, e escuta `tenant:<tenantId>:ticket`. Esse formato nao corresponde aos listeners atuais de `backend/src/libs/socket.ts`, que esperam `<tenantId>:...`. Ao investigar listas de tickets que nao entram em rooms ou eventos que nao chegam nessa tela, valide primeiro esse contrato de nomes.

## Variaveis de ambiente relevantes

Configure valores adequados no ambiente; nao reutilize valores de exemplo em producao.

| Variavel | Uso |
| --- | --- |
| `JWT_SECRET` | Assinatura dos tokens usados pela API e pelo Socket.IO. |
| `IO_REDIS_SERVER`, `IO_REDIS_PORT`, `IO_REDIS_USERNAME`, `IO_REDIS_PASSWORD`, `IO_REDIS_DB_SESSION` | Redis para adapter Socket.IO, filas e clientes Redis auxiliares. |
| `CHROME_BIN` | Caminho opcional do binario Chromium/Chrome usado pelo `whatsapp-web.js`. |
| `CHROME_ARGS` | Lista separada por virgula para argumentos do Chromium; quando ausente, `wbot.ts` usa argumentos minimos. |
| `WEB_VERSION` | Versao do WhatsApp Web usada pelo `whatsapp-web.js`; fallback atual em codigo: `2.2409.2`. |
| `PORT` | Porta HTTP do backend. |
| `PROXY_PORT`, `BACKEND_URL` | Montagem de URLs publicas para midias e downloads. |
| `VUE_URL_API` | Base URL usada pelo frontend para HTTP e Socket.IO. |

## Checklist de troubleshooting

- **Mensagem de texto falha com `ERR_SENDING_WAPP_MSG`**: verifique se a sessao esta em memoria em `wbot.ts`; o sender de texto nao chama recuperacao automaticamente.
- **Midia falha e a sessao fica `OPENING`**: confira logs de `SendWhatsAppMedia`, status da sessao e eventos `<tenantId>:whatsappSession`.
- **Contador de nao lidos nao zera imediatamente**: lembre que `SetTicketMessagesAsRead` e disparado sem `await` nas rotas de mensagens.
- **Eventos de ticket nao chegam ao frontend**: compare o prefixo emitido pela tela (`tenant:<tenantId>`) com os listeners do backend (`<tenantId>`).
- **Sockets falham apos login ou renovacao de token**: confirme `JWT_SECRET`, formato do token em `localStorage` e logs de `decodeTokenSocket`.
- **Notificacoes somem em ambiente com mais de um processo**: confirme Redis (`IO_REDIS_*`) para o adapter Socket.IO.
- **Sessao nao volta no boot**: confirme se o canal esta `isActive` e se o status nao e `DISCONNECTED` ou `qrcode`.
