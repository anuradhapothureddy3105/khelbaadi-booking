-- Expired holds are marked released but retain an expiry marker so that
-- confirmation returns HOLD_EXPIRED rather than HOLD_RELEASED.
ALTER TABLE holds ADD COLUMN expired_at INTEGER;

-- Prevent two live holds/bookings for one slot across concurrent requests.
CREATE UNIQUE INDEX holds_one_live_owner_per_slot
ON holds(slot_id)
WHERE status IN ('active', 'confirmed');

-- A confirmed hold maps to exactly one booking, making retries safe.
CREATE UNIQUE INDEX bookings_one_per_hold ON bookings(hold_id);
