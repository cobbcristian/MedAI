package com.aitelemedicine.telemedicine.caregiver;

import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ShareLinkLifecycleTest {

    @Test
    void revokedOrExpiredLinksAreInactive() {
        FamilyUpdateShareLink link = new FamilyUpdateShareLink();
        link.setExpiresAt(LocalDateTime.now().plusDays(2));
        assertTrue(link.isActive(LocalDateTime.now()));

        link.setRevokedAt(LocalDateTime.now());
        assertFalse(link.isActive(LocalDateTime.now()));

        FamilyUpdateShareLink expired = new FamilyUpdateShareLink();
        expired.setExpiresAt(LocalDateTime.now().minusMinutes(1));
        assertFalse(expired.isActive(LocalDateTime.now()));
    }
}
