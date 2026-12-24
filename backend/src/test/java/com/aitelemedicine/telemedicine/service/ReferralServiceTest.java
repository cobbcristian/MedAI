package com.aitelemedicine.telemedicine.service;

import com.aitelemedicine.telemedicine.model.ReferralCode;
import com.aitelemedicine.telemedicine.repository.ReferralCodeRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class ReferralServiceTest {

    @Mock
    private ReferralCodeRepository referralCodeRepository;

    @InjectMocks
    private ReferralService referralService;

    private ReferralCode testReferralCode;

    @BeforeEach
    void setUp() {
        testReferralCode = new ReferralCode();
        testReferralCode.setId(1L);
        testReferralCode.setCode("MEDAIABC123");
        testReferralCode.setOwnerEmail("test@example.com");
        testReferralCode.setOwnerName("John Doe");
        testReferralCode.setIsActive(true);
        testReferralCode.setTimesUsed(0);
        testReferralCode.setTotalCreditsEarned(BigDecimal.ZERO);
    }

    @Test
    void createReferralCodeForPatient_NewPatient_CreatesCode() {
        when(referralCodeRepository.findByOwnerEmail("new@example.com")).thenReturn(Optional.empty());
        when(referralCodeRepository.existsByCode(anyString())).thenReturn(false);
        when(referralCodeRepository.save(any(ReferralCode.class))).thenAnswer(i -> i.getArgument(0));

        ReferralCode result = referralService.createReferralCodeForPatient("new@example.com", "Jane Doe");

        assertNotNull(result);
        assertEquals("new@example.com", result.getOwnerEmail());
        assertEquals("Jane Doe", result.getOwnerName());
        assertTrue(result.getCode().startsWith("MEDAI"));
        assertTrue(result.getIsActive());
        verify(referralCodeRepository, times(1)).save(any(ReferralCode.class));
    }

    @Test
    void createReferralCodeForPatient_ExistingPatient_ReturnsExisting() {
        when(referralCodeRepository.findByOwnerEmail("test@example.com")).thenReturn(Optional.of(testReferralCode));

        ReferralCode result = referralService.createReferralCodeForPatient("test@example.com", "John Doe");

        assertEquals(testReferralCode, result);
        verify(referralCodeRepository, never()).save(any(ReferralCode.class));
    }

    @Test
    void validateReferralCode_ValidCode_ReturnsValid() {
        when(referralCodeRepository.findByCodeAndIsActiveTrue("MEDAIABC123")).thenReturn(Optional.of(testReferralCode));

        Map<String, Object> result = referralService.validateReferralCode("MEDAIABC123");

        assertTrue((Boolean) result.get("valid"));
        assertEquals("John", result.get("referrerName"));
        assertEquals(15, result.get("discountAmount"));
    }

    @Test
    void validateReferralCode_InvalidCode_ReturnsInvalid() {
        when(referralCodeRepository.findByCodeAndIsActiveTrue("INVALID123")).thenReturn(Optional.empty());

        Map<String, Object> result = referralService.validateReferralCode("INVALID123");

        assertFalse((Boolean) result.get("valid"));
        assertNotNull(result.get("message"));
    }

    @Test
    void completeReferralUsage_ValidCode_UpdatesStats() {
        when(referralCodeRepository.findByCode("MEDAIABC123")).thenReturn(Optional.of(testReferralCode));
        when(referralCodeRepository.save(any(ReferralCode.class))).thenAnswer(i -> i.getArgument(0));

        referralService.completeReferralUsage("MEDAIABC123", "referred@example.com");

        assertEquals(1, testReferralCode.getTimesUsed());
        assertEquals(new BigDecimal("15.00"), testReferralCode.getTotalCreditsEarned());
        verify(referralCodeRepository, times(1)).save(testReferralCode);
    }

    @Test
    void getReferralStats_ExistingCode_ReturnsStats() {
        testReferralCode.setTimesUsed(5);
        testReferralCode.setTotalCreditsEarned(new BigDecimal("75.00"));
        when(referralCodeRepository.findByOwnerEmail("test@example.com")).thenReturn(Optional.of(testReferralCode));

        Map<String, Object> stats = referralService.getReferralStats("test@example.com");

        assertEquals("MEDAIABC123", stats.get("code"));
        assertEquals(5, stats.get("timesUsed"));
        assertEquals(new BigDecimal("75.00"), stats.get("totalCreditsEarned"));
        assertTrue((Boolean) stats.get("isActive"));
    }

    @Test
    void getReferralStats_NoCode_ReturnsEmptyStats() {
        when(referralCodeRepository.findByOwnerEmail("unknown@example.com")).thenReturn(Optional.empty());

        Map<String, Object> stats = referralService.getReferralStats("unknown@example.com");

        assertNull(stats.get("code"));
        assertEquals(0, stats.get("timesUsed"));
        assertEquals(0, stats.get("totalCreditsEarned"));
    }

    @Test
    void createReferralCode_GeneratesValidFormat() {
        when(referralCodeRepository.findByOwnerEmail("new@example.com")).thenReturn(Optional.empty());
        when(referralCodeRepository.existsByCode(anyString())).thenReturn(false);
        when(referralCodeRepository.save(any(ReferralCode.class))).thenAnswer(i -> i.getArgument(0));

        ReferralCode result = referralService.createReferralCodeForPatient("new@example.com", "Test User");

        assertNotNull(result.getCode());
        assertTrue(result.getCode().startsWith("MEDAI"));
        assertEquals(11, result.getCode().length());
    }
}
