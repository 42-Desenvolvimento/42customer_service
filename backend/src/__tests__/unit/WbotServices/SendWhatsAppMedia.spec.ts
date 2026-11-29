import fs from "fs";
import { MessageMedia } from "whatsapp-web.js";
import GetTicketWbot from "../../../helpers/GetTicketWbot";
import Ticket from "../../../models/Ticket";
import UserMessagesLog from "../../../models/UserMessagesLog";
import SendWhatsAppMedia from "../../../services/WbotServices/SendWhatsAppMedia";
import { StartWhatsAppSessionVerify } from "../../../services/WbotServices/StartWhatsAppSessionVerify";

jest.mock("fs", () => ({
  unlinkSync: jest.fn()
}));

jest.mock("whatsapp-web.js", () => ({
  MessageMedia: {
    fromFilePath: jest.fn()
  }
}));

jest.mock("../../../helpers/GetTicketWbot", () => jest.fn());

jest.mock("../../../models/UserMessagesLog", () => ({
  __esModule: true,
  default: {
    create: jest.fn()
  }
}));

jest.mock("../../../utils/logger", () => ({
  logger: {
    error: jest.fn()
  }
}));

jest.mock("../../../services/WbotServices/StartWhatsAppSessionVerify", () => ({
  StartWhatsAppSessionVerify: jest.fn()
}));

const buildTicket = () =>
  ({
    id: 11,
    whatsappId: 22,
    isGroup: false,
    contact: {
      number: "5511999999999"
    },
    update: jest.fn().mockResolvedValue(undefined)
  } as unknown as Ticket);

const media = {
  path: "/tmp/audio.ogg",
  filename: "audio.ogg"
} as Express.Multer.File;

describe("SendWhatsAppMedia", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("sends media, logs the user message and removes the temporary file", async () => {
    const ticket = buildTicket();
    const newMedia = { mimetype: "audio/ogg" };
    const sentMessage = { id: { id: "wamid.123" } };
    const sendMessage = jest.fn().mockResolvedValue(sentMessage);

    (GetTicketWbot as jest.Mock).mockResolvedValue({ sendMessage });
    (MessageMedia.fromFilePath as jest.Mock).mockReturnValue(newMedia);
    (UserMessagesLog.create as jest.Mock).mockResolvedValue({});

    await expect(
      SendWhatsAppMedia({ media, ticket, userId: 42 })
    ).resolves.toBe(sentMessage);

    expect(MessageMedia.fromFilePath).toHaveBeenCalledWith(media.path);
    expect(sendMessage).toHaveBeenCalledWith(
      "5511999999999@c.us",
      newMedia,
      { sendAudioAsVoice: true }
    );
    expect(ticket.update).toHaveBeenCalledWith({
      lastMessage: media.filename,
      lastMessageAt: expect.any(Number)
    });
    expect(UserMessagesLog.create).toHaveBeenCalledWith({
      messageId: "wamid.123",
      userId: 42,
      ticketId: 11
    });
    expect(fs.unlinkSync).toHaveBeenCalledWith(media.path);
    expect(StartWhatsAppSessionVerify).not.toHaveBeenCalled();
  });

  it("verifies the WhatsApp session before returning an error when sending fails", async () => {
    const ticket = buildTicket();
    const sendError = new Error("session closed");

    (GetTicketWbot as jest.Mock).mockResolvedValue({
      sendMessage: jest.fn().mockRejectedValue(sendError)
    });
    (MessageMedia.fromFilePath as jest.Mock).mockReturnValue({
      mimetype: "audio/ogg"
    });

    await expect(
      SendWhatsAppMedia({ media, ticket, userId: undefined })
    ).rejects.toMatchObject({ message: "ERR_SENDING_WAPP_MSG" });

    expect(StartWhatsAppSessionVerify).toHaveBeenCalledWith(22, sendError);
    expect(fs.unlinkSync).not.toHaveBeenCalled();
  });
});
