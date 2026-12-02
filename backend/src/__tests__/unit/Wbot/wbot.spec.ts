const mockClientInstances: any[] = [];
const mockDestroy = jest.fn();
const mockInitialize = jest.fn();
const mockSendPresenceAvailable = jest.fn();
const mockSyncUnreadMessagesWbot = jest.fn();

jest.mock("whatsapp-web.js", () => {
  const { EventEmitter } = jest.requireActual("events");

  return {
    DefaultOptions: { userAgent: "test-agent" },
    LocalAuth: jest.fn(),
    Client: jest.fn().mockImplementation(() => {
      const client = new EventEmitter();
      client.initialize = mockInitialize;
      client.destroy = mockDestroy;
      client.getWWebVersion = jest.fn().mockResolvedValue("2.2409.2");
      client.pupBrowser = {
        version: jest.fn().mockResolvedValue("HeadlessChrome")
      };
      client.sendPresenceAvailable = mockSendPresenceAvailable;
      client.info = {
        wid: {
          user: "5511999999999"
        }
      };
      mockClientInstances.push(client);
      return client;
    })
  };
});

jest.mock("../../../libs/socket", () => ({
  getIO: jest.fn(() => ({ emit: jest.fn() }))
}));

jest.mock("../../../services/WbotServices/SyncUnreadMessagesWbot", () => ({
  __esModule: true,
  default: (...args: unknown[]) => mockSyncUnreadMessagesWbot(...args)
}));

jest.mock("../../../utils/logger", () => ({
  logger: {
    error: jest.fn(),
    info: jest.fn()
  }
}));

import AppError from "../../../errors/AppError";
import { getWbot, initWbot, removeWbot } from "../../../libs/wbot";

const makeWhatsapp = (id: number) => ({
  id,
  name: `session-${id}`,
  tenantId: 1,
  session: null,
  status: "OPENING",
  retries: 0,
  update: jest.fn()
});

describe("wbot session registry", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockClientInstances.length = 0;
  });

  it("rejects initWbot when the WhatsApp client initialization fails", async () => {
    const error = new Error("initialize failed");
    mockInitialize.mockRejectedValueOnce(error);

    await expect(initWbot(makeWhatsapp(101) as never)).rejects.toThrow(
      "initialize failed"
    );
  });

  it("removes a session from the registry before waiting for destroy", async () => {
    let resolveDestroy: () => void = () => {};
    mockInitialize.mockImplementationOnce(function initialize(this: any) {
      setImmediate(() => this.emit("ready"));
      return Promise.resolve();
    });
    mockDestroy.mockImplementationOnce(
      () =>
        new Promise<void>(resolve => {
          resolveDestroy = resolve;
        })
    );

    const wbot = await initWbot(makeWhatsapp(102) as never);

    expect(getWbot(102)).toBe(wbot);

    const removePromise = removeWbot(102);

    expect(() => getWbot(102)).toThrow(AppError);

    resolveDestroy();
    await removePromise;
  });
});
