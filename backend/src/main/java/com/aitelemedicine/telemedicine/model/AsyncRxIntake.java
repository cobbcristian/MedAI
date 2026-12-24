package com.aitelemedicine.telemedicine.model;

import jakarta.persistence.*;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.AllArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

@Entity
@Table(name = "async_rx_intakes")
@Data
@NoArgsConstructor
@AllArgsConstructor
public class AsyncRxIntake {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "intake_id", nullable = false, unique = true)
    private String intakeId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private IntakeCategory category;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private IntakeStatus status = IntakeStatus.pending_review;

    @Column(name = "patient_id")
    private Long patientId;

    @Column(name = "first_name", nullable = false)
    private String firstName;

    @Column(name = "last_name", nullable = false)
    private String lastName;

    @Column(name = "date_of_birth", nullable = false)
    private LocalDate dateOfBirth;

    @Column(nullable = false)
    private String email;

    @Column(nullable = false)
    private String phone;

    @Column(name = "florida_county", nullable = false)
    private String floridaCounty;

    @Column(name = "medical_answers", columnDefinition = "JSON")
    private String medicalAnswers;

    @Enumerated(EnumType.STRING)
    @Column(name = "pharmacy_type", nullable = false)
    private PharmacyType pharmacyType;

    @Column(name = "local_pharmacy_name")
    private String localPharmacyName;

    @Column(name = "local_pharmacy_address")
    private String localPharmacyAddress;

    @Column(name = "local_pharmacy_phone")
    private String localPharmacyPhone;

    @Column(name = "visit_price", nullable = false)
    private BigDecimal visitPrice;

    @Enumerated(EnumType.STRING)
    @Column(name = "payment_status")
    private PaymentStatus paymentStatus = PaymentStatus.pending;

    @Column(name = "stripe_payment_intent_id")
    private String stripePaymentIntentId;

    @Column(name = "referral_code_used")
    private String referralCodeUsed;

    @Column(name = "discount_applied")
    private BigDecimal discountApplied = BigDecimal.ZERO;

    @Column(name = "reviewed_by")
    private Long reviewedBy;

    @Column(name = "reviewed_at")
    private LocalDateTime reviewedAt;

    @Column(name = "review_notes")
    private String reviewNotes;

    @Column(name = "prescription_id")
    private Long prescriptionId;

    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    @Column(name = "updated_at")
    private LocalDateTime updatedAt = LocalDateTime.now();

    @PreUpdate
    protected void onUpdate() {
        this.updatedAt = LocalDateTime.now();
    }

    public enum IntakeCategory {
        glp1, hair_loss, ed, skincare, refill
    }

    public enum IntakeStatus {
        pending_review, in_review, approved, denied, needs_info, cancelled
    }

    public enum PharmacyType {
        costplus, amazon, healthwarehouse, lillydirect, novocare, local
    }

    public enum PaymentStatus {
        pending, paid, refunded, failed
    }
}
