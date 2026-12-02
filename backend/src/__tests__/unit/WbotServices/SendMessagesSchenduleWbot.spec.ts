import { Op } from "sequelize";
import SendMessagesSchenduleWbot from "../../../services/WbotServices/SendMessagesSchenduleWbot";
import Message from "../../../models/Message";

jest.mock("../../../models/Message", () => ({
  __esModule: true,
  default: {
    findAll: jest.fn()
  }
}));

jest.mock("../../../models/Ticket", () => ({
  __esModule: true,
  default: {}
}));

jest.mock("../../../models/Contact", () => ({
  __esModule: true,
  default: {}
}));

jest.mock("../../../services/WbotServices/SendMessage", () => ({
  __esModule: true,
  default: jest.fn()
}));

jest.mock("../../../helpers/SendMessageSystemProxy", () => ({
  __esModule: true,
  default: jest.fn()
}));

jest.mock("../../../utils/logger", () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn()
  }
}));

describe("SendMessagesSchenduleWbot", () => {
  const OLD_TIMEZONE = process.env.TIMEZONE;

  beforeEach(() => {
    jest.useFakeTimers("modern");
    jest.setSystemTime(new Date("2026-12-02T15:30:00.000Z"));
    process.env.TIMEZONE = "UTC";
    (Message.findAll as jest.Mock).mockResolvedValue([]);
  });

  afterEach(() => {
    jest.useRealTimers();
    process.env.TIMEZONE = OLD_TIMEZONE;
  });

  it("should only query pending scheduled messages from the last 24 hours", async () => {
    await SendMessagesSchenduleWbot();

    expect(Message.findAll).toHaveBeenCalledTimes(1);

    const [{ where }] = (Message.findAll as jest.Mock).mock.calls[0];
    expect(where).toMatchObject({
      fromMe: true,
      status: "pending",
      messageId: { [Op.is]: null }
    });

    const upperBound = where.scheduleDate[Op.lte];
    const lowerBound = where.scheduleDate[Op.gte];

    expect(upperBound).toEqual(new Date("2026-12-02T15:30:00.000Z"));
    expect(lowerBound).toEqual(new Date("2026-12-01T15:30:00.000Z"));
    expect(upperBound.getTime() - lowerBound.getTime()).toBe(
      24 * 60 * 60 * 1000
    );
  });
});
