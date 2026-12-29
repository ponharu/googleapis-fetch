import { google } from "../packages/googleapis-fetch/dist/index.js";
export async function check() {
  const auth = await signedClient();
  let calls = 0;
  const client = google.calendar({
    version: "v3",
    auth,
    fetch: async (url, init) => {
      if (
        init.headers.get("authorization") !== "Bearer synthetic" ||
        !url.pathname.endsWith("/primary/events")
      )
        throw Error("Invalid request");
      calls++;
      return Response.json({ items: [{ id: "one" }] });
    },
  });
  const { data } = await client.events.list({ calendarId: "primary" });
  if (calls !== 1 || data.items?.[0]?.id !== "one") throw Error("Unexpected events response");
  return "ok";
}
export default {
  async fetch() {
    await checkTokenExchange();
    return new Response(await check());
  },
};

async function checkTokenExchange() {
  const client = new google.auth.OAuth2("fixture");
  const { tokens } = await client.getToken("success");
  if (tokens.access_token !== "synthetic") throw Error("Unexpected token");
  try {
    await client.getToken("redirect");
  } catch (error) {
    if (error.name === "OAuth2Error" && error.status === 307) return;
    throw error;
  }
  throw Error("Accepted a token endpoint redirect");
}

async function signedClient() {
  const pair = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  );
  const der = await crypto.subtle.exportKey("pkcs8", pair.privateKey);
  const key = btoa(String.fromCharCode(...new Uint8Array(der)));
  return new google.auth.JWT({
    email: "fixture@example.org",
    key,
    scopes: ["read"],
    fetch: async (url, init) => {
      const assertion = init.body.get("assertion");
      const [header, payload, sig] = assertion.split(".");
      const signature = Uint8Array.from(atob(sig.replace(/-/g, "+").replace(/_/g, "/")), (c) =>
        c.charCodeAt(0),
      );
      const valid = await crypto.subtle.verify(
        "RSASSA-PKCS1-v1_5",
        pair.publicKey,
        signature,
        new TextEncoder().encode(header + "." + payload),
      );
      if (!valid) throw Error("Invalid assertion");
      return Response.json({ access_token: "synthetic", expires_in: 3600 });
    },
  });
}
