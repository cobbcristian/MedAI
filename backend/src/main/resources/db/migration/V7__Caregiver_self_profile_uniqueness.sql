-- One self profile per account. Cared-for profiles keep a null key so they stay unrestricted.
ALTER TABLE care_profiles
    ADD COLUMN self_owner_id BIGINT NULL;

UPDATE care_profiles
SET self_owner_id = owner_user_id
WHERE kind = 'SELF';

CREATE UNIQUE INDEX uk_care_profiles_self_owner ON care_profiles (self_owner_id);
