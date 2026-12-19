package com.aitelemedicine.telemedicine.caregiver;

import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class DocumentMedicationParserTest {

    @Test
    void parsesCsvAndFreeTextLines() {
        String text = """
                name,dosage,timing,prescriber
                Lisinopril,10 mg,morning,Dr. Chen
                Metformin 500 mg twice daily Dr. Patel
                """;

        List<DocumentMedicationParser.ParsedMedication> parsed = DocumentMedicationParser.parse(text);

        assertEquals(2, parsed.size());
        assertEquals("Lisinopril", parsed.get(0).name());
        assertEquals("10 mg", parsed.get(0).dosage());
        assertEquals("Metformin", parsed.get(1).name());
        assertEquals("500 mg", parsed.get(1).dosage());
        assertTrue(parsed.get(1).timing().toLowerCase().contains("twice daily"));
    }

    @Test
    void extractsTextFromSimplePdfStrings() {
        String pdf = "%PDF-1.4\nBT (Lisinopril 10 mg morning) Tj ET\n";
        String extracted = DocumentMedicationParser.extractText(
                pdf.getBytes(StandardCharsets.ISO_8859_1), "application/pdf", "discharge.pdf");
        assertTrue(extracted.contains("Lisinopril 10 mg morning"));
    }

    @Test
    void keepsSeparatePdfLinesSoLaterMedicationsAreParsed() {
        String pdf = "%PDF-1.4\nBT (Lisinopril 10 mg morning) Tj (Metformin 500 mg twice daily) Tj ET\n";
        String extracted = DocumentMedicationParser.extractText(
                pdf.getBytes(StandardCharsets.ISO_8859_1), "application/pdf", "discharge.pdf");
        List<DocumentMedicationParser.ParsedMedication> parsed = DocumentMedicationParser.parse(extracted);
        assertEquals(2, parsed.size());
        assertEquals("Lisinopril", parsed.get(0).name());
        assertEquals("Metformin", parsed.get(1).name());
    }

    @Test
    void doesNotInventTextFromBinaryPhotos() {
        byte[] photo = new byte[] {(byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x01};
        String extracted = DocumentMedicationParser.extractText(photo, "image/png", "pharmacy.png");
        assertEquals("", extracted);
    }
}
