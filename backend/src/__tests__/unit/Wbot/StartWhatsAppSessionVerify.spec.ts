describe("StartWhatsAppSessionVerify", () => {
  beforeEach(() => {
    jest.resetModules();
  });

  it.each([
    new TypeError("Cannot read properties of undefined (reading 'sendSeen')"),
    "TypeError: Cannot read property 'sendSeen' of undefined"
  ])("restarts the session after sendSeen loses the client", async error => {
    const whatsapp = {
      id: 42,
      tenantId: 7,
      update: jest.fn().mockResolvedValue(undefined)
    };
    const findByPk = jest.fn().mockResolvedValue(whatsapp);
    const initWbot = jest.fn().mockResolvedValue({ id: whatsapp.id });
    const removeWbot = jest.fn().mockResolvedValue(undefined);
    const emit = jest.fn();
    const wbotMessageListener = jest.fn();
    const wbotMonitor = jest.fn();

    jest.doMock("../../../models/Whatsapp", () => ({
      __esModule: true,
      default: { findByPk }
    }));
    jest.doMock("../../../libs/wbot", () => ({
      initWbot,
      removeWbot
    }));
    jest.doMock("../../../libs/socket", () => ({
      getIO: () => ({ emit })
    }));
    jest.doMock("../../../services/WbotServices/wbotMessageListener", () => ({
      wbotMessageListener
    }));
    jest.doMock("../../../services/WbotServices/wbotMonitor", () => ({
      __esModule: true,
      default: wbotMonitor
    }));
    jest.doMock("../../../utils/logger", () => ({
      logger: { error: jest.fn() }
    }));

    const { StartWhatsAppSessionVerify } = await import(
      "../../../services/WbotServices/StartWhatsAppSessionVerify"
    );

    await StartWhatsAppSessionVerify(whatsapp.id, error);

    expect(findByPk).toHaveBeenCalledWith(whatsapp.id);
    expect(whatsapp.update).toHaveBeenCalledWith({ status: "OPENING" });
    expect(emit).toHaveBeenCalledWith(`${whatsapp.tenantId}:whatsappSession`, {
      action: "update",
      session: whatsapp
    });
    expect(removeWbot).toHaveBeenCalledWith(whatsapp.id);
    expect(initWbot).toHaveBeenCalledWith(whatsapp);
    expect(removeWbot.mock.invocationCallOrder[0]).toBeLessThan(
      initWbot.mock.invocationCallOrder[0]
    );
    expect(wbotMessageListener).toHaveBeenCalledWith({ id: whatsapp.id });
    expect(wbotMonitor).toHaveBeenCalledWith({ id: whatsapp.id }, whatsapp);
  });
});
