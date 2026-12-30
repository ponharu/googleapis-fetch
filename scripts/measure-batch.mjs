export const calls = 500;
export const events = {
  items: Array.from({ length: 10 }, (_, i) => ({ id: String(i), summary: "meeting" })),
};
const body = JSON.stringify(events);
export const respond = async () =>
  new Response(body, { headers: { "content-type": "application/json" } });

export async function runBatch(list) {
  let result;
  for (let i = 0; i < calls; i++) result = await list(respond);
  return result;
}
