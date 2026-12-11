/** Escritura del plan a disco. */
import type { NativePlan } from "../../domain/plan.js";
import { writeFile } from "node:fs/promises";

export async function writeNativePlan(file: string, plan: NativePlan): Promise<void> {
  await writeFile(file, JSON.stringify(plan));
}
