// Vérifie qu'aucune page ni route de l'admin ne sert de données sans vérifier la connexion.
// Le layout ne protège pas les pages : Next les rend en parallèle, et la page part dans le corps du 307.
import { readFileSync, readdirSync } from "node:fs";
import { join, sep } from "node:path";

const fichiers = readdirSync("app", { recursive: true }).map(String);
const fautes = [];
for (const f of fichiers) {
  const chemin = join("app", f);
  const texte = () => readFileSync(chemin, "utf8");
  if (f.startsWith(`(dashboard)${sep}`) && f.endsWith("page.tsx")) {
    if (!/^\s*await requireAdmin\(\)/m.test(texte()) && !/^["']use client["']/m.test(texte())) fautes.push(chemin);
  }
  if (f.startsWith(`api${sep}`) && f.endsWith("route.ts")) {
    const s = texte();
    const methodes = (s.match(/^export async function (GET|POST|PUT|PATCH|DELETE)\b/gm) ?? []).length;
    const gardes = (s.match(/await (getAdminUser|requireAdmin)\(\)/g) ?? []).length;
    if (gardes < methodes) fautes.push(chemin);
  }
}
if (fautes.length) {
  console.error("Sans vérification de connexion :\n" + fautes.map((f) => "  " + f).join("\n"));
  process.exit(1);
}
console.log("Toutes les pages et routes de l'admin vérifient la connexion.");
