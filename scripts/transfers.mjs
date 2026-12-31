import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { google as official } from "googleapis";
import { google as candidate } from "../packages/googleapis-fetch/dist/index.js";

const bytes = Buffer.from([0, 1, 255, 128, 13, 10, 0, 9]);
const captures = [];
const server = createServer(async (req, res) => {
  const parts = [];
  for await (const chunk of req) parts.push(chunk);
  const url = new URL(req.url, "http://localhost");
  const data = Buffer.concat(parts);
  captures.push({
    method: req.method,
    path: url.pathname,
    part: url.searchParams.getAll("part"),
    alt: url.searchParams.get("alt"),
    mode: url.searchParams.get("uploadType"),
    mime: req.headers["content-type"],
    data,
  });
  if (req.method === "GET") {
    res.writeHead(200, { "content-type": "application/octet-stream" });
    res.end(bytes);
  } else {
    res.writeHead(200, { "content-type": "application/json" });
    res.end('{"id":"sample"}');
  }
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
try {
  const reference = await exercise(official);
  const actual = await exercise(candidate);
  assert.deepEqual(actual, reference);
  console.log("Drive, BigQuery and YouTube transfers match the reference client.");
} finally {
  server.close();
  server.closeAllConnections();
}

async function exercise(client) {
  const drive = client.drive({
    version: "v3",
    rootUrl: "http://127.0.0.1:" + server.address().port + "/",
  });
  for (const metadata of [undefined, { name: "binary.dat" }]) {
    const progress = [];
    const result = await drive.files.create(
      {
        requestBody: metadata,
        media: {
          mimeType: "application/octet-stream",
          body: Readable.from([bytes.subarray(0, 3), bytes.subarray(3)]),
        },
      },
      { onUploadProgress: (event) => progress.push(event) },
    );
    assert.deepEqual(progress, metadata ? [{ bytesRead: 3 }, { bytesRead: bytes.length }] : []);
    assert.equal(result.data.id, "sample");
  }
  const download = await drive.files.get(
    { fileId: "sample", alt: "media" },
    { responseType: "arraybuffer" },
  );
  assert.deepEqual(Buffer.from(download.data), bytes);
  const projectId = "example.org:sample";
  const job = {
    configuration: {
      load: {
        destinationTable: { projectId, datasetId: "events", tableId: "log" },
        sourceFormat: "PARQUET",
      },
    },
  };
  await client
    .bigquery({ version: "v2", rootUrl: "http://127.0.0.1:" + server.address().port + "/" })
    .jobs.insert({
      projectId,
      requestBody: job,
      media: { mimeType: "application/octet-stream", body: Readable.from([bytes]) },
    });
  const youtube = client.youtube({
    version: "v3",
    rootUrl: "http://127.0.0.1:" + server.address().port + "/",
  });
  const video = { snippet: { title: "Example" }, status: { privacyStatus: "private" } };
  const caption = { snippet: { videoId: "sample", language: "en", name: "Example" } };
  await youtube.videos.insert({
    part: ["snippet", "status"],
    requestBody: video,
    media: { mimeType: "video/mp4", body: Readable.from([bytes]) },
  });
  await youtube.captions.insert({
    part: ["snippet"],
    requestBody: caption,
    media: { mimeType: "application/octet-stream", body: Readable.from([bytes]) },
  });
  await youtube.thumbnails.set({
    videoId: "sample",
    media: { mimeType: "image/jpeg", body: Readable.from([bytes]) },
  });
  const subtitles = await youtube.captions.download(
    { id: "sample", alt: "media" },
    { responseType: "arraybuffer" },
  );
  assert.deepEqual(Buffer.from(subtitles.data), bytes);
  assert.equal(captures.length, 8);
  const [simple, multipart, read, upload, videos, captions, thumbnail, subtitlesRead] =
    captures.splice(0);
  assert.equal(thumbnail.path, "/upload/youtube/v3/thumbnails/set");
  assert.equal(thumbnail.mode, "media");
  assert.deepEqual(thumbnail.data, bytes);
  assert.equal(subtitlesRead.alt, "media");
  assert.deepEqual(videos.part, ["snippet", "status"]);
  assert.deepEqual(captions.part, ["snippet"]);
  assert.equal(videos.path, "/upload/youtube/v3/videos");
  assert.equal(captions.path, "/upload/youtube/v3/captions");
  assert.equal(read.alt, "media");
  assert.equal(simple.mode, "media");
  assert.deepEqual(simple.data, bytes);
  assert.equal(upload.path, "/upload/bigquery/v2/projects/example.org%3Asample/jobs");
  return {
    thumbnail,
    subtitlesRead,
    simple,
    multipart: checkMultipart(multipart, { name: "binary.dat" }),
    read,
    upload: checkMultipart(upload, job),
    videos: checkMultipart(videos, video, "video/mp4"),
    captions: checkMultipart(captions, caption),
  };
}

function checkMultipart(multipart, metadata, mimeType = "application/octet-stream") {
  assert.equal(multipart.mode, "multipart");
  assert.match(multipart.mime, /^multipart\/related;/i);
  const boundary = /boundary="?([^";\s]+)/i.exec(multipart.mime)[1];
  // Latin-1 gives a reversible byte mapping for splitting this synthetic MIME message.
  const chunks = multipart.data.toString("latin1").split("--" + boundary);
  assert.equal(chunks.length, 4);
  assert.equal(chunks[3].trim(), "--");
  const [meta, media] = chunks.slice(1, 3).map((part) => {
    const separator = part.indexOf("\r\n\r\n");
    assert.ok(separator > 0);
    assert.ok(part.endsWith("\r\n"));
    return {
      type: /content-type:\s*([^;\r\n]+)/i.exec(part)[1],
      payload: part.slice(separator + 4, -2),
    };
  });
  assert.equal(meta.type, "application/json");
  assert.deepEqual(JSON.parse(meta.payload), metadata);
  assert.equal(media.type, mimeType);
  assert.deepEqual(Buffer.from(media.payload, "latin1"), bytes);
  return {
    method: multipart.method,
    path: multipart.path,
    media,
    meta: JSON.parse(meta.payload),
  };
}
