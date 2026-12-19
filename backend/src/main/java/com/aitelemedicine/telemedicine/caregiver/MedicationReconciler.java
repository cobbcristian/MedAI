package com.aitelemedicine.telemedicine.caregiver;

import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

/**
 * Flags possible duplicates, dose changes, and replacements on a caregiver medication list.
 * Results are organizational prompts for a person to confirm. They are not medical advice.
 */
public final class MedicationReconciler {

    public static final String DISCLAIMER =
            "This check only compares names and dosages on the list. It is not medical advice.";

    private MedicationReconciler() {
    }

    public enum FlagKind {
        POSSIBLE_DUPLICATE,
        DOSE_CHANGE,
        POSSIBLE_REPLACEMENT
    }

    public record MedicationSnapshot(
            Long id,
            String name,
            String dosage,
            String timing,
            String prescriber,
            String source,
            String status
    ) {
    }

    public record ReviewFlag(
            FlagKind kind,
            Long leftMedicationId,
            Long rightMedicationId,
            String summary
    ) {
    }

    public static List<ReviewFlag> findFlags(List<MedicationSnapshot> medications) {
        List<ReviewFlag> flags = new ArrayList<>();
        if (medications == null) {
            return flags;
        }
        List<MedicationSnapshot> active = medications.stream()
                .filter(med -> med != null && med.id() != null)
                .filter(med -> med.status() == null || "ACTIVE".equalsIgnoreCase(med.status()))
                .toList();

        for (int i = 0; i < active.size(); i++) {
            for (int j = i + 1; j < active.size(); j++) {
                ReviewFlag flag = compare(active.get(i), active.get(j));
                if (flag != null) {
                    flags.add(flag);
                }
            }
        }
        return flags;
    }

    static ReviewFlag compare(MedicationSnapshot left, MedicationSnapshot right) {
        String leftName = MedicationNameNormalizer.normalize(left.name());
        String rightName = MedicationNameNormalizer.normalize(right.name());
        if (leftName.isEmpty() || rightName.isEmpty()) {
            return null;
        }

        String leftDose = MedicationNameNormalizer.normalizeDosage(left.dosage());
        String rightDose = MedicationNameNormalizer.normalizeDosage(right.dosage());
        boolean sameName = leftName.equals(rightName);
        boolean sameDose = !leftDose.isEmpty() && leftDose.equals(rightDose);
        boolean dosesDiffer = !leftDose.isEmpty() && !rightDose.isEmpty() && !leftDose.equals(rightDose);
        double similarity = MedicationNameNormalizer.similarity(left.name(), right.name());
        boolean namesClose = similarity >= 0.85 || containsEither(leftName, rightName);

        Long leftId = Math.min(left.id(), right.id());
        Long rightId = Math.max(left.id(), right.id());

        if (sameName && (sameDose || leftDose.isEmpty() || rightDose.isEmpty())) {
            return new ReviewFlag(
                    FlagKind.POSSIBLE_DUPLICATE,
                    leftId,
                    rightId,
                    "Two active entries both use the name \"" + displayName(left, right)
                            + "\". Confirm whether they are the same medication listed twice. " + DISCLAIMER
            );
        }
        if (sameName && dosesDiffer) {
            return new ReviewFlag(
                    FlagKind.DOSE_CHANGE,
                    leftId,
                    rightId,
                    "Two active entries use the name \"" + displayName(left, right)
                            + "\" with different dosages (" + safe(left.dosage()) + " and " + safe(right.dosage())
                            + "). Confirm whether this is a dose change. " + DISCLAIMER
            );
        }
        if (!sameName && namesClose) {
            return new ReviewFlag(
                    FlagKind.POSSIBLE_REPLACEMENT,
                    leftId,
                    rightId,
                    "\"" + safe(left.name()) + "\" and \"" + safe(right.name())
                            + "\" look similar. Confirm whether one entry replaces the other. " + DISCLAIMER
            );
        }
        return null;
    }

    private static boolean containsEither(String left, String right) {
        if (left.length() < 5 || right.length() < 5) {
            return false;
        }
        return left.contains(right) || right.contains(left);
    }

    private static String displayName(MedicationSnapshot left, MedicationSnapshot right) {
        return safe(left.name()).isBlank() ? safe(right.name()) : safe(left.name());
    }

    private static String safe(String value) {
        return value == null ? "" : value.trim();
    }

    public static boolean samePair(ReviewFlag flag, Long leftId, Long rightId, FlagKind kind) {
        long a = Math.min(leftId, rightId);
        long b = Math.max(leftId, rightId);
        return flag.kind() == kind
                && Objects.equals(flag.leftMedicationId(), a)
                && Objects.equals(flag.rightMedicationId(), b);
    }
}
