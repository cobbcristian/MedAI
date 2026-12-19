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

    @Test
    void keepsLongNotesOnLaterPages() {
        StringBuilder body = new StringBuilder();
        for (int i = 1; i <= 60; i++) {
            body.append("Question ").append(i).append(": keep this line on the printed update.\n");
        }
        String text = new String(PlainTextPdf.render("Family update for Margaret Chen", body.toString()), StandardCharsets.ISO_8859_1);
        assertTrue(text.contains("/Count 2"));
        assertTrue(text.contains("Question 60"));
        assertTrue(text.contains("No advertising"));
    }
}
