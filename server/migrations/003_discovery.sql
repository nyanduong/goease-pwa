-- PostGIS is a database prerequisite installed by a database administrator.
-- Do not create privileged extensions or reset any existing data in this runner.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension e JOIN pg_namespace n ON n.oid=e.extnamespace
                 WHERE e.extname='postgis' AND n.nspname='public') THEN
    RAISE EXCEPTION 'Discovery requires PostGIS installed in public by a database administrator';
  END IF;
  PERFORM public.ST_Distance(public.ST_SetSRID(public.ST_MakePoint(105.78,10.03),4326)::public.geography,
                            public.ST_SetSRID(public.ST_MakePoint(105.78,10.03),4326)::public.geography);
END $$;

CREATE TABLE geographic_area (
 code text PRIMARY KEY CHECK (code ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
 name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 300),
 time_zone text NOT NULL DEFAULT 'Asia/Ho_Chi_Minh' CHECK (time_zone='Asia/Ho_Chi_Minh')
);
CREATE TABLE discovery_category (code text PRIMARY KEY, name text NOT NULL);
CREATE TABLE discovery_audience (code text PRIMARY KEY, name text NOT NULL);
INSERT INTO geographic_area(code,name) VALUES ('can-tho','Cần Thơ');
INSERT INTO discovery_category VALUES
 ('song-nuoc','Sông nước'),('van-hoa','Văn hóa'),('thien-nhien','Thiên nhiên'),
 ('am-thuc','Ẩm thực'),('cho-dia-phuong','Chợ địa phương'),('su-kien','Sự kiện');
INSERT INTO discovery_audience VALUES
 ('mot-minh','Một mình'),('ban-be','Bạn bè'),('cap-doi','Cặp đôi'),('gia-dinh','Gia đình');

CREATE TABLE catalog_item (
 id uuid PRIMARY KEY,
 kind text NOT NULL CHECK (kind IN ('place','experience','event')),
 slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug)<=100),
 title text NOT NULL CHECK (length(btrim(title)) BETWEEN 2 AND 160),
 summary text NOT NULL CHECK (length(btrim(summary)) BETWEEN 1 AND 300),
 description text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 6000),
 area_code text NOT NULL REFERENCES geographic_area(code),
 address text,
 point public.geometry(Point,4326),
 price_status text NOT NULL CHECK (price_status IN ('unknown','free','known')),
 price_min integer, price_max integer,
 currency text NOT NULL DEFAULT 'VND' CHECK (currency='VND'),
 price_note text,
 schedule_status text NOT NULL CHECK (schedule_status IN ('unknown','weekly','by_arrangement')),
 schedule_summary text,
 website text, phone text,
 publication_status text NOT NULL DEFAULT 'draft' CHECK (publication_status IN ('draft','published')),
 verification_status text NOT NULL DEFAULT 'unverified' CHECK (verification_status IN ('unverified','verified')),
 location_verified boolean NOT NULL DEFAULT false,
 schedule_verified boolean NOT NULL DEFAULT false,
 version integer NOT NULL DEFAULT 1 CHECK (version>0),
 content_revision integer NOT NULL DEFAULT 1 CHECK (content_revision>0),
 verified_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(id,kind),
 CHECK ((price_status='unknown' AND price_min IS NULL AND price_max IS NULL) OR
        (price_status='free' AND price_min IS NOT NULL AND price_max IS NOT NULL AND price_min=0 AND price_max=0) OR
        (price_status='known' AND price_min IS NOT NULL AND price_max IS NOT NULL AND price_min>0 AND price_max>=price_min AND price_max<=1000000000)),
 CHECK (point IS NULL OR (public.ST_X(point) BETWEEN -180 AND 180 AND public.ST_Y(point) BETWEEN -90 AND 90)),
 CHECK (NOT location_verified OR (point IS NOT NULL AND verification_status='verified')),
 CHECK (NOT schedule_verified OR verification_status='verified'),
 CHECK ((verification_status='verified')=(verified_at IS NOT NULL)),
 CHECK (publication_status<>'published' OR verification_status='verified'),
 CHECK (kind<>'event' OR schedule_status='unknown')
);
CREATE INDEX catalog_area_public ON catalog_item(area_code,publication_status,updated_at DESC,id);
CREATE INDEX catalog_kind_public ON catalog_item(kind,publication_status);
CREATE INDEX catalog_price ON catalog_item(price_min) WHERE price_status<>'unknown';
CREATE INDEX catalog_point ON catalog_item USING gist(point) WHERE location_verified;
CREATE INDEX catalog_geography ON catalog_item USING gist((point::public.geography)) WHERE location_verified;
CREATE INDEX catalog_text ON catalog_item USING gin(to_tsvector('simple',title || ' ' || summary || ' ' || description));

