-- M2.01 implements short outings only. Guest drafts remain on the client.
-- Existing Identity/Discovery rows and applied migrations are not changed.
CREATE TABLE outing (
 id uuid PRIMARY KEY,
 owner_id uuid NOT NULL REFERENCES user_account(id),
 creation_key uuid NOT NULL,
 creation_hash text NOT NULL CHECK (creation_hash ~ '^[0-9a-f]{64}$'),
 title text NOT NULL CHECK (title=btrim(title) AND char_length(title) BETWEEN 1 AND 120),
 proposed_time timestamptz,
 status text NOT NULL CHECK (status IN ('draft','ready')),
 version integer NOT NULL DEFAULT 1 CHECK (version>0),
 deleted_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(owner_id,creation_key)
);
CREATE INDEX outing_owner_active ON outing(owner_id,updated_at DESC,id) WHERE deleted_at IS NULL;

CREATE TABLE outing_item (
 outing_id uuid NOT NULL REFERENCES outing(id),
 catalog_item_id uuid NOT NULL REFERENCES catalog_item(id),
 position integer NOT NULL CHECK (position BETWEEN 1 AND 5),
 note text CHECK (note IS NULL OR char_length(note)<=500),
 PRIMARY KEY(outing_id,catalog_item_id),
 UNIQUE(outing_id,position)
);
CREATE INDEX outing_item_catalog ON outing_item(catalog_item_id);

CREATE TABLE share_link (
 id uuid PRIMARY KEY,
 outing_id uuid NOT NULL REFERENCES outing(id),
 token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
 expires_at timestamptz NOT NULL,
 revoked_at timestamptz,
 public_projection jsonb NOT NULL CHECK (jsonb_typeof(public_projection)='object'),
 outing_version integer NOT NULL CHECK (outing_version>0),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (expires_at>created_at)
);
CREATE INDEX share_link_outing ON share_link(outing_id,created_at DESC,id);
CREATE INDEX share_link_expiry ON share_link(expires_at) WHERE revoked_at IS NULL;

-- Outings owns its audit trail. Do not write to Identity's private audit table.
CREATE TABLE outing_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 outing_id uuid NOT NULL REFERENCES outing(id),
 actor_id uuid NOT NULL REFERENCES user_account(id),
 request_id uuid NOT NULL,
 action text NOT NULL CHECK (action IN ('created','updated','deleted','share_created','share_revoked')),
 reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 500 AND char_length(btrim(reason))>0),
 version integer NOT NULL CHECK (version>0),
 share_link_id uuid REFERENCES share_link(id),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX outing_audit_outing ON outing_audit(outing_id,id DESC);

-- Full-list replacement may temporarily have no choices inside a transaction.
-- Check the final state at commit, including both parents if an item is moved.
CREATE FUNCTION check_outing_integrity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE targets uuid[]; target uuid; current_status text; choices integer; first_position integer; last_position integer;
BEGIN
 IF TG_TABLE_NAME='outing' THEN
   targets:=ARRAY[NEW.id];
 ELSIF TG_OP='INSERT' THEN
   targets:=ARRAY[NEW.outing_id];
 ELSIF TG_OP='DELETE' THEN
   targets:=ARRAY[OLD.outing_id];
 ELSE
   targets:=ARRAY[OLD.outing_id,NEW.outing_id];
 END IF;

 -- NO KEY UPDATE serializes parent checks without conflicting with the KEY
 -- SHARE locks acquired by the child FK. Deterministic order avoids move races.
 PERFORM id FROM outing WHERE id=ANY(targets) ORDER BY id FOR NO KEY UPDATE;
 FOR target IN SELECT DISTINCT value FROM unnest(targets) AS ids(value) ORDER BY value LOOP
   SELECT status INTO current_status FROM outing WHERE id=target;
   IF NOT FOUND THEN CONTINUE; END IF;
   SELECT count(*)::integer,min(position),max(position)
     INTO choices,first_position,last_position FROM outing_item WHERE outing_id=target;
   IF choices>5 OR (choices>0 AND (first_position<>1 OR last_position<>choices)) THEN
     RAISE EXCEPTION 'Outing choices must have contiguous positions from one to at most five' USING ERRCODE='23514';
   END IF;
   IF current_status='ready' AND choices=0 THEN
     RAISE EXCEPTION 'A ready outing requires one to five choices' USING ERRCODE='23514';
   END IF;
 END LOOP;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER outing_integrity AFTER INSERT OR UPDATE ON outing
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_outing_integrity();
CREATE CONSTRAINT TRIGGER outing_integrity AFTER INSERT OR UPDATE OR DELETE ON outing_item
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_outing_integrity();
