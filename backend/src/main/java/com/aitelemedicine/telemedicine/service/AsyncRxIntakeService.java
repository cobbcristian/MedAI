package com.aitelemedicine.telemedicine.service;

import com.aitelemedicine.telemedicine.model.AsyncRxIntake;
import com.aitelemedicine.telemedicine.model.ReferralCode;
import com.aitelemedicine.telemedicine.repository.AsyncRxIntakeRepository;
import com.aitelemedicine.telemedicine.repository.ReferralCodeRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.*;

@Service
public class AsyncRxIntakeService {

    private static final BigDecimal REFERRAL_DISCOUNT = new BigDecimal("15.00");
    private static final BigDecimal REFERRAL_CREDIT = new BigDecimal("15.00");
    private static final BigDecimal SIMPLE_REFILL_PRICE = new BigDecimal("39.00");
    private static final BigDecimal STANDARD_VISIT_PRICE = new BigDecimal("49.00");
    private static final BigDecimal MULTI_MED_PRICE = new BigDecimal("69.00");

    @Autowired
    private AsyncRxIntakeRepository intakeRepository;

    @Autowired
    private ReferralCodeRepository referralCodeRepository;

    @Autowired
    private ReferralService referralService;

    @Autowired
    private ObjectMapper objectMapper;

    @Transactional
    public Map<String, Object> submitIntake(Map<String, Object> intakeData) {
        Map<String, Object> response = new HashMap<>();

        try {
            AsyncRxIntake intake = new AsyncRxIntake();
            
            intake.setIntakeId(UUID.randomUUID().toString());
            
            String categoryStr = (String) intakeData.get("category");
            intake.setCategory(AsyncRxIntake.IntakeCategory.valueOf(categoryStr.replace("-", "_")));
            
            @SuppressWarnings("unchecked")
            Map<String, Object> patientInfo = (Map<String, Object>) intakeData.get("patientInfo");
            intake.setFirstName((String) patientInfo.get("firstName"));
            intake.setLastName((String) patientInfo.get("lastName"));
            intake.setEmail((String) patientInfo.get("email"));
            intake.setPhone((String) patientInfo.get("phone"));
            intake.setFloridaCounty((String) patientInfo.get("floridaCounty"));
            
            String dobStr = (String) patientInfo.get("dateOfBirth");
            intake.setDateOfBirth(java.time.LocalDate.parse(dobStr));
            
            @SuppressWarnings("unchecked")
            Map<String, Object> medicalAnswers = (Map<String, Object>) intakeData.get("medicalAnswers");
            intake.setMedicalAnswers(objectMapper.writeValueAsString(medicalAnswers));
            
            @SuppressWarnings("unchecked")
            Map<String, Object> pharmacyPref = (Map<String, Object>) intakeData.get("pharmacyPreference");
            String pharmacyType = (String) pharmacyPref.get("type");
            intake.setPharmacyType(AsyncRxIntake.PharmacyType.valueOf(pharmacyType));
            
            if ("local".equals(pharmacyType)) {
                intake.setLocalPharmacyName((String) pharmacyPref.get("name"));
                intake.setLocalPharmacyAddress((String) pharmacyPref.get("address"));
                intake.setLocalPharmacyPhone((String) pharmacyPref.get("phone"));
            }
            
            BigDecimal visitPrice = determineVisitPrice(intake.getCategory());
            intake.setVisitPrice(visitPrice);
            
            String referralCode = (String) intakeData.getOrDefault("referralCode", null);
            String patientEmail = intake.getEmail();
            
            if (referralCode != null && !referralCode.isEmpty()) {
                Optional<ReferralCode> refCodeOpt = referralCodeRepository.findByCodeAndIsActiveTrue(referralCode);
                if (refCodeOpt.isPresent()) {
                    ReferralCode refCode = refCodeOpt.get();
                    
                    if (refCode.getOwnerEmail().equalsIgnoreCase(patientEmail)) {
                    } else {
                        List<AsyncRxIntake> existingIntakes = intakeRepository.findByEmail(patientEmail);
                        if (existingIntakes.isEmpty()) {
                            intake.setReferralCodeUsed(referralCode);
                            intake.setDiscountApplied(REFERRAL_DISCOUNT);
                            BigDecimal discountedPrice = visitPrice.subtract(REFERRAL_DISCOUNT);
                            intake.setVisitPrice(discountedPrice.compareTo(BigDecimal.ZERO) > 0 ? discountedPrice : BigDecimal.ZERO);
                        }
                    }
                }
            }
            
            intake.setStatus(AsyncRxIntake.IntakeStatus.pending_review);
            intake.setPaymentStatus(AsyncRxIntake.PaymentStatus.pending);
            
            intakeRepository.save(intake);
            
            ReferralCode newReferralCode = referralService.createReferralCodeForPatient(
                intake.getEmail(),
                intake.getFirstName() + " " + intake.getLastName()
            );
            
            response.put("success", true);
            response.put("intakeId", intake.getIntakeId());
            response.put("referralCode", newReferralCode.getCode());
            response.put("message", "Intake submitted successfully. A clinician will review within 24 hours.");
            
        } catch (Exception e) {
            response.put("success", false);
            response.put("message", "Failed to submit intake: " + e.getMessage());
        }
        
        return response;
    }

