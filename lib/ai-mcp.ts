import { research, references } from './ai-tools'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import {
  ListToolsRequestSchema,
  CallToolRequestSchema,
} from '@modelcontextprotocol/sdk/types.js'
import type { DocumentText } from './assistant'
import { endpoint, retrieve } from './ai-tools'

async function builtIn(library: DocumentText[]) {
  const [client, host] = InMemoryTransport.createLinkedPair()
  const server = new Server(
    { name: 'FuZion personal tools', version: '1.0' },
    { capabilities: { tools: {} } },
  )
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [
      {
        name: 'local_time',
        description: 'Local date, time and time zone. No arguments needed.',
        inputSchema: { type: 'object', properties: {} },
      },
      {
        name: 'web_search',
        description:
          'Search Google News, Wikipedia and Openverse. Sends only the public query. Example {"query":"latest space news"}',
        inputSchema: {
          type: 'object',
          properties: { query: { type: 'string' } },
          required: ['query'],
        },
      },
      {
        name: 'search_library',
        description:
          'Preview matches from your library. Enter {"query":"your topic"}.',
        inputSchema: {
          type: 'object',
          properties: { query: { type: 'string' } },
          required: ['query'],
        },
      },
    ],
  }))
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    const query = params.arguments?.query
    let text: string
    if (params.name === 'local_time')
      text =
        new Date().toLocaleString() +
        ' ' +
        Intl.DateTimeFormat().resolvedOptions().timeZone
    else if (params.name === 'web_search' && typeof query === 'string') {
      const hits = await research(query)
      text =
        references(hits) +
        '\n' +
        hits.map((h, i) => '[' + (i + 1) + '] ' + h.url).join('\n')
    } else if (params.name === 'search_library' && typeof query === 'string')
      text = retrieve(library, query) || 'No matches.'
    else throw Error('Check tool arguments.')
    return { content: [{ type: 'text', text }] }
  })
  await server.connect(host)
  return client
}
export async function accessTools(
  url: string,
  key: string,
  call?: { name: string; args: Record<string, unknown> },
  library: DocumentText[] = [],
) {
  const client = new Client({ name: 'FuZion', version: '1.0' })
  const transport = !url
    ? await builtIn(library)
    : new StreamableHTTPClientTransport(endpoint(url), {
        requestInit: {
          headers: key ? { Authorization: 'Bearer ' + key } : {},
          credentials: 'omit',
          redirect: 'error',
          referrerPolicy: 'no-referrer',
        },
      })
  try {
    await client.connect(transport, { timeout: 15000 })
    if (!call)
      return {
        tools: (await client.listTools()).tools.map(
          ({ name, inputSchema, description }) => ({
            name,
            description,
            schema: JSON.stringify(inputSchema),
          }),
        ),
      }
    const result = await client.callTool({
      name: call.name,
      arguments: call.args,
    })
    if (result.isError) throw Error('MCP tool failed.')
    const output = Array.isArray(result.content)
      ? result.content
          .filter((c) => c.type === 'text')
          .map((c) => c.text)
          .join('\n')
      : ''
    return {
      output: (
        output ||
        JSON.stringify(result.structuredContent) ||
        'No text returned.'
      ).slice(0, 4800),
    }
  } finally {
    await client.close().catch(() => {})
  }
}
