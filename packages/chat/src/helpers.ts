import type { chat_v1 } from "./index.js";
export { paginate } from "../../core/src/paginate.js";

export function reply(client: chat_v1.Chat, parent: string, threadName: string, text: string) {
  return client.spaces.messages.create({
    parent,
    messageReplyOption: "REPLY_MESSAGE_OR_FAIL",
    requestBody: { thread: { name: threadName }, text },
  });
}
