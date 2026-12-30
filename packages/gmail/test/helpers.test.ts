import { expect, it } from "vitest";
import { gmail } from "../src/index.js";
import {
  labels,
  listUnread,
  archive,
  markRead,
  markUnread,
  compose,
  send,
  reply,
  forward,
} from "../src/helpers.js";
const mail = { to: "a@example.org", subject: "こんにちは", text: "line\ntwo" };
function decode(raw: string) {
  return atob(raw.replaceAll("-", "+").replaceAll("_", "/"));
}
it("encodes UTF-8 subject and multipart alternatives", () => {
  const mime = decode(compose({ ...mail, html: "<b>Hi</b>" }));
  expect(mime).toContain("Subject: =?UTF-8?B?44GT44KT44Gr44Gh44Gv?=");
  expect(mime).toContain("multipart/alternative");
  expect(mime).toContain(btoa("line\r\ntwo"));
  expect(mime).toContain(btoa("<b>Hi</b>"));
});
it.each(["to", "from", "cc", "bcc", "subject"])("rejects header injection via %s", (name) => {
  expect(() => compose({ ...mail, [name]: "a\r\nBcc: bad@example.org" })).toThrow("Invalid");
});
it("threads only the reply and includes the original message on forward", async () => {
  const messages: { raw: string; threadId?: string }[] = [];
  const client = gmail({
    version: "v1",
    fetch: async (_, init) => {
      messages.push(JSON.parse(init.body as string));
      return Response.json({});
    },
  });
  const original = {
    threadId: "thread",
    payload: {
      headers: [
        { name: "Message-ID", value: "<id>" },
        { name: "References", value: "<prev>" },
        { name: "Subject", value: "topic" },
      ],
    },
  };
  await send(client, mail);
  await reply(client, original, mail);
  await forward(client, { raw: btoa("original") }, mail);
  expect(messages.map((m) => m.threadId)).toEqual([undefined, "thread", undefined]);
  const mime = decode(messages[1].raw);
  expect(mime).toContain("In-Reply-To: <id>");
  expect(mime).toContain("References: <prev> <id>");
  expect(mime).toContain(btoa("topic"));
  expect(decode(messages[2].raw)).toContain(btoa("original"));
  expect(() =>
    reply(
      client,
      { ...original, payload: { headers: [{ name: "Message-ID", value: "<id>\nBad: x" }] } },
      mail,
    ),
  ).toThrow("Invalid");
});
it("filters unread messages and updates system labels", async () => {
  const changes: unknown[] = [];
  const client = gmail({
    version: "v1",
    fetch: async (url, init) => {
      if (url.pathname.endsWith("/messages"))
        expect(url.searchParams.getAll("labelIds")).toEqual(["INBOX", "UNREAD"]);
      if (init.body) changes.push(JSON.parse(init.body as string));
      return Response.json({});
    },
  });
  await labels(client);
  await listUnread(client, { labelIds: ["INBOX"] });
  await archive(client, "id");
  await markRead(client, "id");
  await markUnread(client, "id");
  expect(changes).toEqual([
    { removeLabelIds: ["INBOX"] },
    { removeLabelIds: ["UNREAD"] },
    { addLabelIds: ["UNREAD"] },
  ]);
});

it.each([1, 2, 3, 57, 14591, 14592, 14593, 32768])(
  "forwards %i binary bytes unchanged",
  async (length) => {
    const bytes = Buffer.alloc(length);
    for (let i = 0; i < length; i++) bytes[i] = (255 - i) & 255;
    const client = gmail({
      version: "v1",
      fetch: async (url, init) => {
        expect(url.pathname).toMatch(/\/users\/other\/messages\/send$/);
        expect(init.method).toBe("POST");
        const { raw } = JSON.parse(init.body as string);
        expect(raw).toMatch(/^[\w-]+$/);
        const mime = decode(raw);
        const boundary = mime.match(/multipart\/mixed; boundary="([^"]+)"/)?.[1];
        expect(mime).toContain("multipart/alternative");
        expect(mime).toContain(btoa("line\r\ntwo"));
        const attachment = mime.split(
          'filename="forwarded.eml"\r\nContent-Transfer-Encoding: base64\r\n\r\n',
        )[1];
        expect(attachment).toBe(
          bytes
            .toString("base64")
            .match(/.{1,76}/g)
            ?.join("\r\n") +
            "\r\n--" +
            boundary +
            "--\r\n",
        );
        return Response.json({});
      },
    });
    const raw = length % 2 ? bytes.toString("base64url") : bytes.toString("base64");
    await forward(
      client,
      { raw: raw.slice(0, 2) + "\r\n" + raw.slice(2) },
      { ...mail, to: "a".repeat(length % 3) + mail.to, html: "Hi" },
      "other",
    );
  },
);

it.each(["a", "a?", "a===", "YQ==YQ==", "a".repeat(19456) + "!b"])(
  "rejects malformed forwarded messages before sending",
  (raw) => {
    const client = gmail({ version: "v1" });
    expect(() => forward(client, { raw }, mail)).toThrow();
  },
);
