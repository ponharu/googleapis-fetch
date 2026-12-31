import { google } from "../packages/googleapis-fetch/dist/index.js";

const client = new google.auth.OAuth2({ clientId: "test", tokenTimeoutMillis: 1500 });
client.setCredentials({ refresh_token: "synthetic" });
const header = btoa(JSON.stringify({ alg: "RS256", kid: "test" })).replace(/=+$/, "");

export default {
  async fetch(request, env, ctx) {
    const [, operation, phase] = new URL(request.url).pathname.split("/");
    if (operation === "handler") {
      const auth = new google.auth.OAuth2();
      let calls = 0;
      auth.refreshHandler = async () => ({
        access_token: "worker-" + ++calls,
        expiry_date: Date.now() + 3600000,
      });
      await auth.getAccessToken();
      return new Response((await auth.getRequestHeaders()).get("authorization"));
    }
    const pending =
      operation === "token"
        ? client.getAccessToken()
        : client.verifyIdToken({ idToken: header + ".e30.AA" });
    const result = pending.then(
      () => "ok",
      (error) => (error.name === "TimeoutError" ? error.name : error.message),
    );
    if (phase === "owner" || phase === "kept-alive") {
      if (phase === "kept-alive") ctx.waitUntil(result);
      await fetch("https://example.org/hold");
      return new Response("ended");
    }
    if (phase === "waiter") await fetch("https://example.org/join");
    let timer;
    try {
      return new Response(
        await Promise.race([
          result,
          new Promise((resolve) => {
            timer = setTimeout(() => resolve("stalled"), 3500);
          }),
        ]),
      );
    } finally {
      clearTimeout(timer);
    }
  },
};
