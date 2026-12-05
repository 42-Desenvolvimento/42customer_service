import fs from "fs";
import { MessageMedia } from "whatsapp-web.js";
import GetTicketWbot from "../../helpers/GetTicketWbot";
import UserMessagesLog from "../../models/UserMessagesLog";
import SendWhatsAppMedia from "../../services/WbotServices/SendWhatsAppMedia";
import { StartWhatsAppSessionVerify } from "../../services/WbotServices/StartWhatsAppSessionVerify";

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

const buildTicket = () =>
  ({
    id: 10,
    whatsappId: 20,
    isGroup: false,
    contact: {
      number: "5511999999999"
    },
    update: jest.fn().mockResolvedValue(undefined)
  } as any);

const buildMedia = () =>
  ({
    path: "/tmp/audio.ogg",
    filename: "audio.ogg"
  } as Express.Multer.File);

describe("SendWhatsAppMedia", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("sends media, logs the user message and removes the temporary file", async () => {
    const ticket = buildTicket();
    const media = buildMedia();
    const messageMedia = { mimetype: "audio/ogg" };
    const sendMessage = { id: { id: "message-id" } };
    const wbot = {
      sendMessage: jest.fn().mockResolvedValue(sendMessage)
    };

    (GetTicketWbot as jest.Mock).mockResolvedValue(wbot);
    (MessageMedia.fromFilePath as jest.Mock).mockReturnValue(messageMedia);
    (UserMessagesLog.create as jest.Mock).mockResolvedValue(undefined);

    await expect(
      SendWhatsAppMedia({ media, ticket, userId: 99 })
    ).resolves.toBe(sendMessage);

    expect(MessageMedia.fromFilePath).toHaveBeenCalledWith(media.path);
    expect(wbot.sendMessage).toHaveBeenCalledWith(
      "5511999999999@c.us",
      messageMedia,
      { sendAudioAsVoice: true }
    );
    expect(ticket.update).toHaveBeenCalledWith({
      lastMessage: "audio.ogg",
      lastMessageAt: expect.any(Number)
    });
    expect(UserMessagesLog.create).toHaveBeenCalledWith({
      messageId: "message-id",
      userId: 99,
      ticketId: 10
    });
    expect(fs.unlinkSync).toHaveBeenCalledWith(media.path);
    expect(StartWhatsAppSessionVerify).not.toHaveBeenCalled();
  });

  it("verifies the WhatsApp session and raises AppError when media sending fails", async () => {
    const ticket = buildTicket();
    const media = buildMedia();
    const sendError = new Error("session closed");
    const wbot = {
      sendMessage: jest.fn().mockRejectedValue(sendError)
    };

    (GetTicketWbot as jest.Mock).mockResolvedValue(wbot);
    (MessageMedia.fromFilePath as jest.Mock).mockReturnValue({
      mimetype: "audio/ogg"
    });

    await expect(
      SendWhatsAppMedia({ media, ticket, userId: 99 })
    ).rejects.toMatchObject({
      message: "ERR_SENDING_WAPP_MSG",
      statusCode: 400
    });

    expect(StartWhatsAppSessionVerify).toHaveBeenCalledWith(20, sendError);
    expect(fs.unlinkSync).not.toHaveBeenCalled();
  });
});
