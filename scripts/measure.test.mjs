import { parseDiagnostics } from "./measure-startup.mjs";
import { expect, test } from "vitest";
import { checkRequest, median, order, deviation } from "./measure.mjs";

test("median uses numeric order and averages the middle pair", () => {
  expect(median([10, 2, 1, 6])).toBe(4);
  expect(median([10, 2, 1])).toBe(2);
});

test("each consumer runs in every position across a cycle", () => {
  const tasks = [{ pair: [1, 2] }, { pair: [3, 4] }, { pair: [5, 6] }, { pair: [7, 8] }];
  const rounds = Array.from({ length: 8 }, (_, i) => order(tasks, i));
  for (let i = 0; i < 8; i++) {
    expect(new Set(rounds.map((round) => round[i]))).toEqual(new Set([1, 2, 3, 4, 5, 6, 7, 8]));
  }
});

test("the benchmark rejects a missing request or incorrect response", async () => {
  const list = async (fetch) =>
    (
      await fetch(
        new URL("https://www.googleapis.com/calendar/v3/calendars/primary/events?maxResults=10"),
        { method: "GET" },
      )
    ).json();
  await checkRequest(list);
  await expect(checkRequest(() => ({}))).rejects.toThrow();
  await expect(
    checkRequest(async (fetch) => {
      await list(fetch);
      return { items: [] };
    }),
  ).rejects.toThrow();
});

test("median absolute deviation limits the influence of outliers", () => {
  expect(deviation([2, 3, 4, 5, 900])).toBe(1);
});

test("authenticated measurements require the expected key or bearer token", async () => {
  const list = (query, authorization) => async (fetch) =>
    (
      await fetch(
        new URL(
          "https://www.googleapis.com/calendar/v3/calendars/primary/events?maxResults=10" + query,
        ),
        { method: "GET", headers: authorization ? { authorization } : {} },
      )
    ).json();
  await checkRequest(list("&key=example-key"), "key");
  await checkRequest(list("", "Bearer example-token"), "OAuth2");
  await expect(checkRequest(list(""), "JWT")).rejects.toThrow();
  await expect(checkRequest(list("", "Bearer example-token"), "key")).rejects.toThrow();
});

test("compiler totals include loading declarations and reject missing diagnostics", () => {
  expect(parseDiagnostics("Files:  173\nCheck time: 0.01s\nTotal time:  0.32s\n")).toEqual({
    files: 173,
    totalSeconds: 0.32,
  });
  expect(() => parseDiagnostics("Files: 173\nCheck time: 0.01s\n")).toThrow();
});
