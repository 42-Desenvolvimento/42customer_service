import { getMessengerBot } from "../../../libs/messengerBot";
import Message from "../../../models/Message";
import ShowTicketService from "../../../services/TicketServices/ShowTicketService";
import { StartWhatsAppSessionVerify } from "../../../services/WbotServices/StartWhatsAppSessionVerify";
import GetTicketWbot from "../../../helpers/GetTicketWbot";
import SetTicketMessagesAsRead from "../../../helpers/SetTicketMessagesAsRead";
import socketEmit from "../../../helpers/socketEmit";

jest.mock("../../../models/Message", () => ({
  __esModule: true,
  default: {
    update: jest.fn()
  }
}));

jest.mock("../../../helpers/GetTicketWbot", () => ({
  __esModule: true,
  default: jest.fn()
}));

jest.mock("../../../services/TicketServices/ShowTicketService", () => ({
  __esModule: true,
  default: jest.fn()
}));

jest.mock("../../../helpers/socketEmit", () => ({
  __esModule: true,
  default: jest.fn()
}));

jest.mock("../../../libs/messengerBot", () => ({
  getMessengerBot: jest.fn()
}));

jest.mock("../../../utils/logger", () => ({
  logger: {
    warn: jest.fn()
  }
}));

jest.mock("../../../services/WbotServices/StartWhatsAppSessionVerify", () => ({
  StartWhatsAppSessionVerify: jest.fn()
}));

const MessageMock = Message as unknown as { update: jest.Mock };
const GetTicketWbotMock = GetTicketWbot as jest.Mock;
const ShowTicketServiceMock = ShowTicketService as jest.Mock;
const socketEmitMock = socketEmit as jest.Mock;
const getMessengerBotMock = getMessengerBot as jest.Mock;
const StartWhatsAppSessionVerifyMock = StartWhatsAppSessionVerify as jest.Mock;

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

  const buildTicket = () =>
    ({
      id: 44,
      tenantId: 7,
      whatsappId: 99,
      channel: "whatsapp",
      isGroup: false,
      contact: {
        number: "5511888888888"
      },
      update: jest.fn().mockResolvedValue(undefined)
    } as any);

  it("marks ticket messages as read and emits the reloaded ticket", async () => {
    const ticket = buildTicket();
    const ticketReload = { id: 44, unreadMessages: 0 };
    const sendSeen = jest.fn().mockResolvedValue(undefined);

    GetTicketWbotMock.mockResolvedValue({ sendSeen });
    ShowTicketServiceMock.mockResolvedValue(ticketReload);

    await SetTicketMessagesAsRead(ticket);

    expect(MessageMock.update).toHaveBeenCalledWith(
      { read: true },
      {
        where: {
          ticketId: 44,
          read: false
        }
      }
    );
    expect(ticket.update).toHaveBeenCalledWith({ unreadMessages: 0 });
    expect(sendSeen).toHaveBeenCalledWith("5511888888888@c.us");
    expect(socketEmitMock).toHaveBeenCalledWith({
      tenantId: 7,
      type: "ticket:update",
      payload: ticketReload
    });
  });

  it("verifies the WhatsApp session when sendSeen rejects asynchronously", async () => {
    const ticket = buildTicket();
    const error = new Error("Cannot read property 'sendSeen' of undefined");
    const sendSeen = jest.fn().mockRejectedValue(error);

    GetTicketWbotMock.mockResolvedValue({ sendSeen });
    ShowTicketServiceMock.mockResolvedValue({ id: 44 });

    await SetTicketMessagesAsRead(ticket);
    await Promise.resolve();

    expect(StartWhatsAppSessionVerifyMock).toHaveBeenCalledWith(99, error);
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "não foi possível marcar como lido",
      error
    );
  });

  it("marks messenger tickets as seen through the messenger bot", async () => {
    const markSeen = jest.fn();
    const ticket = {
      ...buildTicket(),
      channel: "messenger",
      contact: {
        messengerId: "messenger-contact"
      }
    };

    getMessengerBotMock.mockReturnValue({ markSeen });
    ShowTicketServiceMock.mockResolvedValue({ id: 44 });

    await SetTicketMessagesAsRead(ticket);

    expect(markSeen).toHaveBeenCalledWith("messenger-contact");
    expect(GetTicketWbotMock).not.toHaveBeenCalled();
  });
});
