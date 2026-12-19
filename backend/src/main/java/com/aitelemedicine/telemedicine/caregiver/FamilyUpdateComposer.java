package com.aitelemedicine.telemedicine.caregiver;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Builds a plain-English family update from caregiver-entered visit and medication list data.
 * The text is organizational. It does not give medical advice and includes no ads or donation prompts.
 */
public final class FamilyUpdateComposer {

    public static final String DISCLAIMER =
            "This note is an organizational summary for the family. It is not medical advice and does not replace the clinician.";

    private static final DateTimeFormatter WHEN =
            DateTimeFormatter.ofPattern("EEEE, MMMM d, yyyy 'at' h:mm a", Locale.US);
    private static final DateTimeFormatter PREPARED =
            DateTimeFormatter.ofPattern("MMMM d, yyyy", Locale.US);

    private FamilyUpdateComposer() {
    }

    public record MedicationLine(String name, String dosage, String timing, String prescriber) {
    }

    public record VisitLine(
            String title,
            String providerName,
            String location,
            LocalDateTime scheduledAt,
            String reason,
            String questionsToAsk
    ) {
    }

    public record UpdateDraft(String title, String body) {
    }

    public static UpdateDraft compose(
            String profileName,
            LocalDateTime preparedAt,
            VisitLine visit,
            List<MedicationLine> confirmedMedications,
            int itemsWaitingForReview
    ) {
        String name = blankTo(profileName, "this family member");
        StringBuilder body = new StringBuilder();
        body.append("Family update for ").append(name).append('\n');
        body.append("Prepared on ").append(preparedAt == null ? "the day this was created" : preparedAt.format(PREPARED))
                .append("\n\n");

        if (visit != null) {
            body.append("Upcoming visit\n");
            if (visit.scheduledAt() != null) {
                body.append(visit.scheduledAt().format(WHEN));
            } else {
                body.append("A visit is on the shared calendar");
            }
            if (notBlank(visit.providerName())) {
                body.append(" with ").append(visit.providerName().trim());
            }
            if (notBlank(visit.location())) {
                body.append(" at ").append(visit.location().trim());
            }
            body.append(".\n");
            if (notBlank(visit.title())) {
                body.append("Visit title: ").append(visit.title().trim()).append('\n');
            }
            if (notBlank(visit.reason())) {
                body.append("Reason noted by the family: ").append(visit.reason().trim()).append('\n');
            }
            body.append('\n');

            List<String> questions = splitQuestions(visit.questionsToAsk());
            body.append("Questions the family wants to ask\n");
            if (questions.isEmpty()) {
                body.append("- No questions have been added yet.\n");
            } else {
                for (String question : questions) {
                    body.append("- ").append(question).append('\n');
                }
            }
            body.append('\n');
        } else {
            body.append("No upcoming visit was selected for this update.\n\n");
        }

        body.append("Medications on the confirmed list\n");
        if (confirmedMedications == null || confirmedMedications.isEmpty()) {
            body.append("- No confirmed medications are on the list yet.\n");
        } else {
            for (MedicationLine medication : confirmedMedications) {
                body.append("- ").append(formatMedication(medication)).append('\n');
            }
        }
        body.append('\n');

        if (itemsWaitingForReview > 0) {
            body.append("Items still waiting for caregiver review: ")
                    .append(itemsWaitingForReview)
                    .append(itemsWaitingForReview == 1 ? " item.\n\n" : " items.\n\n");
        }

        body.append(DISCLAIMER);
        String title = "Family update for " + name;
        return new UpdateDraft(title, body.toString());
    }

    static String formatMedication(MedicationLine medication) {
        List<String> parts = new ArrayList<>();
        parts.add(blankTo(medication.name(), "Unnamed entry"));
        if (notBlank(medication.dosage())) {
            parts.add(medication.dosage().trim());
        }
        if (notBlank(medication.timing())) {
            parts.add(medication.timing().trim());
        }
        String line = String.join(", ", parts);
        if (notBlank(medication.prescriber())) {
            line += ", source: " + medication.prescriber().trim();
        }
        return line;
    }

    static List<String> splitQuestions(String questions) {
        List<String> result = new ArrayList<>();
        if (questions == null || questions.isBlank()) {
            return result;
        }
        for (String line : questions.split("\\r?\\n")) {
            String trimmed = line.replaceFirst("^[-*]\\s*", "").trim();
            if (!trimmed.isEmpty()) {
                result.add(trimmed);
            }
        }
        return result;
    }

    private static boolean notBlank(String value) {
        return value != null && !value.isBlank();
    }

    private static String blankTo(String value, String fallback) {
        return notBlank(value) ? value.trim() : fallback;
    }
}