    public Map<String, Object> getIntakeDetails(String intakeId) {
        Map<String, Object> response = new HashMap<>();
        
        Optional<AsyncRxIntake> intakeOpt = intakeRepository.findByIntakeId(intakeId);
        if (intakeOpt.isEmpty()) {
            response.put("success", false);
            response.put("message", "Intake not found");
            return response;
        }
        
        AsyncRxIntake intake = intakeOpt.get();
        response.put("success", true);
        response.put("intakeId", intake.getIntakeId());
        response.put("status", intake.getStatus().name());
        response.put("category", intake.getCategory().name());
        // Only show first name initial + last name for minimal PII exposure
        response.put("patientName", intake.getFirstName().charAt(0) + ". " + intake.getLastName());
        response.put("pharmacyType", intake.getPharmacyType().name());
        response.put("createdAt", intake.getCreatedAt().toString());
        response.put("estimatedReview", "24 hours");
        
        Optional<ReferralCode> refCode = referralCodeRepository.findByOwnerEmail(intake.getEmail());
        refCode.ifPresent(code -> response.put("referralCode", code.getCode()));
        
        return response;
    }

    public Map<String, Object> getPricingConfig() {
        Map<String, Object> pricing = new HashMap<>();
        pricing.put("simpleRefill", 39);
        pricing.put("standardVisit", 49);
        pricing.put("multiMedication", 69);
        pricing.put("medaiPassMonthly", 9);
        pricing.put("referralDiscount", 15);
        pricing.put("referralCredit", 15);
        return pricing;
    }

    public List<AsyncRxIntake> getPendingIntakes() {
        return intakeRepository.findByStatusOrderByCreatedAtDesc(AsyncRxIntake.IntakeStatus.pending_review);
    }

    @Transactional
    public void updateIntakeStatus(String intakeId, AsyncRxIntake.IntakeStatus newStatus, Long reviewerId, String notes) {
        Optional<AsyncRxIntake> intakeOpt = intakeRepository.findByIntakeId(intakeId);
        if (intakeOpt.isPresent()) {
            AsyncRxIntake intake = intakeOpt.get();
            intake.setStatus(newStatus);
            intake.setReviewedBy(reviewerId);
            intake.setReviewedAt(java.time.LocalDateTime.now());
            intake.setReviewNotes(notes);
            intakeRepository.save(intake);
            
            if (newStatus == AsyncRxIntake.IntakeStatus.approved && intake.getReferralCodeUsed() != null) {
                referralService.completeReferralUsage(intake.getReferralCodeUsed(), intake.getEmail());
            }
        }
    }

    private BigDecimal determineVisitPrice(AsyncRxIntake.IntakeCategory category) {
        switch (category) {
            case refill:
                return SIMPLE_REFILL_PRICE;
            case glp1:
            case hair_loss:
            case ed:
            case skincare:
            default:
                return STANDARD_VISIT_PRICE;
        }
    }
}
