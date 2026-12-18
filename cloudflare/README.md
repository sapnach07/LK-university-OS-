# Architecture Cloudflare (Optionnelle et Gratuite) — LK University OS

LK University OS fonctionne **100 % hors ligne et en local** par défaut (IndexedDB sur Windows/Web, stockage local sur Android).
Lorsque vous souhaitez synchroniser vos données entre votre PC Windows et votre téléphone Android, vous pouvez connecter gratuitement votre propre compte Cloudflare :

1. **Cloudflare Pages** : héberge le build Web (`npm run build` -> dossier `dist/`).
2. **Cloudflare Workers** : exécute `cloudflare/worker.ts` (API `/health`, `/sync/pull`, `/sync/push`, `/files/*`).
3. **Cloudflare D1** : base SQLite serverless initialisée avec `cloudflare/schema.sql`.
4. **Cloudflare R2** : stockage des pièces jointes (PDF, images, notes vocales).
5. **Cloudflare KV** : métadonnées de dernière synchronisation.

## Procédure manuelle (aucun déploiement automatique n'est déclenché)

```bash
cd cloudflare
npx wrangler d1 create lk-university-db
npx wrangler d1 execute lk-university-db --file=./schema.sql
npx wrangler r2 bucket create lk-university-files
npx wrangler kv namespace create LK_META_KV
# Renseignez les IDs obtenus dans cloudflare/wrangler.toml
npx wrangler secret put SYNC_BEARER_TOKEN
npx wrangler deploy
```

Ensuite, dans **Paramètres > Synchronisation & Cloud** de l'application, saisissez l'URL de votre Worker et votre jeton personnel.
