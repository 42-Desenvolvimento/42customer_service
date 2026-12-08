import { getMessengerBot } from "../../libs/messengerBot";
import Message from "../../models/Message";
import ShowTicketService from "../../services/TicketServices/ShowTicketService";
import { StartWhatsAppSessionVerify } from "../../services/WbotServices/StartWhatsAppSessionVerify";
import GetTicketWbot from "../../helpers/GetTicketWbot";
import SetTicketMessagesAsRead from "../../helpers/SetTicketMessagesAsRead";
import socketEmit from "../../helpers/socketEmit";

jest.mock("../../libs/messengerBot", () => ({
  getMessengerBot: jest.fn()
}));

jest.mock("../../models/Message", () => ({
  update: jest.fn()
}));

jest.mock("../../services/TicketServices/ShowTicketService", () => jest.fn());

jest.mock("../../services/WbotServices/StartWhatsAppSessionVerify", () => ({
  StartWhatsAppSessionVerify: jest.fn()
}));

jest.mock("../../helpers/GetTicketWbot", () => jest.fn());

jest.mock("../../helpers/socketEmit", () => jest.fn());

jest.mock("../../utils/logger", () => ({
  logger: {
    warn: jest.fn()
  }
}));

describe("SetTicketMessagesAsRead", () => {
  const createTicket = (overrides = {}) =>
    ({
      id: 123,
      tenantId: 7,
      whatsappId: 44,
      channel: "whatsapp",
      isGroup: false,
      contact: {
        number: "5511888888888",
        messengerId: "messenger-contact"
      },
      update: jest.fn(),
      ...overrides
    } as any);

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    (Message.update as jest.Mock).mockResolvedValue([1]);
    (ShowTicketService as jest.Mock).mockResolvedValue({
      id: 123,
      unreadMessages: 0
    });
  });

  afterEach(() => {
    (console.error as jest.Mock).mockRestore();
  });

  it("marks ticket messages as read and emits the reloaded ticket", async () => {
    const ticket = createTicket();
    const sendSeen = jest.fn().mockResolvedValue(undefined);

    (GetTicketWbot as jest.Mock).mockResolvedValue({ sendSeen });

    await SetTicketMessagesAsRead(ticket);

    expect(Message.update).toHaveBeenCalledWith(
      { read: true },
      {
        where: {
          ticketId: 123,
          read: false
        }
      }
    );
    expect(ticket.update).toHaveBeenCalledWith({ unreadMessages: 0 });
    expect(sendSeen).toHaveBeenCalledWith("5511888888888@c.us");
    expect(ShowTicketService).toHaveBeenCalledWith({ id: 123, tenantId: 7 });
    expect(socketEmit).toHaveBeenCalledWith({
      tenantId: 7,
      type: "ticket:update",
      payload: {
        id: 123,
        unreadMessages: 0
      }
    });
  });

  it("tries to restart the WhatsApp session when sendSeen rejects", async () => {
    const ticket = createTicket();
    const error = new Error("Cannot read property 'sendSeen' of undefined");
    const sendSeen = jest.fn().mockRejectedValue(error);

    (GetTicketWbot as jest.Mock).mockResolvedValue({ sendSeen });

    await SetTicketMessagesAsRead(ticket);
    await Promise.resolve();

    expect(StartWhatsAppSessionVerify).toHaveBeenCalledWith(
      ticket.whatsappId,
      error
    );
    expect(socketEmit).toHaveBeenCalled();
  });

  it("marks messenger conversations as seen through the messenger bot", async () => {
    const ticket = createTicket({ channel: "messenger" });
    const markSeen = jest.fn();

    (getMessengerBot as jest.Mock).mockReturnValue({ markSeen });

    await SetTicketMessagesAsRead(ticket);

    expect(markSeen).toHaveBeenCalledWith("messenger-contact");
    expect(GetTicketWbot).not.toHaveBeenCalled();
  });
});
