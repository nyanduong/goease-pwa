ALTER TABLE share_link
  ADD COLUMN mode text NOT NULL DEFAULT 'snapshot',
  ALTER COLUMN public_projection DROP NOT NULL,
  ADD CONSTRAINT share_link_projection_mode CHECK (
    (mode = 'snapshot' AND public_projection IS NOT NULL) OR
    (mode = 'live' AND public_projection IS NULL)
  );

-- Expired grants are closed under the outing lock before issuing a replacement.
CREATE UNIQUE INDEX share_link_current_invitation ON share_link(outing_id)
  WHERE mode = 'live' AND revoked_at IS NULL;

ALTER TABLE outing_audit DROP CONSTRAINT outing_audit_action_check,
  ADD CONSTRAINT outing_audit_action_check CHECK (action IN (
    'created','updated','deleted','share_created','share_revoked','share_expiry_updated'
  ));
