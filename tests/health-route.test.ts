import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { connect } = vi.hoisted(() => ({
  connect: vi.fn(),
}));

vi.mock("@/db", () => ({
  pool: { connect },
}));

describe("GET /api/health", () => {
  beforeEach(() => {
    vi.resetModules();
    connect.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("returns ok when the database answers", async () => {
    const release = vi.fn();
    const query = vi.fn().mockResolvedValue({ rows: [{ "?column?": 1 }] });
    connect.mockResolvedValue({ query, release });

    const { GET } = await import("../src/app/api/health/route");
    const response = await GET();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true });
    expect(query).toHaveBeenCalledWith("SET statement_timeout = 5000");
    expect(query).toHaveBeenCalledWith("select 1");
    expect(release).toHaveBeenCalledWith(true);
  });

  it("returns 503 and discards the client when the query fails", async () => {
    const release = vi.fn();
    const query = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("db down"));
    connect.mockResolvedValue({ query, release });

    const { GET } = await import("../src/app/api/health/route");
    const response = await GET();

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({ ok: false });
    expect(release).toHaveBeenCalledWith(true);
  });

  it("returns 503 when the connection never resolves", async () => {
    vi.useFakeTimers();
    connect.mockReturnValue(new Promise(() => {}));

    const { GET } = await import("../src/app/api/health/route");
    const responsePromise = GET();
    await vi.advanceTimersByTimeAsync(5_000);
    const response = await responsePromise;

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({ ok: false });
  });

  it("discards a late-connecting client after the deadline", async () => {
    vi.useFakeTimers();
    const release = vi.fn();
    let resolveConnect!: (client: { query: ReturnType<typeof vi.fn>; release: typeof release }) => void;
    connect.mockReturnValue(
      new Promise((resolve) => {
        resolveConnect = resolve;
      }),
    );

    const { GET } = await import("../src/app/api/health/route");
    const responsePromise = GET();
    await vi.advanceTimersByTimeAsync(5_000);
    const response = await responsePromise;

    expect(response.status).toBe(503);

    // The connection eventually succeeds after the health check gave up.
    const query = vi.fn();
    resolveConnect({ query, release });
    await Promise.resolve();
    await Promise.resolve();

    expect(release).toHaveBeenCalledWith(true);
  });

  it("returns 503 and discards the client when a query never resolves", async () => {
    vi.useFakeTimers();
    const release = vi.fn();
    const query = vi.fn().mockReturnValue(new Promise(() => {}));
    connect.mockResolvedValue({ query, release });

    const { GET } = await import("../src/app/api/health/route");
    const responsePromise = GET();
    await vi.advanceTimersByTimeAsync(5_000);
    const response = await responsePromise;

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({ ok: false });
    expect(release).toHaveBeenCalledWith(true);
  });
});
