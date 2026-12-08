-- Persist optional automation descriptions accepted by the public schema.
-- destructive: false

ALTER TABLE automations ADD COLUMN description TEXT;
