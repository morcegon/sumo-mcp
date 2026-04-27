import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { SumoClient, SearchMessage } from '../client.js'
import { formatToolError } from './error.js'

function formatMessage(msg: SearchMessage): string {
  const m = msg.map
  const time = m['_messagetime'] || m['_messageTime'] || ''
  const category = m['_sourcecategory'] || m['_sourceCategory'] || ''
  const raw = m['_raw']

  if (raw) {
    return `[${time}] ${category} | ${raw}`
  }

  return `[${time}] ${category} | ${JSON.stringify(m)}`
}

export function registerSearchTool(server: McpServer, client: SumoClient) {
  server.tool(
    'search_logs',
    'Search Sumologic logs. Runs a query and returns matching log messages.',
    {
      query: z.string().describe('Sumologic search query (e.g. "_sourceCategory=prod/app | where status >= 500")'),
      from: z.string().describe('Start time: now, relative (-Ns, -Nm, -Nh, -Nd, -Nw), or ISO 8601 with optional milliseconds (e.g. "-15m", "-1h", "2024-01-01T00:00:00Z")'),
      to: z.string().describe('End time: now, relative (-Ns, -Nm, -Nh, -Nd, -Nw), or ISO 8601 with optional milliseconds (e.g. "now", "-5m")'),
      timeZone: z.string().default('UTC').describe('Time zone for timezone-naive ISO inputs (e.g. "UTC", "America/New_York")'),
      maxResults: z.number().min(1).max(10000).default(100).describe('Maximum messages to return (default 100)'),
    },
    async ({ query, from, to, timeZone, maxResults }) => {
      try {
        const result = await client.searchAndGetMessages(query, from, to, timeZone, maxResults)

        if (result.messages.length === 0) {
          return { content: [{ type: 'text' as const, text: 'No messages found for this query and time range.' }] }
        }

        const lines = result.messages.map(formatMessage)
        let output = `Found ${result.totalCount} messages (showing ${result.messages.length}):\n\n`
        output += lines.join('\n')

        if (result.totalCount > result.messages.length) {
          output += `\n\n--- Showing ${result.messages.length} of ${result.totalCount} total messages. Increase maxResults or narrow your query. ---`
        }

        return { content: [{ type: 'text' as const, text: output }] }
      } catch (err) {
        return formatToolError(err)
      }
    }
  )
}
