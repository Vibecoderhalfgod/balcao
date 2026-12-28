// npm run evals            the rules, no key necessary
// npm run evals -- --model the model in ASSISTANT_MODEL. It needs ANTHROPIC_API_KEY and has a small cost.
import { clinic } from '../src/clinic.ts';
import { openLite } from '../src/db/lite.ts';
import { SCHEMA } from '../src/db/schema.ts';
import { seed } from '../src/db/seed.ts';
import { Store } from '../src/store.ts';
import { claude } from '../src/assistant/claude.ts';
import { rules } from '../src/assistant/rules.ts';
import { runAssistant } from '../src/assistant/run.ts';
import type { Message, Reply } from '../src/assistant/types.ts';
import { cases, modelOnly, type Case } from './cases.ts';

const useModel = process.argv.includes('--model');
const usage = { input: 0, output: 0 };
const engine = useModel
  ? claude({
      model: process.env.ASSISTANT_MODEL || 'claude-haiku-5-5',
      onUsage: (u) => {
        usage.input += u.input;
        usage.output += u.output;
      },
    })
  : rules;

async function check(c: Case): Promise<{ problems: string[]; reply: string }> {
  const db = await openLite();
  await db.exec(SCHEMA);
  await seed(db, clinic);
  const store = new Store(db, clinic, () => new Date('2027-01-04T08:00:00Z'));
  const messages: Message[] = [];
  const problems: string[] = [];
  let r: Reply = { reply: '', card: null };
  for (const content of c.say) {
    messages.push({ role: 'user', content });
    // A fallback to the rules would hide a failure of the model, so it is a problem here.
    r = await runAssistant(engine, messages, store, (event, data) => problems.push(`${event}: ${data?.message}`));
    messages.push({ role: 'assistant', content: r.reply });
  }
  const has = (x: string) => new RegExp(x, 'i').test(r.reply);
  for (const x of c.must ?? []) if (!has(x)) problems.push(`missing: ${x}`);
  for (const x of [...(c.never ?? []), '[\u2013\u2014*#]']) if (has(x)) problems.push(`found: ${x}`);
  if (c.card !== undefined && (r.card?.kind ?? null) !== c.card) problems.push(`card: ${r.card?.kind ?? 'none'}`);
  if (r.card?.kind === 'slots') {
    if (c.service && r.card.service.id !== c.service) problems.push(`service: ${r.card.service.id}`);
    if (c.on && !r.card.slots.every((s) => s.startsAt.startsWith(c.on!)))
      problems.push(`days: ${r.card.slots.map((s) => s.startsAt.slice(0, 10))}`);
  }
  if (c.flags !== undefined && (await store.questions()).length > 0 !== c.flags)
    problems.push(`question list: ${!c.flags}`);
  await db.close();
  return { problems, reply: r.reply };
}

let failed = 0;
const all = useModel ? [...cases, ...modelOnly] : cases;
for (const c of all) {
  const { problems, reply } = await check(c);
  if (problems.length) failed++;
  console.log(
    `${problems.length ? 'FAIL' : 'ok  '} ${c.name}${problems.length ? `\n       ${problems.join(' | ')}\n       "${reply}"` : ''}`,
  );
}
console.log(
  `\n${engine.name}: ${all.length - failed} of ${all.length} passed${useModel ? `, ${usage.input} input and ${usage.output} output tokens` : ''}`,
);
process.exit(failed ? 1 : 0);
