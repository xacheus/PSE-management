# Supabase setup — PSE Businesses

Supabase is the target central backend for PSE Businesses: PostgreSQL, Auth, Storage and Edge Functions. The migration is deliberately additive first; do not delete the existing Firebase project until the application has been migrated, tested and the production data reconciled.

## 1. Create the project
1. Create a Supabase project for **PSE Businesses**.
2. Open Project Settings → API and copy the Project URL and anon/publishable key.
3. Add these to the Vercel project as build-time environment variables and to local `.env.local`:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Never put a `service_role` key, database password, or source-platform private credential in a `VITE_*` variable or browser code.

## 2. Create the database
Run `supabase/migrations/202612290001_initial_schema.sql` in the Supabase SQL Editor (or apply it with Supabase CLI). It creates PSE profiles, portfolio, services, financial records, subscriptions, investments, customers, announcements, contact messages, notifications, audit logs, integration status and sync-job tables, with Row Level Security enabled.

## 3. Bootstrap the first administrator
1. Register the intended administrator through Supabase Auth.
2. In the SQL Editor, verify the new user ID and promote only that account:
   `update public.profiles set role = 'admin' where id = '<AUTH_USER_UUID>';`
3. Never allow a browser user to update their own role. The supplied RLS policy blocks self-promotion.

## 4. Storage
Create private buckets for internal documents and receipts. Use public buckets only for approved public portfolio images. Add bucket policies before uploading any sensitive material. Do not store payment card data or privileged integration keys in Storage.

## 5. Source-platform integrations
PSE's central database does not automatically gain access to Xacheus, CMT or SeedwelHub. Configure each connector only after mapping its real source schema and authorising a restricted read-only endpoint or database identity. AI Secretary should expose a narrow read-only billing/reporting API or database role. Keep credentials in Supabase Edge Function secrets (or another server-side secret manager), never in browser env vars or Git.

Required secret names will be added after connector endpoints and schemas are verified. Do not create placeholder credentials and do not mark an integration connected until a real authenticated sync succeeds.

## 6. Current migration boundary
This commit adds the Supabase client foundation, environment template and database migration. The existing React data store and authentication flow still need to be switched from Firebase to Supabase and the existing dashboard pages then need end-to-end testing. Until that application cutover is completed, keep the current Firebase deployment available; do not claim the live site is already running on Supabase.
