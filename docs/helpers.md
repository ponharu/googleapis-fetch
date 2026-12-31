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
load the original with format `metadata` including Message-ID, References,
In-Reply-To and Subject. Choose the reply recipient explicitly. The helper
keeps the original subject and thread. If References is absent, a single
identifier in In-Reply-To starts the reference chain. Long chains are folded
between identifiers. For `forward(client, original, mail)`, use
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

To replace content while keeping the file ID, use
`startResumableUpdate(client, fileId, metadata, blob, uploadRoot?)` from the
same module. Pass `{}` to leave metadata unchanged. Use the returned session
with `resumeUpload` as above.

Keep the session URL private. Reuse it with the same blob after an interruption.
Only pass trusted session URLs. Initialization uses the client's credentials
and defaults to Google's upload endpoint. To override the upload root, pass it as
the fourth argument to `startResumable` or the fifth to `startResumableUpdate`.
Chunk transfers use Fetch directly with the session URL.
Pass a custom fetch function in the resume options if needed. Set chunkSize
in multiples of 256 KiB.

After a network failure or HTTP 5xx, `resumeUpload` checks the session before
sending more data. It retries failed checks and resumes at the first byte
Drive has not acknowledged. Failures and chunks that make no progress share
three retries (100, 200, then 400 ms). Progress resets this limit. A valid
`Retry-After` in seconds or HTTP date replaces the delay. If it exceeds 60
seconds, the helper stops so you can wait before calling it again.

A successful HTTP response confirms completion even if the file metadata
cannot be read. In that case the helper makes up to three status probes
using the delays above. It sends no more file data. If the probes fail or
the session reports an incomplete or expired upload, the helper throws
`UploadMetadataError`. Check the uploaded file in Drive before starting
another upload to avoid creating a duplicate.

Pass an abort signal to cancel transfers and waits. If an unfinished upload
stops due to cancellation or retry exhaustion, call `resumeUpload` with the
same session and blob and a fresh signal. For [HTTP 4xx errors](https://developers.google.com/workspace/drive/api/guides/manage-uploads#errors),
including an expired session (404) or a rate limit (429), resolve the cause
and start a new session with the same helper. These retries apply only to `resumeUpload`.

### Resuming from object storage

Both session starters and `resumeUpload` also accept a `RangeSource`. Supply a nonnegative safe integer
`size` in bytes, an optional MIME `type`, a stable nonempty `version` and an
async `read(start, end, signal)`. Return `{ bytes, version }` with an
`ArrayBuffer` covering start (inclusive) through end (exclusive) and the
version observed when reading. Each read must be repeatable at any byte
offset. The helper reads one chunk at a time (8 MiB by default). It never
reads for probes or empty objects. Source errors, wrong lengths and changed
versions stop the transfer before the affected PUT, without a Drive retry.

For Workers, use the [R2 adapter](../examples/r2-upload.ts). Get a snapshot
with `await bucket.head(key)`, check for a missing object, then pass
`r2Source(bucket, snapshot)` to both helpers. Save the bucket identity and
original snapshot privately alongside the session URL. Reconstruct the
source from that same snapshot after interruption. A session URL cannot
identify the source for you. The adapter uses
[conditional range reads](https://developers.cloudflare.com/r2/api/workers/workers-api-reference/)
and checks the object version even when the ETag matches. After a transient
read error, resume against the original version. If the object changed,
start a new session for the replacement.

After `bun run build`, run `node scripts/range-upload.mjs` for the local
Miniflare R2 checks and a synthetic upload. For 1,073,741,841 bytes with
1 MiB chunks, peak outstanding source data was 1,048,576 bytes. The counter
adds each allocated range and subtracts it when the mock transport consumes
it. This excludes runtime and network copies, allocator overhead and
garbage collection. Process memory may be higher.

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

## YouTube video uploads

Use this helper on Node.js or Cloudflare Workers. Browser Fetch may hide the status
and headers of a 308 response in manual redirect mode. Browser uploads are unsupported.

Use `googleapis-fetch/youtube/helpers` to upload a video in chunks with an OAuth2 client
authorized for video uploads. The [YouTube protocol](https://developers.google.com/youtube/v3/guides/using_resumable_upload_protocol)
separates creating a video upload session from transferring its bytes.

```ts
import { startResumable, resumeUpload } from "googleapis-fetch/youtube/helpers";
import type { OAuth2Client } from "googleapis-fetch/youtube";

async function uploadVideo(
  auth: OAuth2Client,
  video: Blob,
  saveSession: (url: string) => Promise<void>,
) {
  const session = await startResumable(
    { snippet: { title: "Example" }, status: { privacyStatus: "private" } },
    video,
    { auth, part: ["snippet", "status"], notifySubscribers: false },
  );
  await saveSession(session);
  return resumeUpload(session, video, { auth });
}
```

Store the session URL privately with the source version and chunk size. To continue,
call `resumeUpload` with that URL and the same source. Each call checks the server's
offset before sending data. Both steps accept an abort signal and an optional Fetch
transport. Use the default 8 MiB chunks or set `chunkSize` to a positive multiple of
256 KiB on resume. Keep it constant for that session. The last chunk may be shorter.

A versioned `RangeSource` can read from storage without loading the complete video.
One chunk is requested at a time. Transport buffers and any Blob already held in
memory are additional. The helper accepts the HTTPS video upload path on
`www.googleapis.com` or `youtube.googleapis.com` with a resumable upload ID.
It requests fresh authorization headers for each probe and upload and never follows
a redirect to a different session.

A 404 means the session is unavailable. Check whether the video already exists
before creating another session. If the server confirms completion but its response
cannot be recovered, `UploadMetadataError` indicates that the upload finished.
