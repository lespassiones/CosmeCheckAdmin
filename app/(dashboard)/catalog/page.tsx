import { requireAdmin } from "@/lib/authGuard";
import { redirect } from "next/navigation";

/** Catalog has no landing of its own — default to Products. */
export default async function CatalogIndex() {
  await requireAdmin();
  redirect("/catalog/products");
}
