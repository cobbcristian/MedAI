package com.aitelemedicine.telemedicine.caregiver;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Extracts organizational medication lines from uploaded text, CSV, or simple PDF text.
 * Does not interpret clinical meaning and does not call external EHR or lab systems.
 */
public final class DocumentMedicationParser {

    private static final Pattern DOSAGE = Pattern.compile(
            "(\\d+(?:\\.\\d+)?)\\s*(mg|mcg|g|ml|units?)", Pattern.CASE_INSENSITIVE);
    private static final Pattern PRESCRIBER = Pattern.compile(
            "(?:dr\\.?\\s+[A-Z][a-zA-Z.'-]+(?:\\s+[A-Z][a-zA-Z.'-]+)?|prescribed by\\s+[^,;]+)",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern TIMING = Pattern.compile(
            "\\b(once daily|twice daily|three times daily|every morning|every evening|at bedtime|"
                    + "with breakfast|with dinner|with meals|morning|evening|nightly|daily|bid|tid|qid)\\b",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern PDF_STRING = Pattern.compile("\\((?:\\\\.|[^\\\\)])*\\)");

    private DocumentMedicationParser() {
    }

    public record ParsedMedication(String name, String dosage, String timing, String prescriber) {
    }

    public static String extractText(byte[] bytes, String contentType, String filename) {
        if (bytes == null || bytes.length == 0) {
            return "";
        }
        String type = contentType == null ? "" : contentType.toLowerCase(Locale.ROOT);
        String name = filename == null ? "" : filename.toLowerCase(Locale.ROOT);
        if (type.contains("pdf") || name.endsWith(".pdf")) {
            return extractPdfText(bytes);
        }
        if (type.startsWith("text/") || type.contains("csv") || name.endsWith(".txt") || name.endsWith(".csv")) {
            return new String(bytes, StandardCharsets.UTF_8);
        }
        // Photos are stored as source documents. Text must be supplied by the caregiver
        // or already present as readable bytes; this parser does not invent OCR results.
        String asText = new String(bytes, StandardCharsets.UTF_8);
        if (looksLikeText(asText)) {
            return asText;
        }
        return "";
    }

    public static List<ParsedMedication> parse(String text) {
        List<ParsedMedication> parsed = new ArrayList<>();
        if (text == null || text.isBlank()) {
            return parsed;
        }
        String[] lines = text.replace("\r", "\n").split("\n");
        for (String raw : lines) {
            ParsedMedication medication = parseLine(raw);
            if (medication != null) {
                parsed.add(medication);
            }
        }
        return parsed;
    }

    static ParsedMedication parseLine(String raw) {
        if (raw == null) {
            return null;
        }
        String line = raw.trim();
        if (line.isEmpty() || isHeader(line)) {
            return null;
        }

        String[] csv = splitCsv(line);
        if (csv.length >= 2 && !DOSAGE.matcher(csv[0]).find()) {
            String name = csv[0].trim();
            if (name.length() < 2) {
                return null;
            }
            return new ParsedMedication(
                    name,
                    blankToNull(csv.length > 1 ? csv[1] : null),
                    blankToNull(csv.length > 2 ? csv[2] : null),
                    blankToNull(csv.length > 3 ? csv[3] : null)
            );
        }

        Matcher dosageMatcher = DOSAGE.matcher(line);
        if (!dosageMatcher.find() && !looksLikeMedicationLine(line)) {
            return null;
        }

        String dosage = null;
        String namePart = line;
        if (dosageMatcher.find(0)) {
            dosage = dosageMatcher.group().trim();
            namePart = line.substring(0, dosageMatcher.start()).trim();
        }
        namePart = namePart.replaceAll("[,;:\\-]+$", "").trim();
        if (namePart.length() < 2) {
            return null;
        }

        String timing = firstMatch(TIMING, line);
        String prescriber = firstMatch(PRESCRIBER, line);
        return new ParsedMedication(namePart, dosage, timing, prescriber);
    }

    static String extractPdfText(byte[] bytes) {
        String raw = new String(bytes, StandardCharsets.ISO_8859_1);
        Matcher matcher = PDF_STRING.matcher(raw);
        StringBuilder text = new StringBuilder();
        while (matcher.find()) {
            String token = matcher.group();
            token = token.substring(1, token.length() - 1)
                    .replace("\\n", "\n")
                    .replace("\\r", "")
                    .replace("\\(", "(")
                    .replace("\\)", ")")
                    .replace("\\\\", "\\");
            if (!token.isBlank()) {
                if (!text.isEmpty()) {
                    text.append('\n');
                }
                text.append(token);
            }
        }
        return text.toString().replaceAll("[ \\t]{2,}", " ").trim();
    }

    private static boolean looksLikeText(String value) {
        int sample = Math.min(value.length(), 400);
        int printable = 0;
        for (int i = 0; i < sample; i++) {
            char c = value.charAt(i);
            if (c == '\n' || c == '\r' || c == '\t' || (c >= 32 && c < 127)) {
                printable++;
            }
        }
        return sample > 0 && printable > sample * 0.85;
    }

    private static boolean looksLikeMedicationLine(String line) {
        String lower = line.toLowerCase(Locale.ROOT);
        return lower.contains("tablet") || lower.contains("capsule") || TIMING.matcher(line).find();
    }

    private static boolean isHeader(String line) {
        String lower = line.toLowerCase(Locale.ROOT);
        return lower.startsWith("medication") && (lower.contains("dose") || lower.contains("dosage"))
                || lower.equals("name,dosage,timing,prescriber")
                || lower.startsWith("discharge")
                || lower.startsWith("pharmacy list");
    }

    private static String[] splitCsv(String line) {
        if (!line.contains(",")) {
            return new String[] {line};
        }
        return line.split(",", -1);
    }

    private static String firstMatch(Pattern pattern, String line) {
        Matcher matcher = pattern.matcher(line);
        return matcher.find() ? matcher.group().trim() : null;
    }

    private static String blankToNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
