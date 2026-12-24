import { NextResponse, type NextRequest } from "next/server";

/**
 * Premier filtre : sans cookie de session Supabase, rien n'est rendu et aucune
 * requête ne part vers la base. Ce n'est PAS la vérification d'identité : elle
 * est faite par requireAdmin() / getAdminUser() dans chaque page et chaque route.
 * Aucun import de Supabase ici (il faisait planter l'ancien middleware).
 */
const SESSION = /^sb-[a-z0-9]+-auth-token(\.\d+)?$/;

// Les en-têtes de next.config.ts ne couvrent pas les réponses du middleware sur Cloudflare.
function avecEntetes(res: NextResponse) {
  res.headers.set("X-Frame-Options", "DENY");
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  return res;
}

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/auth/")) return NextResponse.next();
  if (req.cookies.getAll().some((c) => SESSION.test(c.name) && c.value)) return NextResponse.next();
  if (pathname.startsWith("/api/")) return avecEntetes(NextResponse.json({ error: "Non autorisé" }, { status: 401 }));
  return avecEntetes(NextResponse.redirect(new URL("/auth/sign-in", req.url)));
}

export const config = {
  // `/_next/image` reste filtré : ce service d'images n'a pas à servir des inconnus.
  matcher: ["/((?!_next/static|favicon.ico).*)"],
};
