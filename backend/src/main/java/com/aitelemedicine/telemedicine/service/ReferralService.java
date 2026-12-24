package com.aitelemedicine.telemedicine.service;

import com.aitelemedicine.telemedicine.model.ReferralCode;
import com.aitelemedicine.telemedicine.repository.ReferralCodeRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.security.SecureRandom;
import java.util.*;

@Service
public class ReferralService {

    private static final String CODE_PREFIX = "MEDAI";
    private static final int CODE_LENGTH = 6;
    private static final String CODE_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    private static final BigDecimal REFERRAL_CREDIT = new BigDecimal("15.00");

    @Autowired
    private ReferralCodeRepository referralCodeRepository;

    private final SecureRandom random = new SecureRandom();

    @Transactional
    public ReferralCode createReferralCodeForPatient(String email, String name) {
        Optional<ReferralCode> existing = referralCodeRepository.findByOwnerEmail(email);
        if (existing.isPresent()) {
            return existing.get();
        }

        ReferralCode referralCode = new ReferralCode();
        referralCode.setCode(generateUniqueCode());
        referralCode.setOwnerEmail(email);
        referralCode.setOwnerName(name);
        referralCode.setIsActive(true);
        referralCode.setTimesUsed(0);
        referralCode.setTotalCreditsEarned(BigDecimal.ZERO);

        return referralCodeRepository.save(referralCode);
    }

    private String generateUniqueCode() {
        String code;
        int attempts = 0;
        do {
            StringBuilder sb = new StringBuilder(CODE_PREFIX);
            for (int i = 0; i < CODE_LENGTH; i++) {
                sb.append(CODE_CHARS.charAt(random.nextInt(CODE_CHARS.length())));
            }
            code = sb.toString();
            attempts++;
        } while (referralCodeRepository.existsByCode(code) && attempts < 100);
        
        return code;
    }

    public Map<String, Object> validateReferralCode(String code) {
        Map<String, Object> response = new HashMap<>();
        
        Optional<ReferralCode> refCodeOpt = referralCodeRepository.findByCodeAndIsActiveTrue(code);
        if (refCodeOpt.isPresent()) {
            ReferralCode refCode = refCodeOpt.get();
            response.put("valid", true);
            response.put("referrerName", getFirstName(refCode.getOwnerName()));
            response.put("discountAmount", 15);
        } else {
            response.put("valid", false);
            response.put("message", "Invalid or expired referral code");
        }
        
        return response;
    }

    private String getFirstName(String fullName) {
        if (fullName == null || fullName.isEmpty()) {
            return "A friend";
        }
        String[] parts = fullName.trim().split("\\s+");
        return parts[0];
    }

    @Transactional
    public void completeReferralUsage(String code, String referredEmail) {
        Optional<ReferralCode> refCodeOpt = referralCodeRepository.findByCode(code);
        if (refCodeOpt.isPresent()) {
            ReferralCode refCode = refCodeOpt.get();
            refCode.setTimesUsed(refCode.getTimesUsed() + 1);
            refCode.setTotalCreditsEarned(refCode.getTotalCreditsEarned().add(REFERRAL_CREDIT));
            referralCodeRepository.save(refCode);
        }
    }

    public Map<String, Object> getReferralStats(String email) {
        Map<String, Object> stats = new HashMap<>();
        
        Optional<ReferralCode> refCodeOpt = referralCodeRepository.findByOwnerEmail(email);
        if (refCodeOpt.isPresent()) {
            ReferralCode refCode = refCodeOpt.get();
            stats.put("code", refCode.getCode());
            stats.put("timesUsed", refCode.getTimesUsed());
            stats.put("totalCreditsEarned", refCode.getTotalCreditsEarned());
            stats.put("isActive", refCode.getIsActive());
        } else {
            stats.put("code", null);
            stats.put("timesUsed", 0);
            stats.put("totalCreditsEarned", 0);
        }
        
        return stats;
    }
}
