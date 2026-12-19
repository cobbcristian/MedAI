package com.aitelemedicine.telemedicine.caregiver;

import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class FamilyUpdateComposerTest {

    @Test
    void writesPlainEnglishUpdateWithoutAdviceAdsOrDonations() {
        FamilyUpdateComposer.UpdateDraft draft = FamilyUpdateComposer.compose(
                "Margaret Chen",
                LocalDateTime.of(2026, 12, 19, 9, 0),
                new FamilyUpdateComposer.VisitLine(
                        "Blood pressure follow-up",
                        "Dr. Patel",
                        "Riverside Clinic",
                        LocalDateTime.of(2027, 1, 6, 10, 0),
                        "blood pressure follow-up",
                        "Should we bring the home log?"
                ),
                List.of(new FamilyUpdateComposer.MedicationLine("Lisinopril", "10 mg", "morning", "Dr. Patel")),
                1
        );

        assertTrue(draft.body().contains("Family update for Margaret Chen"));
        assertTrue(draft.body().contains("Dr. Patel"));
        assertTrue(draft.body().contains("Lisinopril, 10 mg, morning"));
        assertTrue(draft.body().contains("Should we bring the home log?"));
        assertTrue(draft.body().contains("not medical advice"));
        assertFalse(draft.body().toLowerCase().contains("donat"));
        assertFalse(draft.body().toLowerCase().contains("advert"));
        assertFalse(draft.body().toLowerCase().contains("pricing"));
        assertFalse(draft.body().toLowerCase().contains("you should stop"));
    }
}
