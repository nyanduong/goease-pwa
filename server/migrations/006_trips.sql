CREATE TABLE trip (
  id uuid PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES user_account(id),
  request_id uuid NOT NULL,
  request_hash text NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
  current_version integer NOT NULL CHECK (current_version > 0),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  deleted_at timestamptz,
  UNIQUE (owner_id, request_id)
);

CREATE INDEX trip_owner_recent ON trip(owner_id, updated_at DESC, id DESC) WHERE deleted_at IS NULL;

CREATE TABLE trip_revision (
  trip_id uuid NOT NULL REFERENCES trip(id),
  version integer NOT NULL CHECK (version > 0),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120 AND title = btrim(title)),
  start_date date NOT NULL CHECK (start_date BETWEEN DATE '0001-01-01' AND DATE '9999-12-30'),
  days jsonb NOT NULL CHECK (jsonb_typeof(days) = 'array' AND jsonb_array_length(days) BETWEEN 2 AND 14),
  PRIMARY KEY (trip_id, version)
);

ALTER TABLE trip ADD CONSTRAINT trip_current_revision
  FOREIGN KEY (id, current_version) REFERENCES trip_revision(trip_id, version)
  DEFERRABLE INITIALLY DEFERRED;

ALTER TABLE share_link
  ALTER COLUMN outing_id DROP NOT NULL,
  ALTER COLUMN outing_version DROP NOT NULL,
  ADD COLUMN trip_id uuid,
  ADD COLUMN trip_version integer,
  ADD CONSTRAINT share_link_trip_revision FOREIGN KEY (trip_id, trip_version)
    REFERENCES trip_revision(trip_id, version) MATCH FULL,
  ADD CONSTRAINT share_link_target CHECK (
    (outing_id IS NOT NULL AND outing_version IS NOT NULL AND trip_id IS NULL AND trip_version IS NULL)
    OR
    (outing_id IS NULL AND outing_version IS NULL AND trip_id IS NOT NULL AND trip_version IS NOT NULL AND mode = 'live')
  );

CREATE UNIQUE INDEX share_link_active_trip ON share_link(trip_id)
  WHERE trip_id IS NOT NULL AND revoked_at IS NULL;

CREATE TABLE trip_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  trip_id uuid NOT NULL REFERENCES trip(id),
  actor_id uuid NOT NULL REFERENCES user_account(id),
  request_id uuid NOT NULL,
  revision integer NOT NULL,
  action text NOT NULL CHECK (action IN ('created','updated','deleted','invited','expiry_changed','revoked')),
  share_id uuid REFERENCES share_link(id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (trip_id, revision) REFERENCES trip_revision(trip_id, version)
);
