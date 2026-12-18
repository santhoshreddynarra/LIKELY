import { spawnSync } from "node:child_process";
import path from "node:path";
import dotenv from "dotenv";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });
dotenv.config({ path: path.resolve(process.cwd(), "..", ".env") });

const prismaArgs = process.argv.slice(2);
const prismaBin =
  process.platform === "win32" ? "npx.cmd" : "npx";

const result = spawnSync(
  prismaBin,
  ["prisma", ...prismaArgs, "--schema=./prisma/schema.prisma"],
  {
    stdio: "inherit",
    env: process.env,
    shell: process.platform === "win32"
  }
);

process.exit(result.status ?? 1);
