import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Toutes les pages de l'admin sont dynamiques (force-dynamic) : aucun cache à garder.
export default defineCloudflareConfig({});
