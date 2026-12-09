import { Server } from "socket.io";
import decodeTokenSocket from "../../../libs/decodeTokenSocket";
import { getIO, initIO } from "../../../libs/socket";
import Chat from "../../../libs/socketChat/Chat";
import User from "../../../models/User";
import { logger } from "../../../utils/logger";

jest.mock("socket.io", () => ({
  Server: jest.fn().mockImplementation(() => ({
    adapter: jest.fn(),
    use: jest.fn(),
    on: jest.fn()
  }))
}));

jest.mock("socket.io-redis", () => ({
  __esModule: true,
  default: jest.fn(() => "redis-adapter")
}));

jest.mock("../../../libs/decodeTokenSocket", () => ({
  __esModule: true,
  default: jest.fn()
}));

jest.mock("../../../models/User", () => ({
  __esModule: true,
  default: {
    findByPk: jest.fn()
  }
}));

jest.mock("../../../libs/socketChat/Chat", () => ({
  __esModule: true,
  default: {
    register: jest.fn()
  }
}));

jest.mock("../../../utils/logger", () => ({
  logger: {
    debug: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
    warn: jest.fn()
  }
}));

type SocketMiddleware = (
  socket: {
    id: string;
    handshake: { auth: Record<string, unknown> };
    emit: jest.Mock;
  },
  next: jest.Mock
) => Promise<void>;

const getSocketAuthMiddleware = (): SocketMiddleware => {
  initIO({} as never);

  const socketServer = (Server as unknown as jest.Mock).mock.results[0].value;
  expect(socketServer.adapter).toHaveBeenCalledWith("redis-adapter");
  expect(socketServer.use).toHaveBeenCalledTimes(1);

  return socketServer.use.mock.calls[0][0];
};

const makeSocket = (token?: string) => ({
  id: "socket-1",
  handshake: {
    auth: {
      existing: "metadata",
      token
    }
  },
  emit: jest.fn()
});

describe("socket", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("should authenticate a valid token once without also sending an auth error", async () => {
    const user = { id: 12, name: "Socket User" };
    (decodeTokenSocket as jest.Mock).mockReturnValue({
      isValid: true,
      data: {
        id: 12,
        profile: "admin",
        tenantId: 34
      }
    });
    (User.findByPk as jest.Mock).mockResolvedValue(user);

    const middleware = getSocketAuthMiddleware();
    const socket = makeSocket("valid-token");
    const next = jest.fn();

    await middleware(socket, next);

    expect(User.findByPk).toHaveBeenCalledWith(12, {
      attributes: [
        "id",
        "tenantId",
        "name",
        "email",
        "profile",
        "status",
        "lastLogin",
        "lastOnline"
      ]
    });
    expect(socket.handshake.auth).toMatchObject({
      existing: "metadata",
      id: "12",
      profile: "admin",
      tenantId: "34",
      token: "valid-token",
      user
    });
    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
  });

  it("should reject an invalid token without loading a user", async () => {
    (decodeTokenSocket as jest.Mock).mockReturnValue({
      isValid: false,
      data: {
        id: "",
        profile: "",
        tenantId: 0
      }
    });

    const middleware = getSocketAuthMiddleware();
    const socket = makeSocket("invalid-token");
    const next = jest.fn();

    await middleware(socket, next);

    expect(User.findByPk).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0]).toMatchObject({
      message: "authentication error"
    });
  });

  it("should emit tokenInvalid when token decoding throws", async () => {
    (decodeTokenSocket as jest.Mock).mockImplementation(() => {
      throw new Error("jwt malformed");
    });

    const middleware = getSocketAuthMiddleware();
    const socket = makeSocket("broken-token");
    const next = jest.fn();

    await middleware(socket, next);

    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("tokenInvalid:")
    );
    expect(socket.emit).toHaveBeenCalledWith("tokenInvalid:socket-1");
    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0]).toMatchObject({
      message: "authentication error"
    });
  });

  it("should expose initialized socket server via getIO", () => {
    const socketServer = initIO({} as never);

    expect(getIO()).toBe(socketServer);
    expect(Chat.register).not.toHaveBeenCalled();
  });
});
