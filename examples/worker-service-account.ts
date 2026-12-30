import { google } from "googleapis-fetch";

// One reader per fixed deployment identity. Never select a subject from request input.
export function createReader(scope: string, subject?: string) {
  function connect(secret: string) {
    const auth = new google.auth.GoogleAuth({
      credentials: JSON.parse(secret),
      scopes: [scope],
      clientOptions: { subject },
    });
    return google.drive({ version: "v3", auth });
  }

  let cached: { secret: string; drive: ReturnType<typeof connect> } | undefined;
  return async function listSharedFiles(env: { SERVICE_ACCOUNT_JSON: string }) {
    const secret = env.SERVICE_ACCOUNT_JSON;
    if (cached?.secret !== secret) cached = { secret, drive: connect(secret) };
    const { data } = await cached.drive.files.list({ fields: "files(id,name)" });
    return data.files;
  };
}

export const listSharedFiles = createReader("https://www.googleapis.com/auth/drive.readonly");
