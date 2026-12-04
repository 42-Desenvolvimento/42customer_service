import fs from "fs";
import { MessageMedia } from "whatsapp-web.js";
import AppError from "../../../errors/AppError";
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

const makeTicket = () => ({
  id: 123,
  whatsappId: 456,
  isGroup: false,
  contact: {
    number: "5511999999999"
  },
  update: jest.fn().mockResolvedValue(undefined)
});

const makeMedia = () =>
  ({
    path: "/tmp/audio.ogg",
    filename: "audio.ogg"
  } as Express.Multer.File);

describe("SendWhatsAppMedia", () => {
  const now = 1700000000000;

  beforeEach(() => {
    jest.spyOn(Date.prototype, "getTime").mockReturnValue(now);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("deve enviar a midia, atualizar o ticket, registrar o usuario e remover o arquivo local", async () => {
    const ticket = makeTicket();
    const media = makeMedia();
    const newMedia = { mimetype: "audio/ogg" };
    const sendMessage = {
      id: {
        id: "message-id"
      }
    };
    const sendMessageMock = jest.fn().mockResolvedValue(sendMessage);

    (MessageMedia.fromFilePath as jest.Mock).mockReturnValue(newMedia);
    (GetTicketWbot as jest.Mock).mockResolvedValue({
      sendMessage: sendMessageMock
    });

    const result = await SendWhatsAppMedia({
      media,
      ticket: ticket as any,
      userId: 42
    });

    expect(result).toBe(sendMessage);
    expect(MessageMedia.fromFilePath).toHaveBeenCalledWith(media.path);
    expect(sendMessageMock).toHaveBeenCalledWith(
      "5511999999999@c.us",
      newMedia,
      { sendAudioAsVoice: true }
    );
    expect(ticket.update).toHaveBeenCalledWith({
      lastMessage: media.filename,
      lastMessageAt: now
    });
    expect(UserMessagesLog.create).toHaveBeenCalledWith({
      messageId: "message-id",
      userId: 42,
      ticketId: ticket.id
    });
    expect(fs.unlinkSync).toHaveBeenCalledWith(media.path);
    expect(StartWhatsAppSessionVerify).not.toHaveBeenCalled();
  });

  it("deve manter o envio como sucesso quando apenas o log de usuario falha", async () => {
    const ticket = makeTicket();
    const media = makeMedia();
    const sendMessage = {
      id: {
        id: "message-id"
      }
    };

    (MessageMedia.fromFilePath as jest.Mock).mockReturnValue({});
    (GetTicketWbot as jest.Mock).mockResolvedValue({
      sendMessage: jest.fn().mockResolvedValue(sendMessage)
    });
    (UserMessagesLog.create as jest.Mock).mockRejectedValue(
      new Error("log unavailable")
    );

    await expect(
      SendWhatsAppMedia({
        media,
        ticket: ticket as any,
        userId: 42
      })
    ).resolves.toBe(sendMessage);

    expect(logger.error).toHaveBeenCalledWith(
      expect.stringContaining("Error criar log mensagem")
    );
    expect(fs.unlinkSync).toHaveBeenCalledWith(media.path);
    expect(StartWhatsAppSessionVerify).not.toHaveBeenCalled();
  });

  it("deve enviar para o jid de grupo e ignorar log quando nao ha usuario", async () => {
    const ticket = {
      ...makeTicket(),
      isGroup: true
    };
    const media = makeMedia();
    const sendMessage = {
      id: {
        id: "group-message-id"
      }
    };
    const sendMessageMock = jest.fn().mockResolvedValue(sendMessage);

    (MessageMedia.fromFilePath as jest.Mock).mockReturnValue({});
    (GetTicketWbot as jest.Mock).mockResolvedValue({
      sendMessage: sendMessageMock
    });

    await expect(
      SendWhatsAppMedia({
        media,
        ticket: ticket as any,
        userId: undefined
      })
    ).resolves.toBe(sendMessage);

    expect(sendMessageMock).toHaveBeenCalledWith(
      "5511999999999@g.us",
      {},
      { sendAudioAsVoice: true }
    );
    expect(UserMessagesLog.create).not.toHaveBeenCalled();
    expect(fs.unlinkSync).toHaveBeenCalledWith(media.path);
  });

  it("deve tentar recuperar a sessao quando o envio da midia falha", async () => {
    const ticket = makeTicket();
    const media = makeMedia();
    const error = new Error("session closed");

    (MessageMedia.fromFilePath as jest.Mock).mockReturnValue({});
    (GetTicketWbot as jest.Mock).mockResolvedValue({
      sendMessage: jest.fn().mockRejectedValue(error)
    });

    await expect(
      SendWhatsAppMedia({
        media,
        ticket: ticket as any,
        userId: 42
      })
    ).rejects.toMatchObject(new AppError("ERR_SENDING_WAPP_MSG"));

    expect(StartWhatsAppSessionVerify).toHaveBeenCalledWith(
      ticket.whatsappId,
      error
    );
    expect(fs.unlinkSync).not.toHaveBeenCalled();
    expect(UserMessagesLog.create).not.toHaveBeenCalled();
  });
});
