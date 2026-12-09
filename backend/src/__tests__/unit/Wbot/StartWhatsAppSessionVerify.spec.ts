const mockCalls: string[] = [];
const mockEmit = jest.fn();
const mockWbot = { id: 7 };
const mockWhatsapp = {
  id: 7,
  tenantId: 3,
  update: jest.fn().mockResolvedValue(undefined)
};

jest.mock("../../../libs/wbot", () => ({
  initWbot: jest.fn(async () => {
    mockCalls.push("init");
    return mockWbot;
  }),
  removeWbot: jest.fn(async () => {
    mockCalls.push("remove");
  })
}));

jest.mock("../../../models/Whatsapp", () => ({
  __esModule: true,
  default: {
    findByPk: jest.fn()
  }
}));

jest.mock("../../../libs/socket", () => ({
  getIO: jest.fn(() => ({ emit: mockEmit }))
}));

jest.mock("../../../services/WbotServices/wbotMessageListener", () => ({
  wbotMessageListener: jest.fn()
}));

jest.mock("../../../services/WbotServices/wbotMonitor", () => jest.fn());

jest.mock("../../../utils/logger", () => ({
  logger: {
    error: jest.fn()
  }
}));

import { initWbot, removeWbot } from "../../../libs/wbot";
import Whatsapp from "../../../models/Whatsapp";
import { StartWhatsAppSessionVerify } from "../../../services/WbotServices/StartWhatsAppSessionVerify";
import { wbotMessageListener } from "../../../services/WbotServices/wbotMessageListener";
import wbotMonitor from "../../../services/WbotServices/wbotMonitor";

describe("StartWhatsAppSessionVerify", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCalls.length = 0;
    mockWhatsapp.update.mockResolvedValue(undefined);
    (Whatsapp.findByPk as jest.Mock).mockResolvedValue(mockWhatsapp);
  });

  it("removes the stale session before restarting after sendSeen loses its client", async () => {
    await StartWhatsAppSessionVerify(
      7,
      new TypeError(
        "Cannot read properties of undefined (reading 'sendSeen')"
      )
    );

    expect(Whatsapp.findByPk).toHaveBeenCalledWith(7);
    expect(mockWhatsapp.update).toHaveBeenCalledWith({ status: "OPENING" });
    expect(mockEmit).toHaveBeenCalledWith("3:whatsappSession", {
      action: "update",
      session: mockWhatsapp
    });
    expect(mockCalls).toEqual(["remove", "init"]);
    expect(removeWbot).toHaveBeenCalledWith(7);
    expect(initWbot).toHaveBeenCalledWith(mockWhatsapp);
    expect(wbotMessageListener).toHaveBeenCalledWith(mockWbot);
    expect(wbotMonitor).toHaveBeenCalledWith(mockWbot, mockWhatsapp);
  });

  it("does not restart for unrelated send errors", async () => {
    await StartWhatsAppSessionVerify(7, new Error("network timeout"));

    expect(Whatsapp.findByPk).not.toHaveBeenCalled();
    expect(removeWbot).not.toHaveBeenCalled();
    expect(initWbot).not.toHaveBeenCalled();
  });
});
