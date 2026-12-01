/**
 * Creates an admin login, or gives an existing one a new password (which also
 * logs it out everywhere). Asks for the email and password; the password isn't
 * shown, and nothing is kept in the shell's history.
 *
 *   pnpm admin:create                          # the database in .env
 *   DATABASE_URL="$NEON_URL" pnpm admin:create # another one
 */
import "dotenv/config";

import { createInterface } from "node:readline";
import { Writable } from "node:stream";

import { PrismaPg } from "@prisma/adapter-pg";
import { isEmail } from "class-validator";

import {
  isAllowedPassword,
  PASSWORD_RULES,
} from "../src/auth/password-policy.js";
import { PasswordService } from "../src/auth/password.service.js";
import { normalizeEmail } from "../src/common/utils/normalize.js";
import { PrismaClient } from "../src/generated/prisma/client.js";

class Stop extends Error {}

const terminal = process.stdin.isTTY;
let hidden = false;
const input = createInterface({
  input: process.stdin,
  terminal,
  output: new Writable({
    write(chunk: Buffer, _encoding, done) {
      if (terminal && !hidden) process.stdout.write(chunk);
      done();
    },
  }),
});
const lines = input[Symbol.asyncIterator]();

async function ask(question: string, hide = false): Promise<string> {
  process.stdout.write(question);
  hidden = hide;
  const { value, done } = await lines.next();
  hidden = false;
  if (hide || !terminal) process.stdout.write("\n");
  if (done) throw new Stop("Cancelled.");
  return value;
}

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Stop("DATABASE_URL is not set.");
  const { host, pathname } = new URL(connectionString);
  console.log(`Database: ${pathname.slice(1)} on ${host}`);

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });
  try {
    const email = normalizeEmail(await ask("Admin email: "));
    if (!isEmail(email) || email.length > 254) {
      throw new Stop("That isn't an email address.");
    }
    const existing = await prisma.admin.findUnique({ where: { email } });
    if (existing) {
      const answer = await ask(
        "This admin exists. Give it a new password? (y/N) ",
      );
      if (!/^y(es)?$/i.test(answer.trim())) throw new Stop("Nothing changed.");
    }

    const password = await ask("Password (not shown): ", true);
    if (!isAllowedPassword(password)) throw new Stop(`${PASSWORD_RULES}.`);
    if ((await ask("Password again: ", true)) !== password) {
      throw new Stop("The passwords don't match.");
    }

    const passwordHash = await new PasswordService().hash(password);
    if (existing) {
      const { adminId } = existing;
      await prisma.$transaction([
        prisma.admin.update({ where: { adminId }, data: { passwordHash } }),
        prisma.adminSession.deleteMany({ where: { adminId } }),
      ]);
      console.log(`Changed the password of ${email}.`);
    } else {
      await prisma.admin.create({ data: { email, passwordHash } });
      console.log(`Created the admin ${email}. Log in at /admin.`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main()
  .catch((error: unknown) => {
    const missing = (error as { code?: unknown }).code === "P2021";
    console.error(
      missing
        ? "This database has no admin table yet. Run `pnpm db:migrate:deploy` first."
        : error instanceof Error
          ? error.message
          : error,
    );
    process.exitCode = 1;
  })
  .finally(() => input.close());
