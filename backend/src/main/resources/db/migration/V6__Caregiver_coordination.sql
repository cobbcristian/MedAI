-- Caregiver coordination: multi-profile access, reconciled medication lists,
-- shared visit calendar, and revocable family-update links.
-- Organizational/informational only. Does not depend on EHR or lab syncs.

CREATE TABLE care_profiles (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    owner_user_id BIGINT NOT NULL,
    kind VARCHAR(20) NOT NULL,
    display_name VARCHAR(120) NOT NULL,
    relationship VARCHAR(60),
    date_of_birth VARCHAR(20),
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_care_profiles_owner (owner_user_id),
    CONSTRAINT fk_care_profiles_owner FOREIGN KEY (owner_user_id) REFERENCES users(id)
);

CREATE TABLE profile_memberships (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    profile_id BIGINT NOT NULL,
    user_id BIGINT,
    invite_email VARCHAR(120) NOT NULL,
    role VARCHAR(20) NOT NULL,
    status VARCHAR(20) NOT NULL,
    invite_token VARCHAR(80) UNIQUE,
    invited_by_user_id BIGINT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    accepted_at DATETIME,
    revoked_at DATETIME,
    INDEX idx_memberships_profile (profile_id),
    INDEX idx_memberships_user (user_id),
    INDEX idx_memberships_email (invite_email),
    CONSTRAINT fk_memberships_profile FOREIGN KEY (profile_id) REFERENCES care_profiles(id),
    CONSTRAINT fk_memberships_user FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE medication_source_documents (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    profile_id BIGINT NOT NULL,
    uploaded_by_user_id BIGINT NOT NULL,
    original_filename VARCHAR(255) NOT NULL,
    content_type VARCHAR(120),
    storage_path VARCHAR(500) NOT NULL,
    extracted_text TEXT,
    parse_note VARCHAR(500),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_med_docs_profile (profile_id),
    CONSTRAINT fk_med_docs_profile FOREIGN KEY (profile_id) REFERENCES care_profiles(id)
);

CREATE TABLE profile_medications (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    profile_id BIGINT NOT NULL,
    name VARCHAR(200) NOT NULL,
    normalized_name VARCHAR(200) NOT NULL,
    dosage VARCHAR(120),
    timing VARCHAR(160),
    prescriber VARCHAR(160),
    source VARCHAR(20) NOT NULL,
    source_document_id BIGINT,
    status VARCHAR(20) NOT NULL,
    review_status VARCHAR(20) NOT NULL,
    replaced_by_id BIGINT,
    notes TEXT,
    created_by_user_id BIGINT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_profile_meds_profile (profile_id),
    INDEX idx_profile_meds_normalized (profile_id, normalized_name),
    CONSTRAINT fk_profile_meds_profile FOREIGN KEY (profile_id) REFERENCES care_profiles(id),
    CONSTRAINT fk_profile_meds_document FOREIGN KEY (source_document_id) REFERENCES medication_source_documents(id)
);

CREATE TABLE medication_review_flags (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    profile_id BIGINT NOT NULL,
    kind VARCHAR(40) NOT NULL,
    left_medication_id BIGINT NOT NULL,
    right_medication_id BIGINT NOT NULL,
    summary VARCHAR(500) NOT NULL,
    status VARCHAR(20) NOT NULL,
    resolution_note VARCHAR(500),
    resolved_by_user_id BIGINT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    resolved_at DATETIME,
    INDEX idx_med_flags_profile (profile_id, status),
    CONSTRAINT fk_med_flags_profile FOREIGN KEY (profile_id) REFERENCES care_profiles(id)
);

CREATE TABLE care_visits (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    profile_id BIGINT NOT NULL,
    title VARCHAR(200) NOT NULL,
    provider_name VARCHAR(160),
    location VARCHAR(200),
    scheduled_at DATETIME NOT NULL,
    duration_minutes INT,
    reason TEXT,
    questions_to_ask TEXT,
    notes TEXT,
    status VARCHAR(20) NOT NULL,
    created_by_user_id BIGINT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_care_visits_profile (profile_id, scheduled_at),
    CONSTRAINT fk_care_visits_profile FOREIGN KEY (profile_id) REFERENCES care_profiles(id)
);

CREATE TABLE family_updates (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    profile_id BIGINT NOT NULL,
    visit_id BIGINT,
    title VARCHAR(200) NOT NULL,
    body TEXT NOT NULL,
    created_by_user_id BIGINT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_family_updates_profile (profile_id),
    CONSTRAINT fk_family_updates_profile FOREIGN KEY (profile_id) REFERENCES care_profiles(id),
    CONSTRAINT fk_family_updates_visit FOREIGN KEY (visit_id) REFERENCES care_visits(id)
);

CREATE TABLE family_update_share_links (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    profile_id BIGINT NOT NULL,
    update_id BIGINT NOT NULL,
    token VARCHAR(80) NOT NULL UNIQUE,
    created_by_user_id BIGINT,
    expires_at DATETIME,
    revoked_at DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_share_links_token (token),
    CONSTRAINT fk_share_links_profile FOREIGN KEY (profile_id) REFERENCES care_profiles(id),
    CONSTRAINT fk_share_links_update FOREIGN KEY (update_id) REFERENCES family_updates(id)
);
