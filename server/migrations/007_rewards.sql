CREATE TABLE reward_partner (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, quota integer NOT NULL CHECK(quota>0),
 verified_by uuid NOT NULL REFERENCES user_account(id), verified_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE reward_venue (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), partner_id uuid NOT NULL REFERENCES reward_partner(id), name text NOT NULL
);
CREATE TABLE reward_assignment (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), venue_id uuid NOT NULL REFERENCES reward_venue(id),
 email text NOT NULL, role text NOT NULL CHECK(role IN ('manager','staff')),
 status text NOT NULL DEFAULT 'invited' CHECK(status IN ('invited','active','disabled')),
 account_id uuid REFERENCES user_account(id), invited_by uuid NOT NULL REFERENCES user_account(id),
 CHECK(status<>'active' OR account_id IS NOT NULL)
);
CREATE UNIQUE INDEX reward_assignment_current ON reward_assignment(venue_id,email) WHERE status<>'disabled';
CREATE TABLE reward_offer (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), venue_id uuid NOT NULL REFERENCES reward_venue(id),
 family_id uuid NOT NULL, version integer NOT NULL CHECK(version>0), UNIQUE(family_id,version),
 title text NOT NULL, benefit text NOT NULL, conditions text NOT NULL, sponsor text NOT NULL,
 quota integer NOT NULL CHECK(quota>0), starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL CHECK(ends_at>starts_at),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','live','paused','superseded'))
);
CREATE UNIQUE INDEX reward_offer_live ON reward_offer(family_id) WHERE status='live';
CREATE TABLE reward_voucher (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), offer_id uuid NOT NULL REFERENCES reward_offer(id),
 family_id uuid NOT NULL, owner_id uuid NOT NULL REFERENCES user_account(id),
 code text NOT NULL UNIQUE, issued_at timestamptz NOT NULL DEFAULT now(), voided_at timestamptz,
 UNIQUE(owner_id,family_id)
);
CREATE INDEX reward_voucher_offer ON reward_voucher(offer_id);
CREATE TABLE reward_attempt (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), operation_id uuid NOT NULL, assignment_id uuid NOT NULL REFERENCES reward_assignment(id),
 code_digest text NOT NULL, voucher_id uuid REFERENCES reward_voucher(id),
 outcome text NOT NULL CHECK(outcome IN ('redeemed','already_used','unavailable','expired','void')),
 at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(assignment_id,operation_id)
);
CREATE UNIQUE INDEX reward_redeem_once ON reward_attempt(voucher_id) WHERE outcome='redeemed';
CREATE TABLE reward_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, actor_id uuid NOT NULL REFERENCES user_account(id),
 request_id uuid NOT NULL, target_id uuid NOT NULL, action text NOT NULL, reason text NOT NULL, at timestamptz NOT NULL DEFAULT now()
);
