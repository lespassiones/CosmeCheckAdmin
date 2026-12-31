import { requireAdmin } from "@/lib/authGuard";
import { OfferView } from "@/components/offer/OfferView";
import { fetchOffer } from "@/lib/queries/offer";

export const metadata = { title: "Nouvelle offre" };
export const dynamic = "force-dynamic";

export default async function OfferPage() {
  await requireAdmin();
  return <OfferView data={await fetchOffer()} />;
}
