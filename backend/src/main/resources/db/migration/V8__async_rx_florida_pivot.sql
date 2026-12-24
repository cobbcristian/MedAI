-- MedAI Florida Async Rx Pivot - Database Migration
-- Version 7: Async Rx Intake, Pharmacy Routing, Referral System, MedAI Pass Subscriptions

-- Async Rx Intake Submissions
CREATE TABLE async_rx_intakes (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    intake_id VARCHAR(36) NOT NULL UNIQUE,
    category ENUM('glp1', 'hair_loss', 'ed', 'skincare', 'refill') NOT NULL,
    status ENUM('pending_review', 'in_review', 'approved', 'denied', 'needs_info', 'cancelled') DEFAULT 'pending_review',
    
    -- Patient Info
    patient_id BIGINT NULL,
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    date_of_birth DATE NOT NULL,
    email VARCHAR(255) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    florida_county VARCHAR(100) NOT NULL,
    
    -- Medical Answers (JSON)
    medical_answers JSON NOT NULL,
    
    -- Pharmacy Routing
    pharmacy_type ENUM('costplus', 'amazon', 'healthwarehouse', 'lillydirect', 'novocare', 'local') NOT NULL,
    local_pharmacy_name VARCHAR(255) NULL,
    local_pharmacy_address TEXT NULL,
    local_pharmacy_phone VARCHAR(20) NULL,
    
    -- Visit Pricing
    visit_price DECIMAL(10,2) NOT NULL,
    payment_status ENUM('pending', 'paid', 'refunded', 'failed') DEFAULT 'pending',
    stripe_payment_intent_id VARCHAR(255) NULL,
    
    -- Referral
    referral_code_used VARCHAR(20) NULL,
    discount_applied DECIMAL(10,2) DEFAULT 0,
    
    -- Review Info
    reviewed_by BIGINT NULL,
    reviewed_at TIMESTAMP NULL,
    review_notes TEXT NULL,
    prescription_id BIGINT NULL,
    
    -- Timestamps
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    
    INDEX idx_intake_id (intake_id),
    INDEX idx_patient_email (email),
    INDEX idx_category (category),
    INDEX idx_status (status),
    INDEX idx_created_at (created_at),
    INDEX idx_referral_code (referral_code_used)
);

-- Referral Codes
CREATE TABLE referral_codes (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    code VARCHAR(20) NOT NULL UNIQUE,
    owner_patient_id BIGINT NULL,
    owner_email VARCHAR(255) NOT NULL,
    owner_name VARCHAR(200) NULL,
    
    -- Stats
    times_used INT DEFAULT 0,
    total_credits_earned DECIMAL(10,2) DEFAULT 0,
    
    -- Status
    is_active BOOLEAN DEFAULT TRUE,
    
    -- Timestamps
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    
    INDEX idx_code (code),
    INDEX idx_owner_email (owner_email),
    INDEX idx_is_active (is_active)
);

-- Referral Usage Tracking
CREATE TABLE referral_usages (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    referral_code_id BIGINT NOT NULL,
    referred_patient_email VARCHAR(255) NOT NULL,
    intake_id BIGINT NOT NULL,
    
    -- Credits
    discount_given DECIMAL(10,2) NOT NULL DEFAULT 15.00,
    credit_earned DECIMAL(10,2) NOT NULL DEFAULT 15.00,
    credit_paid_out BOOLEAN DEFAULT FALSE,
    
    -- Status
    status ENUM('pending', 'completed', 'cancelled') DEFAULT 'pending',
    
    -- Timestamps
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMP NULL,
    
    INDEX idx_referral_code (referral_code_id),
    INDEX idx_referred_email (referred_patient_email),
    INDEX idx_intake (intake_id),
    CONSTRAINT fk_referral_code FOREIGN KEY (referral_code_id) REFERENCES referral_codes(id),
    CONSTRAINT fk_referral_intake FOREIGN KEY (intake_id) REFERENCES async_rx_intakes(id)
);

-- MedAI Pass Subscriptions
CREATE TABLE medai_pass_subscriptions (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    patient_id BIGINT NULL,
    email VARCHAR(255) NOT NULL,
    
    -- Subscription Details
    status ENUM('trial', 'active', 'cancelled', 'expired', 'paused') DEFAULT 'trial',
    plan_type ENUM('monthly') DEFAULT 'monthly',
    price_cents INT NOT NULL DEFAULT 900,
    
    -- Stripe
    stripe_customer_id VARCHAR(255) NULL,
    stripe_subscription_id VARCHAR(255) NULL,
    
    -- Dates
    trial_start_date TIMESTAMP NULL,
    trial_end_date TIMESTAMP NULL,
    subscription_start_date TIMESTAMP NULL,
    current_period_start TIMESTAMP NULL,
    current_period_end TIMESTAMP NULL,
    cancelled_at TIMESTAMP NULL,
    
    -- Features enabled
    ai_lab_interpretation BOOLEAN DEFAULT TRUE,
    wearable_sync BOOLEAN DEFAULT TRUE,
    refill_reminders BOOLEAN DEFAULT TRUE,
    caregiver_sharing BOOLEAN DEFAULT TRUE,
    priority_support BOOLEAN DEFAULT TRUE,
    
    -- Timestamps
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    
    INDEX idx_email (email),
    INDEX idx_patient (patient_id),
    INDEX idx_status (status),
    INDEX idx_stripe_subscription (stripe_subscription_id)
);

-- Patient Credits (for referral rewards)
CREATE TABLE patient_credits (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    patient_email VARCHAR(255) NOT NULL,
    patient_id BIGINT NULL,
    
    -- Credit Info
    credit_type ENUM('referral_reward', 'promotional', 'refund', 'manual') NOT NULL,
    amount DECIMAL(10,2) NOT NULL,
    description VARCHAR(255) NULL,
    
    -- Source
    source_referral_usage_id BIGINT NULL,
    
    -- Usage
    is_used BOOLEAN DEFAULT FALSE,
    used_on_intake_id BIGINT NULL,
    used_at TIMESTAMP NULL,
    
    -- Expiration
    expires_at TIMESTAMP NULL,
    
    -- Timestamps
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    
    INDEX idx_patient_email (patient_email),
    INDEX idx_is_used (is_used),
    INDEX idx_expires_at (expires_at)
);

-- Pricing Configuration Table
CREATE TABLE pricing_config (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    config_key VARCHAR(100) NOT NULL UNIQUE,
    config_value JSON NOT NULL,
    description VARCHAR(255) NULL,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- Insert default pricing configuration
INSERT INTO pricing_config (config_key, config_value, description) VALUES
('visit_pricing', '{"simple_refill": 39, "standard_visit": 49, "multi_medication": 69}', 'Flat-fee async Rx visit pricing'),
('medai_pass', '{"monthly_price": 9, "trial_days": 7}', 'MedAI Pass subscription pricing'),
('referral_program', '{"give_amount": 15, "get_amount": 15, "max_referrals_per_month": 50}', 'Give $15, Get $15 referral program'),
('cash_pharmacies', '["costplus", "amazon", "healthwarehouse", "lillydirect", "novocare", "local"]', 'Supported cash pharmacy options');

-- Create indexes for performance
CREATE INDEX idx_intakes_pharmacy ON async_rx_intakes (pharmacy_type, status);
CREATE INDEX idx_intakes_created_category ON async_rx_intakes (created_at, category);
CREATE INDEX idx_credits_available ON patient_credits (patient_email, is_used, expires_at);
