import fs from "fs";
import { MessageMedia } from "whatsapp-web.js";

import GetTicketWbot from "../../../helpers/GetTicketWbot";
import UserMessagesLog from "../../../models/UserMessagesLog";
import SendWhatsAppMedia from "../../../services/WbotServices/SendWhatsAppMedia";
import { StartWhatsAppSessionVerify } from "../../../services/WbotServices/StartWhatsAppSessionVerify";
import { logger } from "../../../utils/logger";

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
  create: jest.fn()
}));

jest.mock("../../../services/WbotServices/StartWhatsAppSessionVerify", () => ({
  StartWhatsAppSessionVerify: jest.fn()
}));

jest.mock("../../../utils/logger", () => ({
  logger: {
    error: jest.fn()
  }
}));

const getTicketWbotMock = GetTicketWbot as jest.MockedFunction<
  typeof GetTicketWbot
>;
const userMessagesLogCreateMock = UserMessagesLog.create as jest.Mock;
const fromFilePathMock = MessageMedia.fromFilePath as jest.Mock;
const unlinkSyncMock = fs.unlinkSync as jest.Mock;
const startWhatsAppSessionVerifyMock =
  StartWhatsAppSessionVerify as jest.MockedFunction<
    typeof StartWhatsAppSessionVerify
  >;
const loggerErrorMock = logger.error as jest.Mock;

const buildTicket = () =>
  ({
    id: 123,
    whatsappId: 456,
    isGroup: false,
    contact: {
      number: "5511999999999"
    },
    update: jest.fn()
  } as any);

const buildMedia = () =>
  ({
    path: "/tmp/audio.ogg",
    filename: "audio.ogg"
  } as Express.Multer.File);

describe("SendWhatsAppMedia", () => {
  const timestamp = 1700000000000;
  const mediaMessage = { mimetype: "audio/ogg" };
  let dateSpy: jest.SpyInstance<number, []>;

  beforeEach(() => {
    jest.clearAllMocks();
    dateSpy = jest.spyOn(Date.prototype, "getTime").mockReturnValue(timestamp);
    fromFilePathMock.mockReturnValue(mediaMessage);
  });

  afterEach(() => {
    dateSpy.mockRestore();
  });

  it("sends media, updates ticket, records user log, and removes the temp file", async () => {
    const ticket = buildTicket();
    const media = buildMedia();
    const sendMessageResult = { id: { id: "wamid.123" } };
    const sendMessage = jest.fn().mockResolvedValue(sendMessageResult);

    getTicketWbotMock.mockResolvedValue({ sendMessage } as any);

    await expect(
      SendWhatsAppMedia({ media, ticket, userId: 7 })
    ).resolves.toBe(sendMessageResult);

    expect(getTicketWbotMock).toHaveBeenCalledWith(ticket);
    expect(fromFilePathMock).toHaveBeenCalledWith(media.path);
    expect(sendMessage).toHaveBeenCalledWith(
      "5511999999999@c.us",
      mediaMessage,
      { sendAudioAsVoice: true }
    );
    expect(ticket.update).toHaveBeenCalledWith({
      lastMessage: "audio.ogg",
      lastMessageAt: timestamp
    });
    expect(userMessagesLogCreateMock).toHaveBeenCalledWith({
      messageId: "wamid.123",
      userId: 7,
      ticketId: 123
    });
    expect(unlinkSyncMock).toHaveBeenCalledWith(media.path);
    expect(startWhatsAppSessionVerifyMock).not.toHaveBeenCalled();
  });

  it("verifies the WhatsApp session before returning send failures", async () => {
    const ticket = buildTicket();
    const media = buildMedia();
    const originalError = new Error("session closed");
    const sendMessage = jest.fn().mockRejectedValue(originalError);

    getTicketWbotMock.mockResolvedValue({ sendMessage } as any);

    await expect(
      SendWhatsAppMedia({ media, ticket, userId: undefined })
    ).rejects.toMatchObject({
      message: "ERR_SENDING_WAPP_MSG",
      statusCode: 400
    });

    expect(startWhatsAppSessionVerifyMock).toHaveBeenCalledWith(
      ticket.whatsappId,
      originalError
    );
    expect(loggerErrorMock).toHaveBeenCalledWith(
      `SendWhatsAppMedia | Error: ${originalError}`
    );
    expect(unlinkSyncMock).not.toHaveBeenCalled();
  });
});
