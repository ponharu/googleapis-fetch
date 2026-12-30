import { expect, it, vi } from "vitest";
import { GoogleAuth, OAuth2Client } from "../src/index.js";

const url = new URL("https://www.googleapis.com/drive/v3/files");

it("uses the supplied client's transport and Google API restrictions", async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ files: [] }));
  const authClient = new OAuth2Client({ fetch: fetcher });
  authClient.setCredentials({ access_token: "current" });
  const auth = new GoogleAuth({ authClient });
  await expect(auth.request({ url: "https://example.org" })).rejects.toThrow("Google API URL");
  const response = await auth.request<{ files: unknown[] }>({ url });
  expect(response.data.files).toEqual([]);
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(new Headers(fetcher.mock.calls[0][1]?.headers).get("authorization")).toBe(
    "Bearer current",
  );
});

it("adds API key credentials to the same options and Headers, overriding conflicts", async () => {
  const auth = new GoogleAuth({ apiKey: "current" });
  const headers = new Headers({ "X-Goog-Api-Key": "stale", trace: "keep" });
  const options = { url, headers };
  const result = await auth.authorizeRequest(options);
  expect(result).toBe(options);
  expect(result.headers).toBe(headers);
  expect(Object.fromEntries(headers)).toEqual({ "x-goog-api-key": "current", trace: "keep" });
  expect((await auth.authorizeRequest()).headers.get("x-goog-api-key")).toBe("current");
});

it("requires explicit credentials for both methods", async () => {
  const auth = new GoogleAuth();
  await expect(auth.request({ url })).rejects.toThrow("Supply exactly one");
  await expect(auth.authorizeRequest()).rejects.toThrow("Supply exactly one");
});

it("uses the configured transport with API key credentials", async () => {
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ files: [] }));
  const auth = new GoogleAuth({ apiKey: "current", clientOptions: { fetch: fetcher } });
  const { data } = await auth.request<{ files: unknown[] }>({ url });
  expect(data.files).toEqual([]);
  expect(fetcher).toHaveBeenCalledOnce();
  expect(new Headers(fetcher.mock.calls[0][1]?.headers).get("x-goog-api-key")).toBe("current");
});
