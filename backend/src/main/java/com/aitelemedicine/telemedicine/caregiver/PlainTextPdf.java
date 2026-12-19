package com.aitelemedicine.telemedicine.caregiver;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/**
 * Minimal PDF writer for printable family updates. No ads, logos, or donation prompts.
 */
public final class PlainTextPdf {

    private PlainTextPdf() {
    }

    public static byte[] render(String title, String body) {
        List<String> lines = wrap(safe(title), 86);
        lines.add("");
        lines.addAll(wrap(safe(body), 86));
        lines.add("");
        lines.add("Private family update. Not medical advice. No advertising.");

        StringBuilder content = new StringBuilder();
        content.append("BT\n/F1 12 Tf\n50 740 Td\n14 TL\n");
        for (String line : lines) {
            content.append('(').append(escape(line)).append(") '\n");
        }
        content.append("ET\n");
        byte[] stream = content.toString().getBytes(StandardCharsets.ISO_8859_1);

        StringBuilder pdf = new StringBuilder();
        List<Integer> offsets = new ArrayList<>();
        pdf.append("%PDF-1.4\n");
        offsets.add(pdf.length());
        pdf.append("1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj\n");
        offsets.add(pdf.length());
        pdf.append("2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj\n");
        offsets.add(pdf.length());
        pdf.append("3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] ")
                .append("/Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>endobj\n");
        offsets.add(pdf.length());
        pdf.append("4 0 obj<< /Length ").append(stream.length).append(" >>stream\n");
        pdf.append(content);
        pdf.append("endstream\nendobj\n");
        offsets.add(pdf.length());
        pdf.append("5 0 obj<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>endobj\n");
        int xref = pdf.length();
        pdf.append("xref\n0 6\n");
        pdf.append("0000000000 65535 f \n");
        for (int offset : offsets) {
            pdf.append(String.format("%010d 00000 n \n", offset));
        }
        pdf.append("trailer<< /Size 6 /Root 1 0 R >>\nstartxref\n").append(xref).append("\n%%EOF\n");
        return pdf.toString().getBytes(StandardCharsets.ISO_8859_1);
    }

    static List<String> wrap(String text, int width) {
        List<String> lines = new ArrayList<>();
        for (String paragraph : text.replace("\r", "").split("\n", -1)) {
            if (paragraph.isEmpty()) {
                lines.add("");
                continue;
            }
            String remaining = paragraph;
            while (remaining.length() > width) {
                int breakAt = remaining.lastIndexOf(' ', width);
                if (breakAt <= 0) {
                    breakAt = width;
                }
                lines.add(remaining.substring(0, breakAt).trim());
                remaining = remaining.substring(breakAt).trim();
            }
            lines.add(remaining);
        }
        return lines;
    }

    private static String escape(String value) {
        StringBuilder escaped = new StringBuilder();
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            if (c == '(' || c == ')' || c == '\\') {
                escaped.append('\\');
            }
            if (c < 32 || c > 126) {
                escaped.append('?');
            } else {
                escaped.append(c);
            }
        }
        return escaped.toString();
    }

    private static String safe(String value) {
        return value == null ? "" : value;
    }
}
