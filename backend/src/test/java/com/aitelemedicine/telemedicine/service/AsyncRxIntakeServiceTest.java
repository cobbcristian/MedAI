package com.aitelemedicine.telemedicine.service;

import com.aitelemedicine.telemedicine.model.AsyncRxIntake;
import com.aitelemedicine.telemedicine.model.ReferralCode;
import com.aitelemedicine.telemedicine.repository.AsyncRxIntakeRepository;
import com.aitelemedicine.telemedicine.repository.ReferralCodeRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AsyncRxIntakeServiceTest {

    @Mock
    private AsyncRxIntakeRepository intakeRepository;

    @Mock
    private ReferralCodeRepository referralCodeRepository;

    @Mock
    private ReferralService referralService;

    @Mock
    private ObjectMapper objectMapper;

    @InjectMocks
    private AsyncRxIntakeService intakeService;

    private Map<String, Object> validIntakeData;
    private ReferralCode testReferralCode;

    @BeforeEach
    void setUp() throws Exception {
        validIntakeData = new HashMap<>();
        validIntakeData.put("category", "hair-loss");
        validIntakeData.put("visitPrice", 49);

        Map<String, Object> patientInfo = new HashMap<>();
        patientInfo.put("firstName", "John");
        patientInfo.put("lastName", "Doe");
        patientInfo.put("email", "john@example.com");
        patientInfo.put("phone", "555-123-4567");
        patientInfo.put("floridaCounty", "Miami-Dade");
        patientInfo.put("dateOfBirth", "1990-01-15");
        validIntakeData.put("patientInfo", patientInfo);

        Map<String, Object> pharmacyPref = new HashMap<>();
        pharmacyPref.put("type", "costplus");
        validIntakeData.put("pharmacyPreference", pharmacyPref);

        Map<String, Object> medicalAnswers = new HashMap<>();
        medicalAnswers.put("hairLossPattern", "receding_hairline");
        validIntakeData.put("medicalAnswers", medicalAnswers);

        testReferralCode = new ReferralCode();
        testReferralCode.setCode("MEDAITEST123");
        testReferralCode.setOwnerEmail("john@example.com");
    }

    @Test
    void submitIntake_ValidData_ReturnsSuccess() throws Exception {
        when(objectMapper.writeValueAsString(any())).thenReturn("{}");
        when(intakeRepository.save(any(AsyncRxIntake.class))).thenAnswer(i -> {
            AsyncRxIntake intake = i.getArgument(0);
            intake.setId(1L);
            return intake;
        });
        when(referralService.createReferralCodeForPatient(anyString(), anyString())).thenReturn(testReferralCode);

        Map<String, Object> result = intakeService.submitIntake(validIntakeData);

        assertTrue((Boolean) result.get("success"));
        assertNotNull(result.get("intakeId"));
        assertNotNull(result.get("referralCode"));
        verify(intakeRepository, times(1)).save(any(AsyncRxIntake.class));
    }

    @Test
    void submitIntake_WithReferralCode_AppliesDiscount() throws Exception {
        validIntakeData.put("referralCode", "MEDAIABC123");
        
        ReferralCode existingCode = new ReferralCode();
        existingCode.setCode("MEDAIABC123");
        existingCode.setIsActive(true);
        existingCode.setOwnerEmail("referrer@example.com");
        
        when(referralCodeRepository.findByCodeAndIsActiveTrue("MEDAIABC123")).thenReturn(Optional.of(existingCode));
        when(intakeRepository.findByEmail("john@example.com")).thenReturn(Collections.emptyList());
        when(objectMapper.writeValueAsString(any())).thenReturn("{}");
        when(intakeRepository.save(any(AsyncRxIntake.class))).thenAnswer(i -> {
            AsyncRxIntake intake = i.getArgument(0);
            intake.setId(1L);
            assertEquals("MEDAIABC123", intake.getReferralCodeUsed());
            assertEquals(0, new BigDecimal("15.00").compareTo(intake.getDiscountApplied()));
            assertEquals(0, new BigDecimal("34.00").compareTo(intake.getVisitPrice()));
            return intake;
        });
        when(referralService.createReferralCodeForPatient(anyString(), anyString())).thenReturn(testReferralCode);

        Map<String, Object> result = intakeService.submitIntake(validIntakeData);

        assertTrue((Boolean) result.get("success"));
    }

    @Test
    void submitIntake_InvalidReferralCode_NoDiscount() throws Exception {
        validIntakeData.put("referralCode", "INVALID123");
        
        when(referralCodeRepository.findByCodeAndIsActiveTrue("INVALID123")).thenReturn(Optional.empty());
        when(objectMapper.writeValueAsString(any())).thenReturn("{}");
        when(intakeRepository.save(any(AsyncRxIntake.class))).thenAnswer(i -> {
            AsyncRxIntake intake = i.getArgument(0);
            intake.setId(1L);
            assertNull(intake.getReferralCodeUsed());
            assertEquals(0, new BigDecimal("49.00").compareTo(intake.getVisitPrice()));
            return intake;
        });
        when(referralService.createReferralCodeForPatient(anyString(), anyString())).thenReturn(testReferralCode);

        Map<String, Object> result = intakeService.submitIntake(validIntakeData);

        assertTrue((Boolean) result.get("success"));
    }

    @Test
    void getIntakeDetails_ExistingIntake_ReturnsDetails() {
        AsyncRxIntake intake = new AsyncRxIntake();
        intake.setIntakeId("test-intake-123");
        intake.setStatus(AsyncRxIntake.IntakeStatus.pending_review);
        intake.setCategory(AsyncRxIntake.IntakeCategory.hair_loss);
        intake.setFirstName("John");
        intake.setLastName("Doe");
        intake.setEmail("john@example.com");
        intake.setPharmacyType(AsyncRxIntake.PharmacyType.costplus);
        intake.setCreatedAt(java.time.LocalDateTime.now());

        when(intakeRepository.findByIntakeId("test-intake-123")).thenReturn(Optional.of(intake));
        when(referralCodeRepository.findByOwnerEmail("john@example.com")).thenReturn(Optional.of(testReferralCode));

        Map<String, Object> result = intakeService.getIntakeDetails("test-intake-123");

        assertTrue((Boolean) result.get("success"));
        assertEquals("test-intake-123", result.get("intakeId"));
        assertEquals("John Doe", result.get("patientName"));
        assertEquals("costplus", result.get("pharmacy"));
    }

    @Test
    void getIntakeDetails_NonExistingIntake_ReturnsError() {
        when(intakeRepository.findByIntakeId("nonexistent")).thenReturn(Optional.empty());

        Map<String, Object> result = intakeService.getIntakeDetails("nonexistent");

        assertFalse((Boolean) result.get("success"));
        assertEquals("Intake not found", result.get("message"));
    }

    @Test
    void getPricingConfig_ReturnsCorrectPricing() {
        Map<String, Object> pricing = intakeService.getPricingConfig();

        assertEquals(39, pricing.get("simpleRefill"));
        assertEquals(49, pricing.get("standardVisit"));
        assertEquals(69, pricing.get("multiMedication"));
        assertEquals(9, pricing.get("medaiPassMonthly"));
        assertEquals(15, pricing.get("referralDiscount"));
        assertEquals(15, pricing.get("referralCredit"));
    }

    @Test
    void updateIntakeStatus_ApprovedWithReferral_CompletesReferral() {
        AsyncRxIntake intake = new AsyncRxIntake();
        intake.setIntakeId("test-123");
        intake.setReferralCodeUsed("MEDAIABC123");
        intake.setEmail("referred@example.com");

        when(intakeRepository.findByIntakeId("test-123")).thenReturn(Optional.of(intake));

        intakeService.updateIntakeStatus("test-123", AsyncRxIntake.IntakeStatus.approved, 1L, "Approved");

        verify(referralService, times(1)).completeReferralUsage("MEDAIABC123", "referred@example.com");
        verify(intakeRepository, times(1)).save(intake);
        assertEquals(AsyncRxIntake.IntakeStatus.approved, intake.getStatus());
    }

    @Test
    void submitIntake_SetsCorrectPharmacyType() throws Exception {
        Map<String, Object> pharmacyPref = new HashMap<>();
        pharmacyPref.put("type", "lillydirect");
        validIntakeData.put("pharmacyPreference", pharmacyPref);
        validIntakeData.put("category", "glp1");

        when(objectMapper.writeValueAsString(any())).thenReturn("{}");
        when(intakeRepository.save(any(AsyncRxIntake.class))).thenAnswer(i -> {
            AsyncRxIntake intake = i.getArgument(0);
            intake.setId(1L);
            assertEquals(AsyncRxIntake.PharmacyType.lillydirect, intake.getPharmacyType());
            return intake;
        });
        when(referralService.createReferralCodeForPatient(anyString(), anyString())).thenReturn(testReferralCode);

        Map<String, Object> result = intakeService.submitIntake(validIntakeData);

        assertTrue((Boolean) result.get("success"));
    }

    @Test
    void submitIntake_LocalPharmacy_SavesPharmacyDetails() throws Exception {
        Map<String, Object> pharmacyPref = new HashMap<>();
        pharmacyPref.put("type", "local");
        pharmacyPref.put("name", "Local Pharmacy");
        pharmacyPref.put("address", "123 Main St, Miami, FL");
        pharmacyPref.put("phone", "555-999-8888");
        validIntakeData.put("pharmacyPreference", pharmacyPref);

        when(objectMapper.writeValueAsString(any())).thenReturn("{}");
        when(intakeRepository.save(any(AsyncRxIntake.class))).thenAnswer(i -> {
            AsyncRxIntake intake = i.getArgument(0);
            intake.setId(1L);
            assertEquals(AsyncRxIntake.PharmacyType.local, intake.getPharmacyType());
            assertEquals("Local Pharmacy", intake.getLocalPharmacyName());
            assertEquals("123 Main St, Miami, FL", intake.getLocalPharmacyAddress());
            return intake;
        });
        when(referralService.createReferralCodeForPatient(anyString(), anyString())).thenReturn(testReferralCode);

        Map<String, Object> result = intakeService.submitIntake(validIntakeData);

        assertTrue((Boolean) result.get("success"));
    }
}
