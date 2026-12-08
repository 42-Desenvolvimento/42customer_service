import fs from "fs";
import { MessageMedia } from "whatsapp-web.js";
import GetTicketWbot from "../../helpers/GetTicketWbot";
import UserMessagesLog from "../../models/UserMessagesLog";
import SendWhatsAppMedia from "../../services/WbotServices/SendWhatsAppMedia";
import { StartWhatsAppSessionVerify } from "../../services/WbotServices/StartWhatsAppSessionVerify";
import { logger } from "../../utils/logger";

jest.mock("fs", () => ({
  unlinkSync: jest.fn()
}));

jest.mock("whatsapp-web.js", () => ({
  MessageMedia: {
    fromFilePath: jest.fn()
  }
}));

jest.mock("../../helpers/GetTicketWbot", () => jest.fn());

jest.mock("../../models/UserMessagesLog", () => ({
  create: jest.fn()
}));

jest.mock("../../services/WbotServices/StartWhatsAppSessionVerify", () => ({
  StartWhatsAppSessionVerify: jest.fn()
}));

jest.mock("../../utils/logger", () => ({
  logger: {
    error: jest.fn()
  }
}));

describe("SendWhatsAppMedia", () => {
  const media = {
    path: "/tmp/audio.ogg",
    filename: "audio.ogg"
  } as Express.Multer.File;

  const createTicket = () =>
    ({
      id: 12,
      whatsappId: 34,
      isGroup: false,
      contact: {
        number: "5511999999999"
      },
      update: jest.fn()
    } as any);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("sends media, updates the ticket, records the user log and removes the temp file", async () => {
    const ticket = createTicket();
    const newMedia = { mimetype: "audio/ogg" };
    const sendMessage = { id: { id: "wamid-123" } };
    const wbot = {
      sendMessage: jest.fn().mockResolvedValue(sendMessage)
    };

    (GetTicketWbot as jest.Mock).mockResolvedValue(wbot);
    (MessageMedia.fromFilePath as jest.Mock).mockReturnValue(newMedia);

    await expect(
      SendWhatsAppMedia({ media, ticket, userId: 56 })
    ).resolves.toBe(sendMessage);

    expect(GetTicketWbot).toHaveBeenCalledWith(ticket);
    expect(MessageMedia.fromFilePath).toHaveBeenCalledWith(media.path);
    expect(wbot.sendMessage).toHaveBeenCalledWith(
      "5511999999999@c.us",
      newMedia,
      { sendAudioAsVoice: true }
    );
    expect(ticket.update).toHaveBeenCalledWith({
      lastMessage: "audio.ogg",
      lastMessageAt: expect.any(Number)
    });
    expect(UserMessagesLog.create).toHaveBeenCalledWith({
      messageId: "wamid-123",
      userId: 56,
      ticketId: 12
    });
    expect(fs.unlinkSync).toHaveBeenCalledWith(media.path);
    expect(StartWhatsAppSessionVerify).not.toHaveBeenCalled();
  });

  it("tries to restart the WhatsApp session when sending media fails", async () => {
    const ticket = createTicket();
    const error = new Error("session closed");

    (GetTicketWbot as jest.Mock).mockResolvedValue({
      sendMessage: jest.fn().mockRejectedValue(error)
    });
    (MessageMedia.fromFilePath as jest.Mock).mockReturnValue({});

    await expect(
      SendWhatsAppMedia({ media, ticket, userId: 56 })
    ).rejects.toMatchObject({ message: "ERR_SENDING_WAPP_MSG" });

    expect(StartWhatsAppSessionVerify).toHaveBeenCalledWith(
      ticket.whatsappId,
      error
    );
    expect(logger.error).toHaveBeenCalledWith(
      `SendWhatsAppMedia | Error: ${error}`
    );
    expect(UserMessagesLog.create).not.toHaveBeenCalled();
    expect(fs.unlinkSync).not.toHaveBeenCalled();
  });
});
