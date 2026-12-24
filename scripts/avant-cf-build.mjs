// OpenNext recopie les fichiers .env du dossier dans le code du Worker. Les clés passent par l'environnement
// (NEXT_PUBLIC_*) ou par les secrets du Worker (le reste), jamais par un fichier d'ici.
import { readdirSync } from "node:fs";

const env = readdirSync(".").filter((f) => /^\.env/.test(f) && f !== ".env.example");
if (env.length) throw new Error(`Retire ${env.join(", ")} de ce dossier avant de construire pour Cloudflare`);
for (const nom of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "NEXT_PUBLIC_SITE_URL"]) {
  if (!process.env[nom]) throw new Error(`${nom} manque : elle est figée dans les pages au build`);
}
