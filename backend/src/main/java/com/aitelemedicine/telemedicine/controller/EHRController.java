package com.aitelemedicine.telemedicine.controller;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * Placeholder for EHR/FHIR access. Caregiver medication lists do not depend on this controller.
 */
@RestController
@RequestMapping("/api/ehr")
public class EHRController {

    @GetMapping("/status")
    public ResponseEntity<Map<String, String>> status() {
        return ResponseEntity.ok(Map.of("status", "not-required-for-caregiver-lists"));
    }
}
