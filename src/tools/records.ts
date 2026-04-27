import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { SumoClient, Field, SearchRecord } from '../client.js'
import { formatToolError } from './error.js'

function formatTable(fields: Field[], records: SearchRecord[]): string {
  const fieldNames = fields.map((f) => f.name)
  const header = fieldNames.join('\t')
  const rows = records.map((r) => fieldNames.map((name) => r.map[name] ?? '').join('\t'))
  return [header, ...rows].join('\n')
}

export function registerRecordsTool(server: McpServer, client: SumoClient) {
  server.tool(
    'get_records',
    'Run an aggregate Sumologic query and return computed records. Use for queries with count, sum, avg, group by, timeslice, etc.',
    {
      query: z.string().describe('Sumologic aggregate query (must include an aggregation operator)'),
      from: z.string().describe('Start time: now, relative (-Ns, -Nm, -Nh, -Nd, -Nw), or ISO 8601 with optional milliseconds (e.g. "-15m", "-1h")'),
      to: z.string().describe('End time: now, relative (-Ns, -Nm, -Nh, -Nd, -Nw), or ISO 8601 with optional milliseconds (e.g. "now", "-5m")'),
      timeZone: z.string().default('UTC').describe('Time zone for timezone-naive ISO inputs (e.g. "UTC", "America/New_York")'),
      maxResults: z.number().min(1).max(10000).default(100).describe('Maximum records to return (default 100)'),
    },
    async ({ query, from, to, timeZone, maxResults }) => {
      try {
        const result = await client.searchAndGetRecords(query, from, to, timeZone, maxResults)

        if (result.records.length === 0) {
          return { content: [{ type: 'text' as const, text: 'No records found for this query and time range.' }] }
        }

        let output = `Found ${result.totalCount} records (showing ${result.records.length}):\n\n`
        output += formatTable(result.fields, result.records)

        if (result.totalCount > result.records.length) {
          output += `\n\n--- Showing ${result.records.length} of ${result.totalCount} total records. ---`
        }

        return { content: [{ type: 'text' as const, text: output }] }
      } catch (err) {
        return formatToolError(err)
      }
    }
  )
}
