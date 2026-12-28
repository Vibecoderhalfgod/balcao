// Run it one time each day. It deletes contact data older than the retention period.
import { clinic } from '../src/clinic.ts';
import { openDatabase } from '../src/server/main.ts';
import { Store } from '../src/store.ts';

const db = await openDatabase();
console.log(`Deleted ${await new Store(db, clinic).cleanup()} old records`);
await db.close();
