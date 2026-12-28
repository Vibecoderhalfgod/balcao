# Architecture

```
 Clinic website                      Reception
 widget/ (Preact, shadow DOM)        reception/ (Preact)
        |                                  |
        |  /api/public/*                   |  /api/desk/*  (session cookie)
        +----------------+-----------------+
                         |
                 src/server/app.ts  (Hono)
                    |            |
     src/assistant/run.ts      src/store.ts  (all queries)
        |         |                |
     claude.ts  rules.ts        Postgres, or PGlite
```

`createApp` receives its database, engine, clock and sessions as arguments. It does not read the environment. So the same function runs in Node, in the tests, and in the browser demo.

## One message from a patient

1. `safety.ts` looks for danger. If it finds some, it returns a fixed answer. Nothing else runs.
2. The engine receives the last 24 messages, the services, and the approved answers.
3. The engine calls tools. `find_slots` reads the real agenda and puts a card in the reply.
4. The widget shows the text and the card. The model sees only the text of the times.
5. If the engine throws an error, the rules answer the same message.

The model gets three rounds at most.

## Availability

`freeSlots` in `src/core/availability.ts` is a pure function. It takes shifts, closed days, bookings and the current time, and returns start times. The widget, the assistant and reception all use it, so they cannot disagree.

Each booking has two ends: `ends_at` for the patient, and `blocked_until` for the room time after it. The database constraint uses the second one.

Local times go through `instant()`. It handles the two days each year when clocks change. A test checks each day of a year in three time zones.

## Booking

1. The server checks that the time is free, with the same function that made the list.
2. It inserts the booking. If another request was faster, Postgres returns error 23P01.
3. The widget removes the time and shows the others.

The widget makes the booking id. If the phone loses the connection and sends the request again, the patient gets the same booking, not a second one.

In reception, each booking has a version number. If two people change the same booking, the second one gets a message and the new data.

## Learning from questions

When the facts do not have an answer, the engine calls `flag_question`. Equal questions count together. Reception writes an answer, and `answers` becomes part of the facts for the next message. No training and no vector search: a clinic has tens of answers, and they fit in the prompt.

## What I left out, and why

- **Streaming.** The replies are one to three sentences. The card can appear only after the tool runs.
- **An ORM.** All queries are in one file, and the important rule is an exclusion constraint.
- **Many clinics in one database.** One installation for each clinic keeps patient data apart. It is also simpler to explain to a clinic.
