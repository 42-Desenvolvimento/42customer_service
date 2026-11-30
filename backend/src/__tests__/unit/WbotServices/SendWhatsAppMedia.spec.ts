import fs from "fs";
import { MessageMedia } from "whatsapp-web.js";
import GetTicketWbot from "../../../helpers/GetTicketWbot";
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

jest.mock("../../../helpers/GetTicketWbot", () => ({
  __esModule: true,
  default: jest.fn()
}));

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

const GetTicketWbotMock = GetTicketWbot as jest.Mock;
const MessageMediaMock = MessageMedia as unknown as {
  fromFilePath: jest.Mock;
};
const UserMessagesLogMock = UserMessagesLog as unknown as {
  create: jest.Mock;
};
const fsMock = fs as unknown as {
  unlinkSync: jest.Mock;
};
const StartWhatsAppSessionVerifyMock = StartWhatsAppSessionVerify as jest.Mock;

describe("SendWhatsAppMedia", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  const buildTicket = () =>
    ({
      id: 10,
      whatsappId: 99,
      isGroup: false,
      contact: {
        number: "5511999999999"
      },
      update: jest.fn().mockResolvedValue(undefined)
    } as any);

  const media = {
    path: "/tmp/audio.ogg",
    filename: "audio.ogg"
  } as Express.Multer.File;

  it("sends media, logs the user message and removes the local file", async () => {
    const sentMessage = {
      id: {
        id: "wamid-123"
      }
    };
    const mediaMessage = { mimetype: "audio/ogg" };
    const sendMessage = jest.fn().mockResolvedValue(sentMessage);
    const ticket = buildTicket();

    GetTicketWbotMock.mockResolvedValue({ sendMessage });
    MessageMediaMock.fromFilePath.mockReturnValue(mediaMessage);

    const result = await SendWhatsAppMedia({
      media,
      ticket,
      userId: 5
    });

    expect(result).toBe(sentMessage);
    expect(MessageMediaMock.fromFilePath).toHaveBeenCalledWith(
      "/tmp/audio.ogg"
    );
    expect(sendMessage).toHaveBeenCalledWith(
      "5511999999999@c.us",
      mediaMessage,
      { sendAudioAsVoice: true }
    );
    expect(ticket.update).toHaveBeenCalledWith({
      lastMessage: "audio.ogg",
      lastMessageAt: expect.any(Number)
    });
    expect(UserMessagesLogMock.create).toHaveBeenCalledWith({
      messageId: "wamid-123",
      userId: 5,
      ticketId: 10
    });
    expect(fsMock.unlinkSync).toHaveBeenCalledWith("/tmp/audio.ogg");
  });

  it("verifies the WhatsApp session before returning a send failure", async () => {
    const originalError = new Error("session closed");
    const sendMessage = jest.fn().mockRejectedValue(originalError);
    const ticket = buildTicket();

    GetTicketWbotMock.mockResolvedValue({ sendMessage });
    MessageMediaMock.fromFilePath.mockReturnValue({ mimetype: "audio/ogg" });

    await expect(
      SendWhatsAppMedia({
        media,
        ticket,
        userId: undefined
      })
    ).rejects.toMatchObject({
      message: "ERR_SENDING_WAPP_MSG"
    });

    expect(StartWhatsAppSessionVerifyMock).toHaveBeenCalledWith(
      99,
      originalError
    );
    expect(fsMock.unlinkSync).not.toHaveBeenCalled();
  });
});
