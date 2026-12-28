# Balcão

An AI front desk for small clinics. Patients ask questions and book a real free time on the clinic's website, at any hour. Reception works from one agenda.

**[Try the live demo](https://vibecoderhalfgod.github.io/balcao/)**. It runs in your browser, with fictional data.

![A patient asks for a time in the widget, on the website of the example clinic](docs/img/widget.jpg)

![Reception: the agenda of the day, with one request to confirm](docs/img/agenda.jpg)

_Balcão_ is Portuguese for the counter where someone receives you. The clinic in the example, Clínica Salicórnia, is fictional. The interface is in European Portuguese.

## Run it

You need Node 22.18 or later. You do not need an account, an API key, or a database server.

```sh
npm install
npm run dev
```

- Website: http://localhost:3000
- Reception: http://localhost:3000/recepcao/ (password: `balcao`)

`npm run build` also writes `demo-dist/`: the complete system as a static page. The API and Postgres run inside the browser, as WebAssembly. The workflow in `.github/workflows/pages.yml` puts it on GitHub Pages.

## What it does

**On the website**, one script tag adds the widget:

```html
<script src="https://your-server/widget.js" defer></script>
```

- It answers from the clinic's own facts, and shows free times as buttons.
- It understands "quinta à tarde", "dia 7", and "para a semana".
- The patient can see and cancel the booking later.

**At reception:**

- A day view with one column for each person. Confirm, move, cancel, or add a booking from a phone call.
- A list of what the assistant could not answer. Write the answer once, and the assistant uses it for the next patient.
- Prices and closed days. A change is live at once, on the website and in the assistant.

## Decisions that matter

**The model cannot book.** It has three tools: show free times, show a contact form, and flag a question. A patient makes the booking with a button and a form. A wrong model answer is then only a wrong sentence, not a wrong appointment. The patient's name and phone number are not in the text that goes to the model.

**Postgres prevents double bookings, not the code.** An exclusion constraint refuses two appointments that overlap for the same person. In the tests, twenty people ask for the same time at the same moment. One gets it.

**It works without the model.** The same three tools have a second engine, made of rules. It runs the demo and the tests. It also answers patients when the model is down.

**Danger does not go to the model.** Messages about an emergency or a crisis get a fixed answer with the emergency numbers, before any other code runs.

**The question list stays anonymous.** Text with health or contact data is not saved, whatever the model sends. The evals found a gap in this rule during development. It is now a test.

More in [docs/architecture.md](docs/architecture.md) and [docs/security.md](docs/security.md).

## Tests

```sh
npm test                    # 61 tests: time zones, availability, API, sessions, assistant
npm run evals               # 19 conversations, with the rules
npm run evals -- --model    # 24 conversations, with the real model. Needs ANTHROPIC_API_KEY
```

Set `TEST_DATABASE_URL` to run the same tests on a Postgres server. CI does both.

## Set it up for a clinic

1. Change [src/clinic.ts](src/clinic.ts): people, shifts, services, prices, answers.
2. Copy `.env.example` to `.env`, and fill it in.
3. Run `npm run build`, then `NODE_ENV=production npm start`.
4. Run `npm run cleanup` one time each day. It deletes contact data after 90 days.

## Limits

- One clinic for each installation, and one password for reception.
- It does not send messages to patients. Reception calls them.
- The hazard and health filters are lists of Portuguese expressions. They reduce risk. They do not replace a person.
- A real clinic needs its own legal review for data protection.

## Stack

TypeScript (Node runs it directly, without a build step), Hono, Postgres or PGlite, Preact, the Anthropic SDK. The widget is 12 KB compressed.

MIT license.
