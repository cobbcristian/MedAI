package com.aitelemedicine.telemedicine.caregiver;

import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;

import static org.junit.jupiter.api.Assertions.assertTrue;

class PlainTextPdfTest {

    @Test
    void rendersPdfWithoutAdvertising() {
        byte[] pdf = PlainTextPdf.render("Family update for Margaret Chen", "Confirmed list only.");
        String text = new String(pdf, StandardCharsets.ISO_8859_1);
        assertTrue(text.startsWith("%PDF-1.4"));
        assertTrue(text.contains("Family update for Margaret Chen"));
        assertTrue(text.contains("No advertising"));
        assertTrue(text.contains("%%EOF"));
    }
}
