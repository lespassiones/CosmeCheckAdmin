/**
 * Authentication helpers for the admin dashboard.
 *
 * Rules:
 *   - The dashboard accepts a session iff the user's email is in ADMIN_EMAILS.
 *   - There can only be ONE admin user provisioned (gated by `hasAdmin()`).
 *     After the first sign-up, the sign-up form is hidden — the operator
 *     must add another email to ADMIN_EMAILS (and remove the existing
 *     admin or accept multi-admin) to enroll someone else.
 *
 * `requireAdmin()` is the gate used by every server component / action that
 * touches sensitive data. It redirects to /auth/sign-in when the visitor
 * is not authenticated or not in the allowlist.
 */
import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { supabaseServer } from "./supabase";

function getAdminEmails(): string[] {
  const raw = process.env.ADMIN_EMAILS ?? "";
  return raw
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return getAdminEmails().includes(email.toLowerCase());
}

/**
 * Returns the current admin session, or null. Doesn't redirect.
 * Use this in pages that need optional auth info.
 * `cache` : le layout et la page partagent la même vérification dans un rendu.
 */
export const getAdminUser = cache(async (): Promise<{ id: string; email: string } | null> => {
  const cookieStore = await cookies();
  const sb = supabaseServer(cookieStore);
  const { data } = await sb.auth.getUser();
  const user = data.user;
  if (!user || !isAdminEmail(user.email)) return null;
  return { id: user.id, email: user.email ?? "" };
});

/**
 * Redirects to /auth/sign-in if no valid admin session. Call this at the
 * top of every protected page (Server Components only — never in client).
 * Le layout ne suffit PAS : Next rend la page en parallèle du layout, une page
 * sans cet appel envoie donc ses données à un visiteur anonyme.
 */
export async function requireAdmin(): Promise<{ id: string; email: string }> {
  const admin = await getAdminUser();
  if (!admin) redirect("/auth/sign-in");
  return admin;
}

/**
 * "Has at least one admin already signed up?" — used by the sign-up flow
 * to lock down further enrollment after the first install.
 *
 * Cherche chaque e-mail autorisé directement (`filter` de l'API Admin, absent
 * du client JS), sans parcourir la liste des comptes. Au moindre doute (API en
 * erreur), répond oui : l'inscription reste fermée.
 */
export async function hasAdmin(): Promise<boolean> {
  const allow = getAdminEmails();
  if (allow.length === 0) return false;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  try {
    const found = await Promise.all(
      allow.map(async (email) => {
        const res = await fetch(
          `${url}/auth/v1/admin/users?page=1&per_page=50&filter=${encodeURIComponent(email)}`,
          { headers: { apikey: key, Authorization: `Bearer ${key}` }, cache: "no-store" },
        );
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const { users } = (await res.json()) as { users: { email?: string }[] };
        // `filter` cherche « contient » : on garde l'adresse exacte.
        return users.some((u) => u.email?.toLowerCase() === email);
      }),
    );
    return found.includes(true);
  } catch (e) {
    console.error("[authGuard] hasAdmin", e);
    return true;
  }
}
