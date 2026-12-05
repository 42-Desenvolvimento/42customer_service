import { EventEmitter } from "events";

describe("wbot session registry", () => {
  beforeEach(() => {
    jest.resetModules();
  });

  it("removes a session from the registry even when destroy fails", async () => {
    const instances: any[] = [];

    jest.doMock("whatsapp-web.js", () => {
      class MockClient extends EventEmitter {
        public destroy = jest.fn().mockRejectedValue(new Error("destroy failed"));
        public getWWebVersion = jest.fn().mockResolvedValue("2.2409.2");
        public info = { wid: { user: "5511999999999" } };
        public initialize = jest.fn().mockResolvedValue(undefined);
        public pupBrowser = {
          version: jest.fn().mockResolvedValue("Chrome/120")
        };
        public sendPresenceAvailable = jest.fn();

        constructor() {
          super();
          instances.push(this);
        }
      }

      return {
        Client: MockClient,
        DefaultOptions: { userAgent: "test-agent" },
        LocalAuth: jest.fn()
      };
    });
    jest.doMock("../../../libs/socket", () => ({
      getIO: () => ({ emit: jest.fn() })
    }));
    jest.doMock(
      "../../../services/WbotServices/SyncUnreadMessagesWbot",
      () => jest.fn()
    );
    jest.doMock("../../../utils/logger", () => ({
      logger: { error: jest.fn(), info: jest.fn() }
    }));

    const { getWbot, initWbot, removeWbot } = await import(
      "../../../libs/wbot"
    );
    const whatsapp = {
      id: 42,
      name: "support",
      tenantId: 7,
      status: "OPENING",
      update: jest.fn().mockResolvedValue(undefined)
    };

    const initPromise = initWbot(whatsapp as any);
    instances[0].emit("ready");
    const session = await initPromise;

    expect(getWbot(whatsapp.id)).toBe(session);

    await removeWbot(whatsapp.id);

    expect(instances[0].destroy).toHaveBeenCalledTimes(1);
    expect(() => getWbot(whatsapp.id)).toThrow("ERR_WAPP_NOT_INITIALIZED");
  });

  it("rejects when initialize fails", async () => {
    jest.doMock("whatsapp-web.js", () => {
      class MockClient extends EventEmitter {
        public initialize = jest
          .fn()
          .mockRejectedValue(new Error("browser failed"));
      }

      return {
        Client: MockClient,
        DefaultOptions: { userAgent: "test-agent" },
        LocalAuth: jest.fn()
      };
    });
    jest.doMock("../../../libs/socket", () => ({
      getIO: () => ({ emit: jest.fn() })
    }));
    jest.doMock("../../../utils/logger", () => ({
      logger: { error: jest.fn(), info: jest.fn() }
    }));

    const { initWbot } = await import("../../../libs/wbot");

    await expect(
      initWbot({
        id: 42,
        name: "support",
        tenantId: 7,
        status: "OPENING"
      } as any)
    ).rejects.toThrow("browser failed");
  });
});
