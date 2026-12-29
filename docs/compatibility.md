# Compatibility

The [coverage table](coverage.md) counts generated routes. A route is not a guarantee that every argument, credential or response works like the Node.js SDK.

## Shared tests

After `bun run build`, run `node scripts/compatibility.mjs`. It type-checks the [same consumer](../fixtures/consumer.ts) against both sets of clients and executes each against a loopback HTTP server. It compares the HTTP method, decoded path, query pairs, JSON body, bearer credentials, response data including unknown fields, status and a response header. One missing Calendar event exercises the error response.

| Client   | Compared operations                                     |
| -------- | ------------------------------------------------------- |
| Calendar | events.list, events.get (404), standalone events.insert |
| Chat     | spaces.messages.list                                    |
| Docs     | documents.get                                           |
| Drive    | files.get                                               |
| Forms    | forms.responses.list                                    |
| Gmail    | users.messages.list                                     |
| Meet     | spaces.get                                              |
| People   | people.get                                              |
| Sheets   | spreadsheets.values.get                                 |
| Slides   | presentations.get                                       |
| Tasks    | tasks.list                                              |

These cases use synthetic responses. They do not establish Google account permissions, validate production service responses or cover every SDK overload.

## Differences to check before switching

- Only the listed services and versions are generated. Dynamic discovery is not provided.
- Pass explicit credentials. See [authentication](auth.md) for alternatives to file paths, application default credentials and metadata servers.
- Responses expose Web API Headers. Use `headers.get("content-type")`. Official header declarations may differ from runtime values. Errors expose a response with status and data, but do not inherit from GaxiosError.
- Without `responseType`, successful responses use the content type. JSON is parsed, text and untyped responses return strings, and other media return a Blob. Specify `responseType: "arraybuffer"` for raw bytes even when a file has no content type or contains JSON.
- Uploads accept Web streams and async iterables of bytes or strings, including Node readable streams. Streaming downloads return Web streams. Node transports, agents and HTTP/2 options are outside the API.
- Use `requestBody` in TypeScript. At runtime, an object passed as `resource` is also accepted as the body of a write when `requestBody` is omitted and the method does not require a parameter named `resource`.
- TypeScript may require narrowing for unconstrained values, such as Sheets cells typed as unknown. Service-specific validation is performed by Google.
- Optional [helpers](helpers.md) have their own API.

## Distribution checks

`node scripts/pack.mjs` uses npm to create and install local tarballs under the official module names in an isolated directory. It tests ESM and CommonJS entry points and checks separate ESM and CommonJS declarations with TypeScript. This exercises local substitution, not registry availability.

`node scripts/runtime.mjs workers` runs the aggregate client on local workerd without a Node compatibility flag. The test generates a temporary key, verifies a signed JWT, simulates token exchange and calls Calendar through an injected Fetch function. Replace `workers` with `node`, `bun` or `deno` to exercise the same case elsewhere.
