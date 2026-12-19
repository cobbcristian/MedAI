package com.aitelemedicine.telemedicine.caregiver;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class MedicationReconcilerTest {

    @Test
    void flagsDuplicateWhenNameAndDosageMatch() {
        List<MedicationReconciler.ReviewFlag> flags = MedicationReconciler.findFlags(List.of(
                med(1L, "Lisinopril", "10 mg", "MANUAL"),
                med(2L, "Lisinopril tablet", "10mg", "DOCUMENT")
        ));

        assertEquals(1, flags.size());
        assertEquals(MedicationReconciler.FlagKind.POSSIBLE_DUPLICATE, flags.get(0).kind());
        assertTrue(flags.get(0).summary().contains("not medical advice"));
    }

    @Test
    void flagsDoseChangeWhenNameMatchesAndDosageDiffers() {
        List<MedicationReconciler.ReviewFlag> flags = MedicationReconciler.findFlags(List.of(
                med(1L, "Metformin", "500 mg", "MANUAL"),
                med(2L, "Metformin", "1000 mg", "DOCUMENT")
        ));

        assertEquals(1, flags.size());
        assertEquals(MedicationReconciler.FlagKind.DOSE_CHANGE, flags.get(0).kind());
    }

    @Test
    void flagsPossibleReplacementForSimilarNames() {
        List<MedicationReconciler.ReviewFlag> flags = MedicationReconciler.findFlags(List.of(
                med(1L, "Atorvastatin", "20 mg", "MANUAL"),
                med(2L, "Atorvastatin calcium", "20 mg", "DOCUMENT")
        ));

        assertEquals(1, flags.size());
        assertEquals(MedicationReconciler.FlagKind.POSSIBLE_REPLACEMENT, flags.get(0).kind());
    }

    @Test
    void ignoresStoppedEntries() {
        MedicationReconciler.MedicationSnapshot stopped = new MedicationReconciler.MedicationSnapshot(
                2L, "Lisinopril", "10 mg", "morning", "Dr. Chen", "DOCUMENT", "STOPPED");
        List<MedicationReconciler.ReviewFlag> flags = MedicationReconciler.findFlags(List.of(
                med(1L, "Lisinopril", "10 mg", "MANUAL"),
                stopped
        ));
        assertTrue(flags.isEmpty());
    }

    private static MedicationReconciler.MedicationSnapshot med(Long id, String name, String dosage, String source) {
        return new MedicationReconciler.MedicationSnapshot(id, name, dosage, "morning", "Dr. Chen", source, "ACTIVE");
    }
}
