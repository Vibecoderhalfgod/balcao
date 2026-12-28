import Anthropic from '@anthropic-ai/sdk';
import type { Context, Engine } from './types.ts';
import { systemPrompt } from './prompt.ts';
import { callTool, toolDefinitions } from './tools.ts';

const MAX_ROUNDS = 3;

export function claude(options: {
  model: string;
  client?: Anthropic;
  onUsage?: (u: { input: number; output: number; rounds: number }) => void;
}): Engine {
  const client = options.client ?? new Anthropic({ timeout: 15_000, maxRetries: 1 });
  return {
    name: options.model,
    async reply(messages, ctx) {
      const history: Anthropic.MessageParam[] = messages.map((m) => ({ role: m.role, content: m.content }));
      const tools = toolDefinitions(ctx.services.map((s) => s.id)).map((t) => ({
        ...t,
        strict: true,
      })) as Anthropic.Tool[];
      const system = systemPrompt(ctx);
      const usage = { input: 0, output: 0, rounds: 0 };
      for (;;) {
        const res = await client.messages.create({
          model: options.model,
          max_tokens: 600,
          system,
          tools,
          messages: history,
        });
        usage.input += res.usage.input_tokens;
        usage.output += res.usage.output_tokens;
        usage.rounds++;
        const text = res.content.map((b) => (b.type === 'text' ? b.text : '')).join(' ');
        if (res.stop_reason !== 'tool_use' || usage.rounds >= MAX_ROUNDS) {
          options.onUsage?.(usage);
          return text;
        }
        const results: Anthropic.ToolResultBlockParam[] = [];
        for (const b of res.content)
          if (b.type === 'tool_use')
            results.push({ type: 'tool_result', tool_use_id: b.id, content: await callTool(b.name, b.input, ctx) });
        history.push({ role: 'assistant', content: res.content }, { role: 'user', content: results });
      }
    },
  };
}
