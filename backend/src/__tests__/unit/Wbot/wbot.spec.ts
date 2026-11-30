let mockClients: MockClient[] = [];
let mockInitializeError: Error | undefined;
let mockDestroyResolver: (() => void) | undefined;

class MockClient {
  id!: number;
  handlers: Record<string, (...args: any[]) => any> = {};
  info = { wid: { user: "5511999999999" } };
  pupBrowser = {
    version: jest.fn().mockResolvedValue("Chrome/Test")
  };
  initialize = jest.fn(() => {
    if (mockInitializeError) {
      return Promise.reject(mockInitializeError);
    }
    return Promise.resolve();
  });
  on = jest.fn((event: string, handler: (...args: any[]) => any) => {
    this.handlers[event] = handler;
    return this;
  });
  getWWebVersion = jest.fn().mockResolvedValue("2.2409.2");
  sendPresenceAvailable = jest.fn();
  destroy = jest.fn(
    () =>
      new Promise<void>(resolve => {
        mockDestroyResolver = resolve;
      })
  );
}

jest.mock("whatsapp-web.js", () => ({
  Client: jest.fn().mockImplementation(() => {
    const client = new MockClient();
    mockClients.push(client);
    return client;
  }),
  LocalAuth: jest.fn(),
  DefaultOptions: {
    userAgent: "test-agent"
  }
}));

jest.mock("../../../libs/socket", () => ({
  getIO: () => ({ emit: jest.fn() })
}));

jest.mock("../../../services/WbotServices/SyncUnreadMessagesWbot", () => ({
  __esModule: true,
  default: jest.fn()
}));

jest.mock("../../../utils/logger", () => ({
  logger: {
    error: jest.fn(),
    info: jest.fn(),
    warn: jest.fn()
  }
}));

import { getWbot, initWbot, removeWbot } from "../../../libs/wbot";

describe("wbot session registry", () => {
  beforeEach(() => {
    mockClients = [];
    mockInitializeError = undefined;
    mockDestroyResolver = undefined;
    jest.clearAllMocks();
  });

  it("removes the session from the registry before waiting for destroy", async () => {
    const whatsapp = {
      id: 21,
      name: "support",
      tenantId: 9,
      status: "OPENING",
      session: "",
      update: jest.fn().mockResolvedValue(undefined)
    };

    const initPromise = initWbot(whatsapp as any);
    await mockClients[0].handlers.ready();
    const session = await initPromise;

    expect(getWbot(whatsapp.id)).toBe(session);

    const removePromise = removeWbot(whatsapp.id);

    expect(() => getWbot(whatsapp.id)).toThrow("ERR_WAPP_NOT_INITIALIZED");

    mockDestroyResolver?.();
    await removePromise;
    expect(mockClients[0].destroy).toHaveBeenCalledTimes(1);
  });

  it("rejects when the WhatsApp client fails to initialize", async () => {
    mockInitializeError = new Error("chromium failed");

    await expect(
      initWbot({
        id: 22,
        name: "support",
        tenantId: 9,
        status: "OPENING",
        session: ""
      } as any)
    ).rejects.toThrow("chromium failed");
  });
});
