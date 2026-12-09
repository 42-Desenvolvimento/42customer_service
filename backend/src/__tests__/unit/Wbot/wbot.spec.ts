type Handler = (...args: unknown[]) => unknown;

const mockClients: any[] = [];
const mockEmit = jest.fn();
let mockDestroy: jest.Mock;
let mockInitialize: jest.Mock;

const mockClientClass = class MockClient {
  public id?: number;

  public info = { wid: { user: "5511999999999" } };

  public pupBrowser = {
    version: jest.fn().mockResolvedValue("mock-browser")
  };

  public destroy = jest.fn(() => mockDestroy());

  public getWWebVersion = jest.fn().mockResolvedValue("mock-wweb");

  public initialize = jest.fn(() => mockInitialize());

  public sendPresenceAvailable = jest.fn();

  public handlers: Record<string, Handler> = {};

  constructor() {
    mockClients.push(this);
  }

  public on(event: string, handler: Handler): this {
    this.handlers[event] = handler;
    return this;
  }
};

jest.mock("whatsapp-web.js", () => ({
  Client: mockClientClass,
  LocalAuth: jest.fn(),
  DefaultOptions: { userAgent: "mock-user-agent" }
}));

jest.mock("../../../libs/socket", () => ({
  getIO: jest.fn(() => ({ emit: mockEmit }))
}));

jest.mock("../../../services/WbotServices/SyncUnreadMessagesWbot", () =>
  jest.fn()
);

jest.mock("../../../utils/logger", () => ({
  logger: {
    error: jest.fn(),
    info: jest.fn()
  }
}));

const buildWhatsapp = () => ({
  id: 10,
  name: "support",
  tenantId: 5,
  status: "OPENING",
  session: null,
  retries: 0,
  update: jest.fn().mockResolvedValue(undefined)
});

describe("wbot session cache", () => {
  beforeEach(() => {
    jest.resetModules();
    mockClients.length = 0;
    mockEmit.mockClear();
    mockDestroy = jest.fn().mockResolvedValue(undefined);
    mockInitialize = jest.fn().mockResolvedValue(undefined);
  });

  it("removes the cached session before waiting for destroy", async () => {
    const { getWbot, initWbot, removeWbot } = await import(
      "../../../libs/wbot"
    );
    const whatsapp = buildWhatsapp();

    const initPromise = initWbot(whatsapp as any);
    const client = mockClients[0];
    await client.handlers.ready();
    await expect(initPromise).resolves.toBe(client);
    expect(getWbot(10)).toBe(client);

    let finishDestroy!: () => void;
    mockDestroy.mockImplementation(
      () =>
        new Promise<void>(resolve => {
          finishDestroy = resolve;
        })
    );

    const removal = removeWbot(10);

    expect(() => getWbot(10)).toThrow("ERR_WAPP_NOT_INITIALIZED");

    finishDestroy();
    await removal;
    expect(client.destroy).toHaveBeenCalledTimes(1);
  });

  it("rejects initialization failures", async () => {
    mockInitialize.mockRejectedValue(new Error("browser failed"));
    const { initWbot } = await import("../../../libs/wbot");

    await expect(initWbot(buildWhatsapp() as any)).rejects.toThrow(
      "browser failed"
    );
  });
});
