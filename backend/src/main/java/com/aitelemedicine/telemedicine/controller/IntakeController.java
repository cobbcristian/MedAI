package com.aitelemedicine.telemedicine.controller;

import com.aitelemedicine.telemedicine.service.AsyncRxIntakeService;
import com.aitelemedicine.telemedicine.service.ReferralService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api")
@CrossOrigin(origins = "*")
public class IntakeController {

    @Autowired
    private AsyncRxIntakeService intakeService;

    @Autowired
    private ReferralService referralService;

    @PostMapping("/intake/submit")
    public ResponseEntity<Map<String, Object>> submitIntake(@RequestBody Map<String, Object> intakeData) {
        Map<String, Object> result = intakeService.submitIntake(intakeData);
        return ResponseEntity.ok(result);
    }

    @GetMapping("/intake/{intakeId}")
    public ResponseEntity<Map<String, Object>> getIntake(@PathVariable String intakeId) {
        Map<String, Object> result = intakeService.getIntakeDetails(intakeId);
        if (result.get("success").equals(false)) {
            return ResponseEntity.notFound().build();
        }
        return ResponseEntity.ok(result);
    }

    @GetMapping("/pricing")
    public ResponseEntity<Map<String, Object>> getPricing() {
        return ResponseEntity.ok(intakeService.getPricingConfig());
    }

    @GetMapping("/referrals/validate/{code}")
    public ResponseEntity<Map<String, Object>> validateReferralCode(@PathVariable String code) {
        return ResponseEntity.ok(referralService.validateReferralCode(code));
    }

    @GetMapping("/referrals/stats")
    public ResponseEntity<Map<String, Object>> getReferralStats(@RequestParam String email) {
        return ResponseEntity.ok(referralService.getReferralStats(email));
    }
}
