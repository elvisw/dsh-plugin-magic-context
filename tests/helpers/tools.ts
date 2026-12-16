import { defineTool, type ToolRunContext } from '@deepseek-ai/dsh-tools'
import type { ContentBlock } from '@deepseek-ai/dsh-llm'

/** DSH 0.3 replacement for the removed defineContentToolFixture test helper. */
export function defineContentToolFixture(options: {
  name: string
  description: string
  parameters: Record<string, any>
  execute(args: any, exec: ToolRunContext): Promise<ContentBlock[]>
}) {
  return defineTool({
    name: options.name,
    description: options.description,
    parameters: options.parameters as never,
    output: {
      schema: { type: 'json' },
      render: (_args, value) => value as ContentBlock[],
    },
    execute: async (args, exec) => await options.execute(args, exec),
  })
}
