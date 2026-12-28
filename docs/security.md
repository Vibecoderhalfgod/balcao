# Security and privacy

| Risk                                    | What the project does                                                                                             |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| The model obeys text from a patient     | It has no tool that writes bookings or reads patients. The server checks each tool input.                         |
| The model invents a free time           | Times come only from `find_slots`. The server checks the time again when the patient books.                       |
| Contact data goes to the model          | Name and phone are in a separate form and go directly to the database. A patient can still type them in the chat. |
| Health data in the database             | The conversation is not saved. The question list refuses health and contact data.                                 |
| Someone reads another patient's booking | The booking key is a hash of a random id. The database keeps only a hash of the key.                              |
| Password attacks                        | PBKDF2 with 310,000 rounds, and 8 attempts in 15 minutes for each address.                                        |
| A stolen or forged session              | Signed cookie, HttpOnly, SameSite=Strict, 10 hours. A new password ends all sessions.                             |
| Another website sends changes           | Reception checks the origin. The public API accepts only the websites in `WIDGET_ORIGINS`.                        |
| Cost attacks                            | A limit for each address, a limit for each day, and a maximum length for each message.                            |
| Old data                                | `npm run cleanup` deletes contact data 90 days after the appointment.                                             |

## Known limits

- Reception has one shared password. There is no record of who changed what.
- The limits for each address are fixed windows. They stop simple abuse, not a large attack.
- CORS stops other websites in a browser. It does not stop a script. The limits do that job.
- Before you use this with real patients, get legal advice about data protection and a processing agreement with each supplier.
