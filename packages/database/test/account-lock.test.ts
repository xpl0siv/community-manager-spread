import pg from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { assertTestDatabase } from "../src/migrate.js";
import { AccountBusyError, withAccountLock } from "../src/repo.js";

const url = process.env.TEST_DATABASE_URL;
const pool = url ? new pg.Pool({ connectionString: assertTestDatabase(url), max: 6 }) : undefined;
afterAll(async () => pool?.end());
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe.skipIf(!pool)("candado por cuenta (refresh tokens de un solo uso)", () => {
  it("serializa los trabajos de la MISMA cuenta", async () => {
    const log: string[] = [];
    const job = (n: string) =>
      withAccountLock(pool!, "acc-1", async () => {
        log.push(`${n}:in`);
        await sleep(150);
        log.push(`${n}:out`);
      });
    await Promise.all([job("a"), job("b")]);
    // nunca se solapan: cada uno sale antes de que entre el otro
    expect([log[0]!.slice(2), log[1]!.slice(2)]).toEqual(["in", "out"]);
    expect(log[0]![0]).toBe(log[1]![0]);
  });
  it("cuentas distintas van en paralelo", async () => {
    const t0 = Date.now();
    await Promise.all(["x", "y"].map((a) => withAccountLock(pool!, a, () => sleep(200))));
    expect(Date.now() - t0).toBeLessThan(380);
  });
  it("quien espera demasiado recibe AccountBusyError y el candado se libera al terminar", async () => {
    const holder = withAccountLock(pool!, "acc-2", () => sleep(400));
    await sleep(50);
    await expect(withAccountLock(pool!, "acc-2", async () => 1, 100)).rejects.toBeInstanceOf(AccountBusyError);
    await holder;
    await expect(withAccountLock(pool!, "acc-2", async () => 2, 100)).resolves.toBe(2);
  });
  it("si fn falla, el candado se suelta igualmente", async () => {
    await expect(withAccountLock(pool!, "acc-3", async () => Promise.reject(new Error("boom")))).rejects.toThrow(
      "boom"
    );
    await expect(withAccountLock(pool!, "acc-3", async () => 3, 100)).resolves.toBe(3);
  });
});
