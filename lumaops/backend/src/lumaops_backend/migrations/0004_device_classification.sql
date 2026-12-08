-- Persist connector classification so physical modules can be presented as device families.
-- destructive: false

ALTER TABLE devices ADD COLUMN device_type TEXT NOT NULL DEFAULT 'unknown';
ALTER TABLE devices ADD COLUMN metadata_json TEXT NOT NULL DEFAULT '{}';

CREATE INDEX idx_devices_type ON devices(device_type) WHERE deleted_at IS NULL;
