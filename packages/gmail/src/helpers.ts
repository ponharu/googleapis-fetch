import type { gmail_v1 } from "./index.js";
export { paginate } from "../../core/src/paginate.js";
type Gmail = gmail_v1.Gmail;

export function listUnread(
  client: Gmail,
  options: gmail_v1.Params$Resource$Users$Messages$List = {},
) {
  return client.users.messages.list({
    ...options,
    userId: options.userId ?? "me",
    labelIds: [...new Set([...(options.labelIds ?? []), "UNREAD"])],
  });
}
export function labels(client: Gmail, userId = "me") {
  return client.users.labels.list({ userId });
}
export function modifyLabels(
  client: Gmail,
  id: string,
  changes: gmail_v1.Schema$ModifyMessageRequest,
  userId = "me",
) {
  return client.users.messages.modify({ userId, id, requestBody: changes });
}
export function archive(client: Gmail, id: string, userId = "me") {
  return modifyLabels(client, id, { removeLabelIds: ["INBOX"] }, userId);
}
export function markRead(client: Gmail, id: string, userId = "me") {
  return modifyLabels(client, id, { removeLabelIds: ["UNREAD"] }, userId);
}
export function markUnread(client: Gmail, id: string, userId = "me") {
  return modifyLabels(client, id, { addLabelIds: ["UNREAD"] }, userId);
}

export interface Mail {
  to: string;
  from?: string;
  cc?: string;
  bcc?: string;
  subject: string;
  text: string;
  html?: string;
}

export function compose(mail: Mail) {
  return encodeMessage(mail);
}
export function send(client: Gmail, mail: Mail, userId = "me") {
  return client.users.messages.send({ userId, requestBody: { raw: compose(mail) } });
}

/** Pass the metadata of the message being answered and explicitly choose recipients. */
export function reply(
  client: Gmail,
  original: gmail_v1.Schema$Message,
  mail: Omit<Mail, "subject">,
  userId = "me",
) {
  const headers = original.payload?.headers ?? [];
  const get = (name: string) => headers.find((h) => h.name?.toLowerCase() === name)?.value;
  const id = get("message-id");
  if (!id || !original.threadId) throw new TypeError("Reply requires Message-ID and threadId");
  const previous = get("in-reply-to") ?? "";
  let references = get("references") ?? "";
  if (/^[ \t]*$/.test(references) && /^[ \t]*<[^<>\s\0]+>[ \t]*$/.test(previous))
    references = previous;
  const raw = encodeMessage({ ...mail, subject: get("subject") ?? "" }, [
    threadHeader("In-Reply-To", id),
    threadHeader("References", references + " " + id),
  ]);
  return client.users.messages.send({ userId, requestBody: { threadId: original.threadId, raw } });
}

function threadHeader(name: string, value: string) {
  header(name, value);
  const lines = [name + ":"];
  for (const id of value.trim().split(/(?<=>)[ \t]*(?=<)/)) {
    if (id.length > 997) throw new TypeError("Invalid " + name + " header");
    const last = lines.length - 1;
    if (lines[last].length + 1 + id.length > 78) lines.push(" " + id);
    else lines[last] += " " + id;
  }
  return lines.join("\r\n");
}

/** Attach the unmodified original from messages.get({format:"raw"}). */
export function forward(
  client: Gmail,
  original: gmail_v1.Schema$Message,
  mail: Mail,
  userId = "me",
) {
  if (!original.raw) throw new TypeError("Forward requires a raw message");
  const bytes = atob(original.raw.replaceAll("-", "+").replaceAll("_", "/"));
  const raw = encodeMessage(mail, [], bytes);
  return client.users.messages.send({ userId, requestBody: { raw } });
}

function encodeMessage(mail: Mail, extra: string[] = [], attachment?: string) {
  const headers = [header("To", mail.to)];
  if (mail.from) headers.push(header("From", mail.from));
  if (mail.cc) headers.push(header("Cc", mail.cc));
  if (mail.bcc) headers.push(header("Bcc", mail.bcc));
  header("Subject", mail.subject);
  const words = mail.subject.match(/.{1,11}/gsu)?.map((word) => "=?UTF-8?B?" + base64(word) + "?=");
  headers.push("Subject: " + (words?.join("\r\n ") ?? ""), ...extra, "MIME-Version: 1.0");
  let content = textPart("plain", mail.text);
  if (mail.html !== undefined)
    content = multipart("alternative", [content, textPart("html", mail.html)]);
  if (attachment !== undefined)
    content = multipart("mixed", [
      content,
      [
        "Content-Type: application/octet-stream",
        'Content-Disposition: attachment; filename="forwarded.eml"',
        "Content-Transfer-Encoding: base64",
        "",
        wrap(btoa(attachment)),
      ].join("\r\n"),
    ]);
  return base64([...headers, content, ""].join("\r\n"))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function header(name: string, value: string) {
  if (/[\r\n\0]/.test(value)) throw new TypeError("Invalid " + name + " header");
  return name + ": " + value;
}

function textPart(type: string, text: string) {
  return [
    "Content-Type: text/" + type + "; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    wrap(base64(text.replace(/\r\n?|\n/g, "\r\n"))),
  ].join("\r\n");
}

function multipart(type: string, parts: string[]) {
  const boundary = crypto.randomUUID();
  return [
    "Content-Type: multipart/" + type + '; boundary="' + boundary + '"',
    "",
    ...parts.map((part) => "--" + boundary + "\r\n" + part),
    "--" + boundary + "--",
  ].join("\r\n");
}

function wrap(encoded: string) {
  return encoded.match(/.{1,76}/g)?.join("\r\n") ?? "";
}
function base64(value: string) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(binary);
}
