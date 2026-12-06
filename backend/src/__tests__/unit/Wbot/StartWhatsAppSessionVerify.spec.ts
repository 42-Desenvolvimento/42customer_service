import { initWbot, removeWbot } from "../../../libs/wbot";
import { getIO } from "../../../libs/socket";
import Whatsapp from "../../../models/Whatsapp";
import { wbotMessageListener } from "../../../services/WbotServices/wbotMessageListener";
import wbotMonitor from "../../../services/WbotServices/wbotMonitor";
import { StartWhatsAppSessionVerify } from "../../../services/WbotServices/StartWhatsAppSessionVerify";

jest.mock("../../../libs/wbot", () => ({
  initWbot: jest.fn(),
  removeWbot: jest.fn()
}));

jest.mock("../../../libs/socket", () => ({
  getIO: jest.fn()
}));

jest.mock("../../../models/Whatsapp", () => ({
  findByPk: jest.fn()
}));

jest.mock("../../../services/WbotServices/wbotMessageListener", () => ({
  wbotMessageListener: jest.fn()
}));

jest.mock("../../../services/WbotServices/wbotMonitor", () => jest.fn());

describe("StartWhatsAppSessionVerify", () => {
  const emit = jest.fn();
  const update = jest.fn();
  const whatsapp = {
    id: 7,
    tenantId: 3,
    update
  };
  const wbot = { id: 7 };

  beforeEach(() => {
    jest.clearAllMocks();
    (getIO as jest.Mock).mockReturnValue({ emit });
    (Whatsapp.findByPk as jest.Mock).mockResolvedValue(whatsapp);
    (initWbot as jest.Mock).mockResolvedValue(wbot);
    (removeWbot as jest.Mock).mockResolvedValue(undefined);
  });

  it("removes the stale client before restarting after sendSeen loses the session", async () => {
    const calls: string[] = [];
    (removeWbot as jest.Mock).mockImplementation(async () => {
      calls.push("remove");
    });
    (initWbot as jest.Mock).mockImplementation(async () => {
      calls.push("init");
      return wbot;
    });

    await StartWhatsAppSessionVerify(
      whatsapp.id,
      new TypeError(
        "Cannot read properties of undefined (reading 'sendSeen')"
      )
    );

    expect(update).toHaveBeenCalledWith({ status: "OPENING" });
    expect(emit).toHaveBeenCalledWith(`${whatsapp.tenantId}:whatsappSession`, {
      action: "update",
      session: whatsapp
    });
    expect(removeWbot).toHaveBeenCalledWith(whatsapp.id);
    expect(initWbot).toHaveBeenCalledWith(whatsapp);
    expect(calls).toEqual(["remove", "init"]);
    expect(wbotMessageListener).toHaveBeenCalledWith(wbot);
    expect(wbotMonitor).toHaveBeenCalledWith(wbot, whatsapp);
  });

  it("ignores errors unrelated to a broken WhatsApp session", async () => {
    await StartWhatsAppSessionVerify(whatsapp.id, new Error("rate limited"));

    expect(Whatsapp.findByPk).not.toHaveBeenCalled();
    expect(removeWbot).not.toHaveBeenCalled();
    expect(initWbot).not.toHaveBeenCalled();
  });
});