CREATE TABLE place (
 catalog_item_id uuid PRIMARY KEY,
 kind text NOT NULL DEFAULT 'place' CHECK (kind='place'),
 access_information text,
 FOREIGN KEY(catalog_item_id,kind) REFERENCES catalog_item(id,kind) ON DELETE CASCADE
);
CREATE TABLE experience (
 catalog_item_id uuid PRIMARY KEY,
 kind text NOT NULL DEFAULT 'experience' CHECK (kind='experience'),
 place_id uuid REFERENCES place(catalog_item_id),
 conditions text, organizer text,
 FOREIGN KEY(catalog_item_id,kind) REFERENCES catalog_item(id,kind) ON DELETE CASCADE
);
CREATE INDEX experience_place ON experience(place_id);
CREATE TABLE event_occurrence (
 catalog_item_id uuid PRIMARY KEY,
 kind text NOT NULL DEFAULT 'event' CHECK (kind='event'),
 place_id uuid REFERENCES place(catalog_item_id),
 experience_id uuid REFERENCES experience(catalog_item_id),
 starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL CHECK (ends_at>starts_at),
 time_zone text NOT NULL DEFAULT 'Asia/Ho_Chi_Minh' CHECK (time_zone='Asia/Ho_Chi_Minh'),
 occurrence_status text NOT NULL CHECK (occurrence_status IN ('scheduled','cancelled')),
 conditions text, organizer text,
 FOREIGN KEY(catalog_item_id,kind) REFERENCES catalog_item(id,kind) ON DELETE CASCADE
);
CREATE INDEX event_time ON event_occurrence(starts_at,ends_at) WHERE occurrence_status='scheduled';
CREATE INDEX event_place ON event_occurrence(place_id);
CREATE INDEX event_experience ON event_occurrence(experience_id);
CREATE TABLE catalog_category (
 catalog_item_id uuid NOT NULL REFERENCES catalog_item(id) ON DELETE CASCADE,
 category_code text NOT NULL REFERENCES discovery_category(code),
 PRIMARY KEY(catalog_item_id,category_code)
);
CREATE INDEX catalog_category_lookup ON catalog_category(category_code,catalog_item_id);
CREATE TABLE catalog_audience (
 catalog_item_id uuid NOT NULL REFERENCES catalog_item(id) ON DELETE CASCADE,
 audience_code text NOT NULL REFERENCES discovery_audience(code),
 PRIMARY KEY(catalog_item_id,audience_code)
);
CREATE INDEX catalog_audience_lookup ON catalog_audience(audience_code,catalog_item_id);
CREATE TABLE catalog_schedule (
 catalog_item_id uuid NOT NULL REFERENCES catalog_item(id) ON DELETE CASCADE,
 weekday integer NOT NULL CHECK (weekday BETWEEN 1 AND 7),
 opens_minute integer NOT NULL CHECK (opens_minute BETWEEN 0 AND 1439),
 closes_minute integer NOT NULL CHECK (closes_minute BETWEEN 1 AND 1440 AND closes_minute>opens_minute),
 PRIMARY KEY(catalog_item_id,weekday,opens_minute)
);
CREATE TABLE source_evidence (
 id uuid PRIMARY KEY,
 catalog_item_id uuid NOT NULL REFERENCES catalog_item(id) ON DELETE CASCADE,
 label text NOT NULL CHECK (length(btrim(label)) BETWEEN 1 AND 300),
 url text NOT NULL CHECK (url ~ '^https?://'),
 rights_status text NOT NULL CHECK (rights_status IN ('unknown','permitted','restricted')),
 rights_basis text,
 observed_at timestamptz NOT NULL,
 scopes text[] NOT NULL CHECK (cardinality(scopes)>0 AND scopes <@ ARRAY['content','location','price','schedule','media']::text[]),
 outcome text NOT NULL CHECK (outcome IN ('pending','confirmed','rejected')),
 review_note text,
 reviewed_revision integer,
 UNIQUE(id,catalog_item_id),
 UNIQUE(catalog_item_id,url),
 CHECK (outcome<>'confirmed' OR (rights_status='permitted' AND rights_basis IS NOT NULL AND review_note IS NOT NULL AND length(btrim(rights_basis))>0 AND length(btrim(review_note))>=10 AND reviewed_revision IS NOT NULL))
);
CREATE INDEX source_evidence_catalog ON source_evidence(catalog_item_id);
CREATE TABLE catalog_image (
 catalog_item_id uuid NOT NULL REFERENCES catalog_item(id) ON DELETE CASCADE,
 position integer NOT NULL CHECK (position BETWEEN 0 AND 7),
 url text NOT NULL CHECK (url ~ '^https?://'), alt text NOT NULL,
 attribution text NOT NULL, license text NOT NULL, license_url text NOT NULL CHECK (license_url ~ '^https?://'),
 source_id uuid NOT NULL,
 PRIMARY KEY(catalog_item_id,position),
 FOREIGN KEY(source_id,catalog_item_id) REFERENCES source_evidence(id,catalog_item_id)
);
-- Catalog owns this audit trail; no writes into Identity's private audit repository.
CREATE TABLE catalog_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 catalog_item_id uuid NOT NULL REFERENCES catalog_item(id),
 actor_id uuid REFERENCES user_account(id),
 request_id uuid NOT NULL,
 action text NOT NULL CHECK (action IN ('created','updated','source_saved','verified','published','unpublished','seeded')),
 item_version integer NOT NULL,
 reason text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (actor_id IS NOT NULL OR action='seeded')
);
CREATE INDEX catalog_audit_item ON catalog_audit(catalog_item_id,id DESC);

