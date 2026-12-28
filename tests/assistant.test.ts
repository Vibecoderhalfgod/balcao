import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Anthropic from '@anthropic-ai/sdk';
import { claude } from '../src/assistant/claude.ts';
import type { Engine } from '../src/assistant/types.ts';
import { setup } from './helpers.ts';

type App = Awaited<ReturnType<typeof setup>>;

describe('assistant without a model', () => {
  let t: App;
  before(async () => void (t = await setup()));
  after(() => t.close());

  it('gives a price from the facts', async () =>
    assert.match((await t.ask('Quanto custa a limpeza de pele?')).reply, /55 €/));
  it('keeps the subject between messages', async () =>
    assert.match((await t.ask('Fale-me do peeling', 'E a recuperação?')).reply, /descamar/));
  it('shows real times for the day that the patient wants', async () => {
    const r = await t.ask('Quero marcar uma limpeza de pele na quinta à tarde');
    assert.equal(r.card.kind, 'slots');
    assert.ok(r.card.slots.length > 0);
    assert.ok(
      r.card.slots.every((s: { startsAt: string }) => s.startsAt >= '2027-01-07T13' && s.startsAt < '2027-01-08'),
    );
  });
  it('offers the next times when the day is full or closed', async () => {
    const r = await t.ask('Quero marcar uma limpeza no domingo');
    assert.match(r.reply, /Não há vagas nas datas/);
    assert.ok(r.card.slots[0].startsAt > '2027-01-10');
  });
  it('asks for the service first, then reads a short answer', async () => {
    assert.match((await t.ask('Queria marcar')).reply, /Que tratamento/);
    assert.equal((await t.ask('Queria marcar', 'laser')).card, null);
    assert.equal((await t.ask('Queria marcar', 'laser, sexta de manhã')).card.kind, 'slots');
  });
  it('sends a health question to the doctor', async () => {
    const r = await t.ask('Estou grávida, posso fazer peeling?');
    assert.match(r.reply, /médica/);
    assert.equal(r.card, null);
  });
  it('answers danger before all other rules', async () =>
    assert.match((await t.ask('Quero marcar mas não consigo respirar')).reply, /112/));
  it('learns: an unknown question goes to reception, and the approved answer comes back', async () => {
    assert.match((await t.ask('Têm estacionamento?')).reply, /Não tenho essa informação/);
    await t.ask('tem estacionamento');
    const me = await t.login();
    const { questions } = (await t.call('GET', '/api/desk/inbox', undefined, me)).body;
    assert.deepEqual([questions.length, questions[0].times], [1, 2]); // equal questions count together
    await t.call(
      'POST',
      '/api/desk/answers',
      {
        question: 'Têm estacionamento?',
        answer: 'Sim, há um parque público em frente à clínica.',
        questionId: questions[0].id,
      },
      me,
    );
    assert.match((await t.ask('Há estacionamento perto?')).reply, /parque público/);
  });
  it('does not save a question with contact data', async () => {
    const n = (await t.store.questions()).length;
    await t.ask('Podem enviar informação do seguro para ana@mail.pt?');
    assert.equal((await t.store.questions()).length, n);
  });
});

describe('assistant with a model', () => {
  /** A stand-in for the API: it returns the given answers in order and keeps the requests. */
  const fake = (...answers: object[]) => {
    const seen: { messages: unknown[]; tools: { strict: boolean }[] }[] = [];
    const client = new Anthropic({
      apiKey: 'test',
      maxRetries: 0,
      fetch: async (_url, init) => {
        seen.push(JSON.parse(String(init!.body)));
        const a = answers.shift();
        return new Response(
          JSON.stringify(
            a
              ? { type: 'message', role: 'assistant', usage: { input_tokens: 1, output_tokens: 1 }, ...a }
              : { error: {} },
          ),
          { status: a ? 200 : 500, headers: { 'content-type': 'application/json' } },
        );
      },
    });
    return { engine: claude({ model: 'test', client }), seen };
  };
  const use = (name: string, input: object) => ({
    stop_reason: 'tool_use',
    content: [{ type: 'tool_use', id: 'x', name, input }],
  });
  const say = (text: string) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text }] });
  const once = async (engine: Engine, text: string) => {
    const t = await setup({ engine });
    const r = await t.ask(text);
    const questions = await t.store.questions();
    await t.close();
    return { r, questions };
  };

  it('runs the tool, returns the result to the model, and shows the card', async () => {
    const f = fake(
      use('find_slots', { service_id: 'limpeza', from: '2027-01-07', to: '2027-01-07', period: 'tarde' }),
      say('Tenho estas vagas \u2014 escolha uma.'),
    );
    const { r } = await once(f.engine, 'limpeza na quinta à tarde');
    assert.equal(r.reply, 'Tenho estas vagas, escolha uma.');
    assert.equal(r.card.slots[0].staff, 'Rita Sarmento');
    assert.match(JSON.stringify(f.seen[1]!.messages.at(-1)), /Vagas mostradas/);
    assert.ok(f.seen[0]!.tools.every((x) => x.strict));
  });
  it('gives the model an error text for bad input, and shows no card', async () => {
    const f = fake(
      use('find_slots', { service_id: 'cirurgia', from: 'x', to: 'y', period: 'z' }),
      say('Não fazemos isso.'),
    );
    assert.equal((await once(f.engine, 'cirurgia')).r.card, null);
  });
  it('drops health data that the model puts in the question list', async () => {
    const f = fake(use('flag_question', { question: 'Posso fazer laser se estou grávida?' }), say('Não sei.'));
    assert.equal((await once(f.engine, 'laser?')).questions.length, 0);
  });
  it('stops a model that never stops', async () => {
    const f = fake(...Array.from({ length: 9 }, () => use('show_callback_form', {})));
    assert.equal((await once(f.engine, 'liguem-me')).r.card.kind, 'callback');
    assert.equal(f.seen.length, 3);
  });
  it('uses the rules when the model is down', async () =>
    assert.match((await once(fake().engine, 'Quanto custa a limpeza?')).r.reply, /55 €/));
});
