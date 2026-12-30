import { createReader, listSharedFiles } from "../examples/worker-service-account.ts";

const read = "https://www.googleapis.com/auth/drive.readonly";
const readers = {
  reuse: listSharedFiles,
  metadata: createReader("https://www.googleapis.com/auth/drive.metadata.readonly"),
  delegated: createReader(read, "delegate@example.org"),
};

export default {
  async fetch(request, env) {
    const mode = new URL(request.url).pathname.slice(1);
    const list = mode === "fresh" ? createReader(read) : readers[mode];
    return Response.json(await list({ SERVICE_ACCOUNT_JSON: env[request.headers.get("account")] }));
  },
};
