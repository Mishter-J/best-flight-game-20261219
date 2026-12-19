// main.ts — hand-in program for Aurora Vale: Ring Runner.
// Copies game/ and screenshots/ to the output directory and writes
// dossier.json with the kit's buildDossier, byte for byte as the gate
// rebuilds it. Deterministic: same repository in, same bytes out.
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-game.ts";

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";

mkdirSync(outputDir, { recursive: true });
for (const part of ["game", "screenshots"]) {
  const target = join(outputDir, part);
  rmSync(target, { recursive: true, force: true });
  cpSync(join(repoRoot, part), target, { recursive: true });
}

const dossier = buildDossier(repoRoot, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 256 * 1024 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
});
writeFileSync(join(outputDir, "dossier.json"), dossier);
console.log("handed in game/, screenshots/ and dossier.json ("
  + dossier.length + " bytes) to " + outputDir);
