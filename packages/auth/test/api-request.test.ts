import { expect, it, vi } from "vitest";
import { OAuth2Client } from "../src/index.js";
const url = "https://www.googleapis.com/drive/v3/files";

it("sends authenticated reads with query values, headers and one recovery", async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(Response.json({ access_token: "renewed" }))
    .mockResolvedValueOnce(Response.json({ ok: true }));
  const client = new OAuth2Client({ fetch: fetcher });
  client.setCredentials({ access_token: "old", refresh_token: "refresh" });
  const { data } = await client.request<{ ok: boolean }>({
    url: new URL(url + "?a=1"),
    params: { b: ["2", "3"], timeMin: new Date(0) },
    headers: { trace: "keep" },
  });
  expect(data.ok).toBe(true);
  const [target, init] = fetcher.mock.calls[2];
  expect(target instanceof URL && target.href).toBe(
    url + "?a=1&b=2&b=3&timeMin=1970-01-01T00%3A00%3A00.000Z",
  );
  expect(init?.redirect).toBe("manual");
  expect(new Headers(init?.headers).get("authorization")).toBe("Bearer renewed");
  expect(new Headers(init?.headers).get("trace")).toBe("keep");
});

it("sends JSON once and passes errors to callbacks", async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ id: "123" }))
    .mockResolvedValueOnce(new Response(null, { status: 401 }));
  const client = new OAuth2Client({ fetch: fetcher });
  client.setCredentials({ access_token: "old", refresh_token: "refresh" });
  const callback = vi.fn();
  const options = { url, method: "post", data: { name: "demo" } };
  expect(client.request(options, callback)).toBeUndefined();
  await vi.waitFor(() =>
    expect(callback).toHaveBeenCalledWith(
      null,
      expect.objectContaining({ ok: true, data: { id: "123" } }),
    ),
  );
  expect(fetcher.mock.calls[0][1]).toMatchObject({ method: "POST", body: '{"name":"demo"}' });
  const failed = vi.fn();
  client.request(options, failed);
  await vi.waitFor(() =>
    expect(failed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ status: 401 })),
  );
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("rejects other destinations, unsupported bodies and cancelled calls before authentication", async () => {
  const client = new OAuth2Client();
  const get = vi.spyOn(client, "getRequestHeaders");
  for (const target of [
    "http://www.googleapis.com",
    "https://example.org",
    "https://www.googleapis.com:9000",
    "https://user@www.googleapis.com",
  ])
    await expect(client.request({ url: target })).rejects.toThrow("Google API URL");
  await expect(client.request({ url, method: "PUT", data: new Blob() })).rejects.toThrow("JSON");
  await expect(client.request({ url, signal: AbortSignal.abort() })).rejects.toMatchObject({
    name: "AbortError",
  });
  expect(get).not.toHaveBeenCalled();
});
