package com.aitelemedicine.telemedicine.service;

import com.aitelemedicine.telemedicine.model.InsuranceClaim;
import com.aitelemedicine.telemedicine.repository.AppointmentRepository;
import com.aitelemedicine.telemedicine.repository.CodeMappingRepository;
import com.aitelemedicine.telemedicine.repository.InsuranceClaimRepository;
import com.aitelemedicine.telemedicine.repository.InsuranceInfoRepository;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;

class EDIClaimServiceClearinghouseTest {

    @Test
    void missingClearinghouseSettingsRefuseSubmissionWithoutBlockingConstruction() {
        EDIClaimService service = new EDIClaimService(
                mock(InsuranceClaimRepository.class),
                mock(CodeMappingRepository.class),
                mock(InsuranceInfoRepository.class),
                mock(AppointmentRepository.class),
                mock(AuditLogService.class)
        );
        ReflectionTestUtils.setField(service, "clearinghouseUrl", "");
        ReflectionTestUtils.setField(service, "clearinghouseUsername", "");
        ReflectionTestUtils.setField(service, "clearinghousePassword", "");

        RuntimeException error = assertThrows(
                RuntimeException.class,
                () -> ReflectionTestUtils.invokeMethod(service, "submitToClearinghouse", new InsuranceClaim())
        );
        assertTrue(error.getMessage().contains("Clearinghouse settings are not configured"));
    }
}
