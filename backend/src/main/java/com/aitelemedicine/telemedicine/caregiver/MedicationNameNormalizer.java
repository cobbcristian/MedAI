package com.aitelemedicine.telemedicine.caregiver;

import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Normalizes medication names for organizational list comparison.
 * This is string matching only and is not a clinical identity check.
 */
public final class MedicationNameNormalizer {

    private static final Pattern NON_ALNUM = Pattern.compile("[^a-z0-9]+");
    private static final Pattern DOSE_TOKEN = Pattern.compile("\\b\\d+(\\.\\d+)?\\s*(mg|mcg|g|ml|units?)\\b");
    private static final Pattern FORM_WORDS = Pattern.compile(
            "\\b(tablet|tablets|capsule|capsules|oral|tab|tabs|cap|caps|solution|suspension)\\b");

    private MedicationNameNormalizer() {
    }

    public static String normalize(String name) {
        if (name == null) {
            return "";
        }
        String value = name.toLowerCase(Locale.ROOT).trim();
        value = DOSE_TOKEN.matcher(value).replaceAll(" ");
        value = FORM_WORDS.matcher(value).replaceAll(" ");
        value = NON_ALNUM.matcher(value).replaceAll(" ").trim().replaceAll("\\s+", " ");
        return value;
    }

    public static String normalizeDosage(String dosage) {
        if (dosage == null) {
            return "";
        }
        return dosage.toLowerCase(Locale.ROOT).replaceAll("\\s+", "").trim();
    }

    public static double similarity(String left, String right) {
        String a = normalize(left);
        String b = normalize(right);
        if (a.isEmpty() || b.isEmpty()) {
            return 0;
        }
        if (a.equals(b)) {
            return 1;
        }
        int distance = levenshtein(a, b);
        int max = Math.max(a.length(), b.length());
        return 1.0 - ((double) distance / max);
    }

    static int levenshtein(String a, String b) {
        int[] prev = new int[b.length() + 1];
        int[] curr = new int[b.length() + 1];
        for (int j = 0; j <= b.length(); j++) {
            prev[j] = j;
        }
        for (int i = 1; i <= a.length(); i++) {
            curr[0] = i;
            for (int j = 1; j <= b.length(); j++) {
                int cost = a.charAt(i - 1) == b.charAt(j - 1) ? 0 : 1;
                curr[j] = Math.min(Math.min(curr[j - 1] + 1, prev[j] + 1), prev[j - 1] + cost);
            }
            int[] swap = prev;
            prev = curr;
            curr = swap;
        }
        return prev[b.length()];
    }
}