-- Deferred checks enforce subtype completeness and publication evidence at commit.
CREATE FUNCTION check_catalog_integrity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target uuid; item catalog_item%ROWTYPE; required text[]; scope text;
BEGIN
 IF TG_TABLE_NAME='catalog_item' THEN target := COALESCE(NEW.id,OLD.id);
 ELSE target := COALESCE(NEW.catalog_item_id,OLD.catalog_item_id); END IF;
 SELECT * INTO item FROM catalog_item WHERE id=target;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF (SELECT count(*) FROM (
   SELECT catalog_item_id FROM place WHERE catalog_item_id=target UNION ALL
   SELECT catalog_item_id FROM experience WHERE catalog_item_id=target UNION ALL
   SELECT catalog_item_id FROM event_occurrence WHERE catalog_item_id=target
 ) sub)<>1 THEN RAISE EXCEPTION 'Catalog requires exactly one subtype' USING ERRCODE='23514'; END IF;
 IF NOT EXISTS(SELECT 1 FROM catalog_category WHERE catalog_item_id=target) THEN
   RAISE EXCEPTION 'Catalog requires a category' USING ERRCODE='23514';
 END IF;
 IF (item.schedule_status='weekly') <> EXISTS(SELECT 1 FROM catalog_schedule WHERE catalog_item_id=target) THEN
   RAISE EXCEPTION 'Schedule status must match weekly windows' USING ERRCODE='23514';
 END IF;
 IF item.verification_status='verified' THEN
   required := ARRAY['content'];
   IF item.point IS NOT NULL THEN required:=array_append(required,'location'); END IF;
   IF item.price_status<>'unknown' THEN required:=array_append(required,'price'); END IF;
   IF item.schedule_status<>'unknown' OR item.kind='event' THEN required:=array_append(required,'schedule'); END IF;
   FOREACH scope IN ARRAY required LOOP
     IF NOT EXISTS(SELECT 1 FROM source_evidence s WHERE s.catalog_item_id=target AND s.rights_status='permitted'
       AND s.outcome='confirmed' AND s.reviewed_revision=item.content_revision AND scope=ANY(s.scopes)) THEN
       RAISE EXCEPTION 'Verified catalog requires current evidence' USING ERRCODE='23514';
     END IF;
   END LOOP;
   IF EXISTS(SELECT 1 FROM source_evidence WHERE catalog_item_id=target AND outcome<>'rejected' AND rights_status<>'permitted') OR
      EXISTS(SELECT 1 FROM catalog_image i JOIN source_evidence s ON s.id=i.source_id WHERE i.catalog_item_id=target
        AND (s.outcome<>'confirmed' OR s.reviewed_revision IS DISTINCT FROM item.content_revision OR NOT ('media'=ANY(s.scopes)))) THEN
      RAISE EXCEPTION 'Catalog has restricted, unknown or unreviewed media rights' USING ERRCODE='23514';
   END IF;
 END IF;
 RETURN NULL;
END $$;
DO $$ DECLARE table_name text; BEGIN
 FOREACH table_name IN ARRAY ARRAY['catalog_item','place','experience','event_occurrence','catalog_category','catalog_schedule','source_evidence','catalog_image'] LOOP
   EXECUTE format('CREATE CONSTRAINT TRIGGER catalog_integrity AFTER INSERT OR UPDATE OR DELETE ON %I DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION check_catalog_integrity()',table_name);
 END LOOP;
END $$;
