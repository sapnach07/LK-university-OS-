# Architecture Cloudflare (Optionnelle et Gratuite) — LK University OS

LK University OS fonctionne **100 % hors ligne et en local** par défaut (IndexedDB v2 avec stockage binaire `media_blobs`).
Lorsque vous décidez de synchroniser automatiquement vos données entre **Windows** et **Android**, vous pouvez déployer **manuellement** votre propre backend Cloudflare gratuit.

> Aucune ressource Cloudflare n'est créée et aucun déploiement n'est déclenché automatiquement.

## Rôles des services

1. **Cloudflare D1** (`cloudflare/schema.sql`) : données universitaires structurées (années, semestres, UE, matières, notes, séances, tâches, paramètres), comptes utilisateurs (`lk_users`), sessions révocables hachées (`lk_sessions`), appareils (`lk_devices`), métadonnées R2 avec empreinte SHA-256 (`lk_documents_meta`), journal idempotent (`lk_sync_operations`) et historique (`lk_sync_audit`). **Aucun fichier binaire n'est stocké dans D1.**
2. **Cloudflare R2** : fichiers binaires réels (PDF, images, audio, autres documents) envoyés depuis `media_blobs`, vérifiés par **SHA-256** à l'envoi (`PUT`) et au téléchargement (`GET`).
3. **Cloudflare KV** : métadonnées de dernière synchronisation et limitation de débit anti-bruteforce sur `/auth/login` et `/auth/register`.
4. **Cloudflare Workers** (`cloudflare/worker.ts`) : API sécurisée par sessions réelles et CORS restreint (`ALLOWED_ORIGINS`).

## Limites du forfait gratuit Cloudflare (à surveiller)

- **D1 (gratuit)** : 5 Go de stockage, 5 M lectures/jour, 100 k écritures/jour. Snapshot limité par sécurité à **1,5 Mo** dans le Worker.
- **R2 (gratuit)** : 10 Go de stockage, 1 M opérations Class A/mois, 10 M opérations Class B/mois. Quota par défaut dans `wrangler.toml` fixé à **500 Mo** par utilisateur et **25 Mo** par fichier (modifiables).
- **KV (gratuit)** : 100 k lectures/jour, 1 k écritures/jour.
- **Workers (gratuit)** : 100 k requêtes/jour.

Le stockage cloud n'est **pas illimité**. L'application regroupe automatiquement les modifications (debounce 4 s, max 15 s) et ignore les fichiers déjà présents avec la même empreinte SHA-256 pour préserver vos quotas.

## Sécurité

- Aucun mot de passe ni jeton n'est codé en dur dans le client.
- Les mots de passe sont hachés avec **PBKDF2-HMAC-SHA256** (100 000 itérations, sel aléatoire unique).
- Seul le **SHA-256** des jetons de session est stocké dans D1 (avec poivre optionnel `SESSION_PEPPER`).
- Côté navigateur / APK, le jeton de session reste **uniquement en mémoire vive** (jamais dans `localStorage` ni `IndexedDB`).
- `ALLOW_OPEN_SIGNUP = "false"` par défaut : une fois votre premier compte créé, personne d'autre ne peut s'inscrire sur votre Worker.
- `ALLOWED_ORIGINS` restreint strictement les domaines autorisés (aucun wildcard `*` sur les routes authentifiées).

## Procédure de déploiement manuel

```bash
cd cloudflare

# 1. Créer les ressources gratuites
npx wrangler d1 create lk-university-db
npx wrangler r2 bucket create lk-university-files
npx wrangler kv namespace create LK_META_KV

# 2. Renseigner database_id, kv id et ALLOWED_ORIGINS exact dans cloudflare/wrangler.toml
#    (ajoutez l'URL de votre app Web/Pages, capacitor://localhost, https://localhost, etc.)

# 3. Initialiser le schéma D1
npx wrangler d1 execute lk-university-db --remote --file=./schema.sql

# 4. Définir le secret serveur (chaîne aléatoire longue)
npx wrangler secret put SESSION_PEPPER

# 5. Déployer le Worker
npx wrangler deploy
```

Ensuite, dans **LK University OS → Paramètres → Stockage et synchronisation** (ou **Sauvegarde & Sync**), saisissez l'URL de votre Worker, créez votre premier compte (mot de passe ≥ 10 caractères), puis activez la synchronisation automatique regroupée.
