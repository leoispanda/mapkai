# MapKAI MCP

Use `https://www.mapkai.com/mcp` as a remote Streamable HTTP server with no sign-in. The [English guide](https://www.mapkai.com/mcp) and [Chinese guide](https://www.mapkai.com/mcp?lang=zh) include the connection details and list of tools in the initial HTML. The interactive demo runs a real MCP client on the same origin. It sends fixed topic and story identifiers, with credentials omitted.

Ordinary GET and HEAD requests with a missing or wildcard Accept header return the HTML guide. Request `text/markdown` or `text/plain` for a text version. An explicit `text/event-stream` GET still returns 405 because there is no SSE subscription. Send MCP requests by POST.

## Try a lesson

Ask your assistant to use MapKAI to tell a story about diversification and pause so you can predict the ending. In Chinese, try “请用 MapKAI 讲一个关于风险分散的故事，先让我猜结局。”

| Tool | Input in addition to optional lang (en or zh) |
| --- | --- |
| explore_subjects | Omit categoryCode for all broad subjects. Pass a code such as 04 for fields. |
| search_knowledge | A short query, optional four-digit fieldCode and limit of 1–8 |
| get_story | Story id and optional part (opening, ending or full) |
| get_concept | Story id for explanation, steps, limits and references |
| get_music | Story id for listening links. Some stories have no song. |
| get_question | A story id for reflection, a two-digit subject for a blind question, or neither for a random question |

The service reads the published bilingual catalog. It cannot change learner records or trigger any AI generation, media downloads or payments. Map questions contain no answer keys. Send only a short topic, never private conversation history. Each tool call uses the existing D1 rate limiter with a SHA-256 digest of the connecting IP address. This is the client's network address, which a cloud assistant may share across its users. The module does not store search text, story choices or learner responses. Limit 60 tool calls per address per 60 seconds. Respect Retry-After on HTTP 429. If rate limiting is unavailable, calls return 503.

## Maintain

The published story index, matching revisioned JSON bodies and public Map bank are read through ASSETS. When the site's taxonomy or story-to-song associations change, run the generator and include the updated functions/_shared/mcp-data.js with the release. Pages does not perform that step on deploy.

```sh
node scripts/build-mcp-data.mjs
node scripts/build-mcp-data.mjs --check
node --test scripts/mcp.test.mjs
```

The test uses Node 24 with in-memory SQLite. It can also check an already compiled Pages Worker by setting MCP_TEST_BUNDLE to an absolute path to the compiled module. Test the live URL in a browser by reading both parts of the example and following the song link. Verify the guide in both languages.

JSON-RPC is stateless and uses single POSTs. Legacy clients initialize with 2025-03-26, 2025-06-18 or 2025-11-25. For 2026-07-28, send per-request protocol metadata, matching MCP-Protocol-Version and Mcp-Method headers, and Mcp-Name on tools/call. No SSE subscription is needed.
