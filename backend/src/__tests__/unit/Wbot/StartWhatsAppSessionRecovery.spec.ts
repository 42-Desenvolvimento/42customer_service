const mockEmit = jest.fn();
const mockInitWbot = jest.fn();
const mockRemoveWbot = jest.fn();
const mockWbotMessageListener = jest.fn();
const mockWbotMonitor = jest.fn();

jest.mock("../../../libs/socket", () => ({
  getIO: jest.fn(() => ({ emit: mockEmit }))
}));

jest.mock("../../../libs/wbot", () => ({
  initWbot: (...args: unknown[]) => mockInitWbot(...args),
  removeWbot: (...args: unknown[]) => mockRemoveWbot(...args)
}));

jest.mock("../../../models/Whatsapp", () => ({
  __esModule: true,
  default: {
    findByPk: jest.fn()
  }
}));

jest.mock("../../../services/WbotServices/wbotMessageListener", () => ({
  wbotMessageListener: (...args: unknown[]) => mockWbotMessageListener(...args)
}));

jest.mock("../../../services/WbotServices/wbotMonitor", () => ({
  __esModule: true,
  default: (...args: unknown[]) => mockWbotMonitor(...args)
}));

jest.mock(
  "../../../services/InstagramBotServices/StartInstaBotSession",
  () => ({
    StartInstaBotSession: jest.fn()
  })
);

jest.mock("../../../services/TbotServices/StartTbotSession", () => ({
  StartTbotSession: jest.fn()
}));

jest.mock("../../../services/WABA360/StartWaba360", () => ({
  StartWaba360: jest.fn()
}));

jest.mock(
  "../../../services/MessengerChannelServices/StartMessengerBot",
  () => ({
    StartMessengerBot: jest.fn()
  })
);

jest.mock("../../../utils/logger", () => ({
  logger: {
    error: jest.fn(),
    info: jest.fn()
  }
}));

import Whatsapp from "../../../models/Whatsapp";
import { StartWhatsAppSession } from "../../../services/WbotServices/StartWhatsAppSession";
import { StartWhatsAppSessionVerify } from "../../../services/WbotServices/StartWhatsAppSessionVerify";

const mockedFindByPk = Whatsapp.findByPk as unknown as jest.Mock;

const makeWhatsapp = () => ({
  id: 12,
  tenantId: 34,
  type: "whatsapp",
  update: jest.fn()
});

describe("WhatsApp session recovery", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("recovers modern sendSeen failures after removing the stale session", async () => {
    const calls: string[] = [];
    const whatsapp = makeWhatsapp();
    const wbot = { id: whatsapp.id };

    whatsapp.update.mockImplementation(async () => {
      calls.push("update");
    });
    mockEmit.mockImplementation(() => {
      calls.push("emit");
    });
    mockRemoveWbot.mockImplementation(async () => {
      calls.push("remove");
    });
    mockInitWbot.mockImplementation(async () => {
      calls.push("init");
      return wbot;
    });
    mockWbotMessageListener.mockImplementation(() => {
      calls.push("listener");
    });
    mockWbotMonitor.mockImplementation(() => {
      calls.push("monitor");
    });
    mockedFindByPk.mockResolvedValue(whatsapp);

    await StartWhatsAppSessionVerify(
      whatsapp.id,
      new TypeError("Cannot read properties of undefined (reading 'sendSeen')")
    );

    expect(whatsapp.update).toHaveBeenCalledWith({ status: "OPENING" });
    expect(mockEmit).toHaveBeenCalledWith(
      `${whatsapp.tenantId}:whatsappSession`,
      {
        action: "update",
        session: whatsapp
      }
    );
    expect(mockRemoveWbot).toHaveBeenCalledWith(whatsapp.id);
    expect(mockInitWbot).toHaveBeenCalledWith(whatsapp);
    expect(mockWbotMessageListener).toHaveBeenCalledWith(wbot);
    expect(mockWbotMonitor).toHaveBeenCalledWith(wbot, whatsapp);
    expect(calls).toEqual([
      "update",
      "emit",
      "remove",
      "init",
      "listener",
      "monitor"
    ]);
  });

  it("does not restart sessions for unrelated send errors", async () => {
    await StartWhatsAppSessionVerify(12, new Error("invalid number"));

    expect(mockedFindByPk).not.toHaveBeenCalled();
    expect(mockRemoveWbot).not.toHaveBeenCalled();
    expect(mockInitWbot).not.toHaveBeenCalled();
  });

  it("removes existing sessions before a normal WhatsApp start", async () => {
    const calls: string[] = [];
    const whatsapp = makeWhatsapp();
    const wbot = { id: whatsapp.id };

    whatsapp.update.mockImplementation(async () => {
      calls.push("update");
    });
    mockEmit.mockImplementation(() => {
      calls.push("emit");
    });
    mockRemoveWbot.mockImplementation(async () => {
      calls.push("remove");
    });
    mockInitWbot.mockImplementation(async () => {
      calls.push("init");
      return wbot;
    });
    mockWbotMessageListener.mockImplementation(() => {
      calls.push("listener");
    });
    mockWbotMonitor.mockImplementation(() => {
      calls.push("monitor");
    });

    await StartWhatsAppSession(whatsapp as never);

    expect(mockRemoveWbot).toHaveBeenCalledWith(whatsapp.id);
    expect(mockInitWbot).toHaveBeenCalledWith(whatsapp);
    expect(calls).toEqual([
      "update",
      "emit",
      "remove",
      "init",
      "listener",
      "monitor"
    ]);
  });
});
