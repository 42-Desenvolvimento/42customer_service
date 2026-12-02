import VerifyStepsChatFlowTicket from "../../../services/ChatFlowServices/VerifyStepsChatFlowTicket";
import socketEmit from "../../../helpers/socketEmit";
import CreateMessageSystemService from "../../../services/MessageServices/CreateMessageSystemService";
import CreateLogTicketService from "../../../services/TicketServices/CreateLogTicketService";
import IsContactTest from "../../../services/ChatFlowServices/IsContactTest";

jest.mock("whatsapp-web.js", () => ({}));

jest.mock("../../../helpers/socketEmit", () => ({
  __esModule: true,
  default: jest.fn()
}));

jest.mock(
  "../../../services/MessageServices/CreateMessageSystemService",
  () => ({
    __esModule: true,
    default: jest.fn()
  })
);

jest.mock("../../../services/TicketServices/CreateLogTicketService", () => ({
  __esModule: true,
  default: jest.fn()
}));

jest.mock("../../../services/ChatFlowServices/BuildSendMessageService", () => ({
  __esModule: true,
  default: jest.fn()
}));

jest.mock("../../../services/ChatFlowServices/DefinedUserBotService", () => ({
  __esModule: true,
  default: jest.fn()
}));

jest.mock("../../../services/ChatFlowServices/IsContactTest", () => ({
  __esModule: true,
  default: jest.fn()
}));

describe("VerifyStepsChatFlowTicket", () => {
  const makeTicket = (flowConfig: any) => {
    const chatFlow = {
      celularTeste: "",
      flow: {
        nodeList: [
          {
            id: "step-1",
            conditions: [
              {
                type: "OP",
                condition: ["known-option"],
                action: 0,
                nextStepId: "step-2"
              }
            ],
            interactions: []
          },
          {
            type: "configurations",
            configurations: flowConfig
          }
        ]
      }
    };

    return {
      id: 123,
      chatFlowId: 456,
      status: "pending",
      isGroup: false,
      answered: false,
      isCreated: false,
      stepChatFlow: "step-1",
      botRetries: 2,
      tenantId: 1,
      contact: {
        number: "5511999999999"
      },
      channel: "whatsapp",
      getChatFlow: jest.fn().mockResolvedValue(chatFlow),
      update: jest.fn().mockResolvedValue(undefined)
    };
  };

  beforeEach(() => {
    (IsContactTest as jest.Mock).mockResolvedValue(false);
    (CreateLogTicketService as jest.Mock).mockResolvedValue(undefined);
    (CreateMessageSystemService as jest.Mock).mockResolvedValue(undefined);
  });

  it("should not redirect to an undefined queue when retries reach the limit without destiny", async () => {
    const ticket = makeTicket({
      maxRetryBotMessage: {
        number: 3,
        type: 1,
        destiny: null
      },
      notOptionsSelectMessage: {
        message: "Escolha uma opção válida."
      },
      welcomeMessage: {
        message: "Aguarde atendimento."
      }
    });

    await VerifyStepsChatFlowTicket(
      { body: "unknown-option", fromMe: false },
      ticket
    );

    const [updatedValues] = ticket.update.mock.calls[0];
    expect(updatedValues).not.toHaveProperty("queueId");
    expect(updatedValues).not.toHaveProperty("userId");
    expect(ticket.update).toHaveBeenCalledWith(
      expect.objectContaining({
        chatFlowId: null,
        stepChatFlow: null,
        botRetries: 0
      })
    );
    expect(CreateLogTicketService).toHaveBeenCalledWith({
      ticketId: ticket.id,
      type: "retriesLimitQueue"
    });
    expect(socketEmit).toHaveBeenCalledWith({
      tenantId: ticket.tenantId,
      type: "ticket:update",
      payload: ticket
    });
    expect(CreateMessageSystemService).toHaveBeenCalledWith(
      expect.objectContaining({
        msg: expect.objectContaining({
          body: "Aguarde atendimento.",
          sendType: "bot"
        }),
        tenantId: ticket.tenantId,
        ticket,
        status: "pending"
      })
    );
  });
});
