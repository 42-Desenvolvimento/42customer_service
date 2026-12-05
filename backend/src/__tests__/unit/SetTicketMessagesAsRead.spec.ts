import SetTicketMessagesAsRead from "../../helpers/SetTicketMessagesAsRead";
import GetTicketWbot from "../../helpers/GetTicketWbot";
import socketEmit from "../../helpers/socketEmit";
import { getMessengerBot } from "../../libs/messengerBot";
import Message from "../../models/Message";
import ShowTicketService from "../../services/TicketServices/ShowTicketService";
import { StartWhatsAppSessionVerify } from "../../services/WbotServices/StartWhatsAppSessionVerify";

jest.mock("../../models/Message", () => ({
  update: jest.fn()
}));
jest.mock("../../helpers/GetTicketWbot", () => jest.fn());
jest.mock("../../helpers/socketEmit", () => jest.fn());
jest.mock("../../libs/messengerBot", () => ({
  getMessengerBot: jest.fn()
}));
jest.mock("../../services/TicketServices/ShowTicketService", () => jest.fn());
jest.mock("../../services/WbotServices/StartWhatsAppSessionVerify", () => ({
  StartWhatsAppSessionVerify: jest.fn()
}));
jest.mock("../../utils/logger", () => ({
  logger: {
    warn: jest.fn()
  }
}));

const buildTicket = () =>
  ({
    id: 33,
    tenantId: 44,
    whatsappId: 55,
    channel: "whatsapp",
    isGroup: false,
    contact: {
      number: "551188887777",
      messengerId: "messenger-contact"
    },
    update: jest.fn().mockResolvedValue(undefined)
  } as any);

describe("SetTicketMessagesAsRead", () => {
  let consoleErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    consoleErrorSpy = jest
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
  });

  it("marks ticket messages as read and emits the reloaded ticket", async () => {
    const ticket = buildTicket();
    const ticketReload = { id: ticket.id, unreadMessages: 0 };
    const wbot = {
      sendSeen: jest.fn().mockResolvedValue(undefined)
    };

    (Message.update as jest.Mock).mockResolvedValue(undefined);
    (GetTicketWbot as jest.Mock).mockResolvedValue(wbot);
    (ShowTicketService as jest.Mock).mockResolvedValue(ticketReload);

    await SetTicketMessagesAsRead(ticket);

    expect(Message.update).toHaveBeenCalledWith(
      { read: true },
      {
        where: {
          ticketId: 33,
          read: false
        }
      }
    );
    expect(ticket.update).toHaveBeenCalledWith({ unreadMessages: 0 });
    expect(wbot.sendSeen).toHaveBeenCalledWith("551188887777@c.us");
    expect(getMessengerBot).not.toHaveBeenCalled();
    expect(socketEmit).toHaveBeenCalledWith({
      tenantId: 44,
      type: "ticket:update",
      payload: ticketReload
    });
  });

  it("verifies the WhatsApp session when sendSeen rejects", async () => {
    const ticket = buildTicket();
    const sendSeenError = new Error("Cannot read property 'sendSeen' of undefined");
    const wbot = {
      sendSeen: jest.fn().mockRejectedValue(sendSeenError)
    };

    (Message.update as jest.Mock).mockResolvedValue(undefined);
    (GetTicketWbot as jest.Mock).mockResolvedValue(wbot);
    (ShowTicketService as jest.Mock).mockResolvedValue({ id: ticket.id });

    await SetTicketMessagesAsRead(ticket);
    await Promise.resolve();

    expect(StartWhatsAppSessionVerify).toHaveBeenCalledWith(55, sendSeenError);
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "não foi possível marcar como lido",
      sendSeenError
    );
  });
});
