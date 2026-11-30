const mockInitWbot = jest.fn();
const mockRemoveWbot = jest.fn();
const mockFindByPk = jest.fn();
const mockEmit = jest.fn();
const mockWbotMessageListener = jest.fn();
const mockWbotMonitor = jest.fn();
const mockStartTbotSession = jest.fn();
const mockStartInstaBotSession = jest.fn();
const mockStartWaba360 = jest.fn();
const mockStartMessengerBot = jest.fn();

jest.mock("../../../libs/wbot", () => ({
  initWbot: (...args: any[]) => mockInitWbot(...args),
  removeWbot: (...args: any[]) => mockRemoveWbot(...args)
}));

jest.mock("../../../models/Whatsapp", () => ({
  __esModule: true,
  default: {
    findByPk: (...args: any[]) => mockFindByPk(...args)
  }
}));

jest.mock("../../../libs/socket", () => ({
  getIO: () => ({ emit: mockEmit })
}));

jest.mock("../../../services/WbotServices/wbotMessageListener", () => ({
  wbotMessageListener: (...args: any[]) => mockWbotMessageListener(...args)
}));

jest.mock("../../../services/WbotServices/wbotMonitor", () => ({
  __esModule: true,
  default: (...args: any[]) => mockWbotMonitor(...args)
}));

jest.mock("../../../services/TbotServices/StartTbotSession", () => ({
  StartTbotSession: (...args: any[]) => mockStartTbotSession(...args)
}));

jest.mock("../../../services/InstagramBotServices/StartInstaBotSession", () => ({
  StartInstaBotSession: (...args: any[]) => mockStartInstaBotSession(...args)
}));

jest.mock("../../../services/WABA360/StartWaba360", () => ({
  StartWaba360: (...args: any[]) => mockStartWaba360(...args)
}));

jest.mock("../../../services/MessengerChannelServices/StartMessengerBot", () => ({
  StartMessengerBot: (...args: any[]) => mockStartMessengerBot(...args)
}));

jest.mock("../../../utils/logger", () => ({
  logger: {
    error: jest.fn(),
    info: jest.fn(),
    warn: jest.fn()
  }
}));

import { StartWhatsAppSession } from "../../../services/WbotServices/StartWhatsAppSession";
import { StartWhatsAppSessionVerify } from "../../../services/WbotServices/StartWhatsAppSessionVerify";

describe("WhatsApp session recovery", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("removes a stale session before recovering from sendSeen undefined errors", async () => {
    const calls: string[] = [];
    const whatsapp = {
      id: 7,
      tenantId: 3,
      update: jest.fn().mockResolvedValue(undefined)
    };
    const wbot = { id: whatsapp.id };

    mockFindByPk.mockResolvedValue(whatsapp);
    mockRemoveWbot.mockImplementation(async () => {
      calls.push("remove");
    });
    mockInitWbot.mockImplementation(async () => {
      calls.push("init");
      return wbot;
    });

    await StartWhatsAppSessionVerify(
      whatsapp.id,
      new TypeError("Cannot read properties of undefined (reading 'sendSeen')")
    );

    expect(mockFindByPk).toHaveBeenCalledWith(whatsapp.id);
    expect(mockRemoveWbot).toHaveBeenCalledWith(whatsapp.id);
    expect(mockInitWbot).toHaveBeenCalledWith(whatsapp);
    expect(calls).toEqual(["remove", "init"]);
    expect(mockWbotMessageListener).toHaveBeenCalledWith(wbot);
    expect(mockWbotMonitor).toHaveBeenCalledWith(wbot, whatsapp);
  });

  it("does not recover for unrelated send errors", async () => {
    await StartWhatsAppSessionVerify(7, new Error("temporary network error"));

    expect(mockFindByPk).not.toHaveBeenCalled();
    expect(mockRemoveWbot).not.toHaveBeenCalled();
    expect(mockInitWbot).not.toHaveBeenCalled();
  });

  it("removes an existing WhatsApp session before starting it manually", async () => {
    const calls: string[] = [];
    const whatsapp = {
      id: 11,
      tenantId: 5,
      type: "whatsapp",
      update: jest.fn().mockResolvedValue(undefined)
    };
    const wbot = { id: whatsapp.id };

    mockRemoveWbot.mockImplementation(async () => {
      calls.push("remove");
    });
    mockInitWbot.mockImplementation(async () => {
      calls.push("init");
      return wbot;
    });

    await StartWhatsAppSession(whatsapp as any);

    expect(mockRemoveWbot).toHaveBeenCalledWith(whatsapp.id);
    expect(mockInitWbot).toHaveBeenCalledWith(whatsapp);
    expect(calls).toEqual(["remove", "init"]);
    expect(mockWbotMessageListener).toHaveBeenCalledWith(wbot);
    expect(mockWbotMonitor).toHaveBeenCalledWith(wbot, whatsapp);
  });
});
