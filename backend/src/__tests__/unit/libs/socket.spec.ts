jest.mock("socket.io", () => {
  const serverInstances: any[] = [];

  const Server = jest.fn().mockImplementation(() => {
    const instance = {
      adapter: jest.fn(),
      on: jest.fn(),
      use: jest.fn()
    };

    serverInstances.push(instance);
    return instance;
  });

  return {
    Server,
    __serverInstances: serverInstances
  };
});

jest.mock("socket.io-redis", () => jest.fn(() => "redis-adapter"));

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
    info: jest.fn(),
    warn: jest.fn()
  }
}));

import socketRedis from "socket.io-redis";
import decodeTokenSocket from "../../../libs/decodeTokenSocket";
import User from "../../../models/User";
import { initIO } from "../../../libs/socket";

const socketIoMock = jest.requireMock("socket.io") as {
  Server: jest.Mock;
  __serverInstances: Array<{
    adapter: jest.Mock;
    on: jest.Mock;
    use: jest.Mock;
  }>;
};

const decodeTokenSocketMock = decodeTokenSocket as jest.Mock;
const findUserByPkMock = User.findByPk as jest.Mock;
const socketRedisMock = socketRedis as unknown as jest.Mock;

const initSocketMiddleware = () => {
  initIO({} as any);

  const server = socketIoMock.__serverInstances[0];
  return server.use.mock.calls[0][0];
};

describe("libs/socket", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    socketIoMock.__serverInstances.length = 0;
    socketRedisMock.mockReturnValue("redis-adapter");
  });

  it("authenticates a valid token without also rejecting the socket", async () => {
    const user = {
      id: 7,
      tenantId: 3,
      name: "Socket User",
      email: "socket@example.com"
    };
    const socket = {
      id: "socket-1",
      emit: jest.fn(),
      handshake: {
        auth: {
          token: "valid-token",
          client: "web"
        }
      }
    };
    const next = jest.fn();

    decodeTokenSocketMock.mockReturnValue({
      isValid: true,
      data: {
        id: 7,
        profile: "admin",
        tenantId: 3
      }
    });
    findUserByPkMock.mockResolvedValue(user);

    const middleware = initSocketMiddleware();
    await middleware(socket, next);

    expect(decodeTokenSocketMock).toHaveBeenCalledWith("valid-token");
    expect(findUserByPkMock).toHaveBeenCalledWith(7, {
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
      token: "valid-token",
      client: "web",
      id: "7",
      tenantId: "3",
      profile: "admin",
      user
    });
    expect(next).toHaveBeenCalledTimes(1);
    expect(next).toHaveBeenCalledWith();
  });

  it("rejects an invalid token once and skips the user lookup", async () => {
    const socket = {
      id: "socket-2",
      emit: jest.fn(),
      handshake: {
        auth: {
          token: "invalid-token"
        }
      }
    };
    const next = jest.fn();

    decodeTokenSocketMock.mockReturnValue({
      isValid: false,
      data: {
        id: "",
        profile: "",
        tenantId: ""
      }
    });

    const middleware = initSocketMiddleware();
    await middleware(socket, next);

    expect(findUserByPkMock).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0]).toEqual(new Error("authentication error"));
    expect(socket.emit).not.toHaveBeenCalled();
  });
});
