import { hashPassword } from '../src/server/auth.ts';

const password = process.argv[2];
if (!password || password.length < 10) {
  console.error('Usage: npm run password -- "a password with 10 or more characters"');
  process.exit(1);
}
console.log(`RECEPTION_PASSWORD_HASH=${await hashPassword(password)}`);
