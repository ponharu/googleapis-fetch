import { afterEach, expect, it, vi } from "vitest";
import { GoogleAuth, OAuth2Client } from "../src/index.js";

afterEach(() => vi.restoreAllMocks());

it("shares a failed exchange, then preserves a rotated refresh token across retries", async () => {
  const exchange = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ error: "temporarily_unavailable" }, { status: 503 }))
    .mockResolvedValueOnce(
      Response.json({ access_token: "next", refresh_token: "rotated", expires_in: 3600 }),
    )
    .mockResolvedValueOnce(Response.json({ access_token: "last", expires_in: 3600 }));
  const client = new OAuth2Client({ fetch: exchange });
  client.setCredentials({ refresh_token: "initial" });
  const notify = vi.fn();
  client.on("tokens", notify);
  const pending = await Promise.allSettled([client.getAccessToken(), client.getRequestHeaders()]);
  expect(pending.map((r) => r.status)).toEqual(["rejected", "rejected"]);
  expect(notify).not.toHaveBeenCalled();
  expect(exchange).toHaveBeenCalledOnce();
  await client.getAccessToken();
  expect(notify).toHaveBeenCalledOnce();
  client.off("tokens", notify);
  await client.refreshAccessToken();
  expect(notify).toHaveBeenCalledOnce();
  const form = exchange.mock.calls[2][1]?.body;
  if (!(form instanceof URLSearchParams)) throw new Error("Missing form");
  expect(form.get("refresh_token")).toBe("rotated");
  expect(client.credentials.refresh_token).toBe("rotated");
});

it.each([0, -1, "3600"])(
  "rejects invalid expires_in %j without replacing credentials",
  async (expires_in) => {
    const client = new OAuth2Client({
      fetch: vi
        .fn<typeof fetch>()
        .mockResolvedValue(Response.json({ access_token: "next", expires_in })),
    });
    client.setCredentials({ refresh_token: "initial" });
    await expect(client.getAccessToken()).rejects.toMatchObject({
      error: "invalid_token_response",
    });
    expect(client.credentials).toEqual({ refresh_token: "initial" });
  },
);

it("uses an explicitly supplied token without expiry until credentials are replaced", async () => {
  const exchange = vi.fn<typeof fetch>();
  const authClient = new OAuth2Client({ fetch: exchange });
  const auth = new GoogleAuth({ authClient, projectId: "demo" });
  authClient.setCredentials({ access_token: "first", refresh_token: "unused" });
  expect(await auth.getAccessToken()).toBe("first");
  authClient.setCredentials({ access_token: "second" });
  expect((await auth.getRequestHeaders()).get("authorization")).toBe("Bearer second");
  expect(await auth.getProjectId()).toBe("demo");
  expect(exchange).not.toHaveBeenCalled();
});
