/**
 * eanWebSearch (admin) — retrouve le code-barres EAN d'un produit via la
 * recherche web d'OpenAI (API Responses + outil `web_search`). Jumeau Node de
 * l'Edge function _shared/eanWebSearch.ts côté mobile. Les modèles
 * `*-search-preview` ont été retirés par OpenAI (404 depuis septembre 2026).
 *
 * Garde anti-hallucination : on n'accepte un EAN que s'il passe la clé de
 * contrôle GTIN (EAN-13 / UPC-A 12 / EAN-8) et qu'une URL source est fournie.
 */
import "server-only";

/** Valide un code-barres GTIN par sa clé de contrôle (somme pondérée 3/1). */
export function isValidGtin(code: string): boolean {
  const d = (code ?? "").replace(/\D/g, "");
  if (![8, 12, 13].includes(d.length)) return false;
  const digits = d.split("").map((c) => Number(c));
  const check = digits.pop() as number;
  let sum = 0;
  let weight = 3;
  for (let i = digits.length - 1; i >= 0; i--) {
    sum += digits[i] * weight;
    weight = weight === 3 ? 1 : 3;
  }
  const cd = (10 - (sum % 10)) % 10;
  return cd === check;
}

function extractJson(text: string): Record<string, unknown> | null {
  if (!text) return null;
  const first = text.indexOf("{");
  const last = text.lastIndexOf("}");
  if (first < 0 || last <= first) return null;
  try {
    return JSON.parse(text.slice(first, last + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export type EanWebResult = { ean: string; sourceUrl: string | null };

/** Texte de la réponse d'une recherche web. Jette une erreur lisible si OpenAI refuse ou ne répond pas. */
async function openaiWebSearch(
  key: string,
  system: string,
  userMsg: string,
  timeoutMs: number,
): Promise<string> {
  let res: Response;
  let body: string;
  try {
    res = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: "gpt-6-luna",
        // GPT-6 réfléchit : « low » trouve le bon code, au même prix que GPT-4o mini.
        reasoning: { effort: "low" },
        instructions: system,
        input: userMsg,
        tools: [{ type: "web_search", search_context_size: "medium" }],
        tool_choice: "auto",
      }),
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
    body = await res.text();
  } catch (e) {
    console.error("[eanWebSearch]", e);
    throw new Error(
      e instanceof Error && e.name === "TimeoutError"
        ? `OpenAI n'a pas répondu en ${Math.round(timeoutMs / 1000)} s. Réessaie.`
        : "OpenAI est injoignable. Réessaie.",
    );
  }

  type Reponse = {
    error?: { code?: string | null } | null;
    output?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
  };
  let data: Reponse | null = null;
  try {
    data = JSON.parse(body) as Reponse;
  } catch {
    // Réponse illisible (page d'erreur) : traitée juste en dessous.
  }
  if (!res.ok || !data || data.error) {
    // Seulement le code : le message d'OpenAI peut citer un bout de la clé (401).
    const code = data?.error?.code ? `, ${data.error.code}` : "";
    console.error(`[eanWebSearch] OpenAI HTTP ${res.status}${code}`);
    throw new Error(`OpenAI a refusé la recherche (HTTP ${res.status}${code}).`);
  }

  return (data.output ?? [])
    .filter((item) => item.type === "message")
    .flatMap((item) => item.content ?? [])
    .map((part) => (part.type === "output_text" ? part.text ?? "" : ""))
    .join("");
}

/**
 * Cherche le code-barres EAN d'un produit cosmétique sur le web.
 * Retourne null si rien trouvé ou EAN invalide. Jette une erreur lisible si la
 * recherche n'a pas pu se faire (clé absente, refus ou silence d'OpenAI).
 */
export async function findEanByWebSearch(
  brand: string | null,
  name: string | null,
  opts: { timeoutMs?: number } = {},
): Promise<EanWebResult | null> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error("Variable OPENAI_API_KEY absente côté serveur.");
  const label = `${brand ?? ""} ${name ?? ""}`.trim();
  if (label.length < 3) return null;
  const timeoutMs = opts.timeoutMs ?? 25_000;

  const system = [
    "Tu es un assistant qui retrouve le CODE-BARRES (EAN-13 / GTIN) officiel d'un produit cosmétique précis via la recherche web.",
    "",
    "RÈGLES CRITIQUES :",
    "1. Renvoie le code-barres SEULEMENT si tu le trouves sur une vraie fiche produit (site officiel, marchand, base produits). Le code doit correspondre EXACTEMENT au produit demandé (même marque, même nom, même contenance si précisée).",
    "2. N'INVENTE JAMAIS un code-barres. En cas de doute, renvoie ean null. Un faux code est bien pire que pas de code.",
    "3. Le code est une suite de 13 chiffres (parfois 8 ou 12). Donne uniquement les chiffres, sans espaces.",
    "4. Donne aussi l'URL de la source où tu as lu ce code.",
    "5. Réponds en JSON STRICT sans markdown.",
    "",
    'Format : {"ean": "3401560000000", "url": "https://…"} ou {"ean": null}',
  ].join("\n");

  const userMsg = `Produit : """${label.slice(0, 200)}"""\n\nTrouve son code-barres EAN officiel sur le web. Réponds en JSON strict.`;

  const parsed = extractJson(await openaiWebSearch(key, system, userMsg, timeoutMs));
  if (!parsed) return null;

  const rawEan = typeof parsed.ean === "string" ? parsed.ean.replace(/\D/g, "") : "";
  if (!rawEan || !isValidGtin(rawEan)) return null;

  const url = typeof parsed.url === "string" && parsed.url.startsWith("http")
    ? parsed.url.slice(0, 500)
    : null;
  return { ean: rawEan, sourceUrl: url };
}
