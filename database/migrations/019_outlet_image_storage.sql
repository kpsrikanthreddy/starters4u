-- Public reads for customer-facing food photos; writes only through the authenticated server.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('outlet-images', 'outlet-images', true, 450000, ARRAY['image/jpeg'])
ON CONFLICT (id) DO NOTHING;
-- No anonymous/authenticated upload policy is added. Existing broad storage policies
-- must not grant writes to this bucket; the server uses its service role.
-- Restrictive policies also protect this bucket if broader permissive policies exist.
DROP POLICY IF EXISTS outlet_images_no_client_insert ON storage.objects;
CREATE POLICY outlet_images_no_client_insert ON storage.objects AS RESTRICTIVE FOR INSERT TO anon, authenticated WITH CHECK (bucket_id <> 'outlet-images');
DROP POLICY IF EXISTS outlet_images_no_client_update ON storage.objects;
CREATE POLICY outlet_images_no_client_update ON storage.objects AS RESTRICTIVE FOR UPDATE TO anon, authenticated USING (bucket_id <> 'outlet-images') WITH CHECK (bucket_id <> 'outlet-images');
DROP POLICY IF EXISTS outlet_images_no_client_delete ON storage.objects;
CREATE POLICY outlet_images_no_client_delete ON storage.objects AS RESTRICTIVE FOR DELETE TO anon, authenticated USING (bucket_id <> 'outlet-images');
