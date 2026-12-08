-- Persist the last intended state so hardware can be reconciled after OpenRGB restarts.
-- destructive: false

ALTER TABLE devices ADD COLUMN desired_state_json TEXT;

UPDATE devices
SET desired_state_json = (
    SELECT cr.applied_state_json
    FROM command_results AS cr
    JOIN commands AS c ON c.id = cr.command_id
    WHERE cr.device_id = devices.id
      AND cr.status = 'succeeded'
      AND cr.applied_state_json IS NOT NULL
    ORDER BY COALESCE(c.finished_at, c.created_at) DESC, cr.id DESC
    LIMIT 1
);
