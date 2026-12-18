import bcrypt from "bcryptjs";
import { getEnv } from "../config/env";

const PROD_SALT_ROUNDS = 12;
const TEST_SALT_ROUNDS = 10;

export async function hashPassword(plainPassword: string): Promise<string> {
  const env = getEnv();
  const rounds = env.NODE_ENV === "test" ? TEST_SALT_ROUNDS : PROD_SALT_ROUNDS;
  return bcrypt.hash(plainPassword, rounds);
}

export async function verifyPassword(
  plainPassword: string,
  passwordHash: string
): Promise<boolean> {
  return bcrypt.compare(plainPassword, passwordHash);
}
