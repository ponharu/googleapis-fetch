# Optional helpers

Import helpers from the service package's `/helpers` entry point. The main
entry point stays independent. Each of the six modules below exports
`paginate`, a lazy iterator over response bodies. Always include
`nextPageToken` when selecting response fields. For conditional reads, resolve a 304
response to a cached page before returning it to `paginate`. The iterator rejects
a 304 because it has no page data or continuation token.

```ts
import { gmail } from "@ponharu/googleapis-fetch-gmail";
import { listUnread, paginate } from "@ponharu/googleapis-fetch-gmail/helpers";

const client = gmail({ version: "v1", auth });
for await (const page of paginate((pageToken) => listUnread(client, { pageToken }))) {
  for (const message of page.messages ?? []) console.log(message.id);
}
```

## Gmail

Use `labels(client)` to list labels, `modifyLabels(client, id, changes)` to
edit a message's labels or `archive`, `markRead` and `markUnread` with a
client and message ID. The mailbox defaults to `me`.

`compose({ to, subject, text, html })` returns a base64url MIME message.
HTML is optional. `send(client, mail)` sends it. Supply trusted recipient
headers, including any desired cc and bcc. For `reply(client, original, mail)`,
load the original with format `metadata` including Message-ID, References
and Subject. Choose the reply recipient explicitly. The helper keeps the
original subject and thread. For `forward(client, original, mail)`, use
format `raw`. The entire original, including headers and attachments, is
attached as forwarded.eml to a new message.

## Drive

Use `upload(client, metadata, blob)`, `replace(client, fileId, blob)` and
`move(client, fileId, parentId)`. For binary files, `download` and
`downloadStream` accept the client, file ID and optional HTTP range
(e.g. `bytes=0-1023`). Check the response status for partial content.

```ts
import { startResumable, resumeUpload } from "@ponharu/googleapis-fetch-drive/helpers";

const session = await startResumable(client, { name: "report.pdf" }, blob);
const file = await resumeUpload(session, blob, { signal });
```

Keep the session URL private. Reuse it with the same blob after an interruption.
Only pass trusted session URLs. Initialization uses the client's credentials
and defaults to Google's upload endpoint. Pass a fourth argument to override
the upload root. Chunk transfers use Fetch directly with the session URL.
Pass a custom fetch function in the resume options if needed. Set chunkSize
in multiples of 256 KiB. An expired session requires a fresh upload.

## Calendar

`watch(client, calendarId, { id, address })` starts a webhook channel.
Retain the channel ID and returned resource ID for
`stopWatch(client, id, resourceId)`. Renew before expiration.

`sync(client, calendarId, { syncToken })` reads all pages. Omit syncToken
for an initial sync. Replace the local collection when fullSync is true,
including after token expiry. Otherwise apply changed events and remove
cancelled events. In both modes, retain cancelled exceptions to hide the appropriate recurring event instances. Persist nextSyncToken after applying the result. Keep
other query options consistent across calls.

## Tasks, Chat and People

- Tasks: `complete(client, tasklist, task)` and `reopen(client, tasklist, task)`.
- Chat: `reply(client, spaceName, threadName, text)` fails if the thread cannot be used.
- People: await `warmup(client, readMask)` before searching contacts.
