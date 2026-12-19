package com.aitelemedicine.telemedicine.caregiver;

import com.aitelemedicine.telemedicine.model.User;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/caregiver")
public class CaregiverController {

    private final CaregiverCoordinationService service;

    public CaregiverController(CaregiverCoordinationService service) {
        this.service = service;
    }

    @GetMapping("/profiles")
    public List<Map<String, Object>> profiles() {
        return service.listProfiles(currentUser());
    }

    @PostMapping("/profiles")
    public Map<String, Object> createProfile(@RequestBody Map<String, String> request) {
        return service.createCaredForProfile(currentUser(), request);
    }

    @GetMapping("/profiles/{profileId}/members")
    public List<Map<String, Object>> members(@PathVariable Long profileId) {
        return service.listMembers(currentUser(), profileId);
    }

    @PostMapping("/profiles/{profileId}/invites")
    public Map<String, Object> invite(@PathVariable Long profileId, @RequestBody Map<String, String> request) {
        return service.inviteHelper(currentUser(), profileId, request);
    }

    @GetMapping("/invites")
    public List<Map<String, Object>> invites() {
        return service.pendingInvites(currentUser());
    }

    @PostMapping("/invites/accept")
    public Map<String, Object> accept(@RequestBody Map<String, String> request) {
        return service.acceptInvite(currentUser(), request.get("token"));
    }

    @DeleteMapping("/profiles/{profileId}/members/{membershipId}")
    public ResponseEntity<Void> revoke(@PathVariable Long profileId, @PathVariable Long membershipId) {
        service.revokeMember(currentUser(), profileId, membershipId);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/profiles/{profileId}/medications")
    public Map<String, Object> medications(@PathVariable Long profileId) {
        return service.medicationBoard(currentUser(), profileId);
    }

    @PostMapping("/profiles/{profileId}/medications")
    public Map<String, Object> addMedication(@PathVariable Long profileId, @RequestBody Map<String, String> request) {
        return service.addMedication(currentUser(), profileId, request);
    }

    @PutMapping("/profiles/{profileId}/medications/{medicationId}")
    public Map<String, Object> updateMedication(
            @PathVariable Long profileId,
            @PathVariable Long medicationId,
            @RequestBody Map<String, String> request
    ) {
        return service.updateMedication(currentUser(), profileId, medicationId, request);
    }

    @PostMapping("/profiles/{profileId}/medications/{medicationId}/confirm")
    public Map<String, Object> confirmMedication(@PathVariable Long profileId, @PathVariable Long medicationId) {
        return service.confirmMedication(currentUser(), profileId, medicationId);
    }

    @PostMapping(value = "/profiles/{profileId}/medications/documents", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String, Object> uploadDocument(
            @PathVariable Long profileId,
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "extractedText", required = false) String extractedText
    ) {
        return service.uploadDocument(currentUser(), profileId, file, extractedText);
    }

    @PostMapping("/profiles/{profileId}/flags/{flagId}/resolve")
    public Map<String, Object> resolveFlag(
            @PathVariable Long profileId,
            @PathVariable Long flagId,
            @RequestBody Map<String, String> request
    ) {
        return service.resolveFlag(currentUser(), profileId, flagId, request);
    }

    @GetMapping("/profiles/{profileId}/visits")
    public List<Map<String, Object>> visits(@PathVariable Long profileId) {
        return service.listVisits(currentUser(), profileId);
    }

    @PostMapping("/profiles/{profileId}/visits")
    public Map<String, Object> createVisit(@PathVariable Long profileId, @RequestBody Map<String, String> request) {
        return service.saveVisit(currentUser(), profileId, null, request);
    }

    @PutMapping("/profiles/{profileId}/visits/{visitId}")
    public Map<String, Object> updateVisit(
            @PathVariable Long profileId,
            @PathVariable Long visitId,
            @RequestBody Map<String, String> request
    ) {
        return service.saveVisit(currentUser(), profileId, visitId, request);
    }

    @PostMapping("/profiles/{profileId}/visit-prep")
    public Map<String, Object> visitPrep(
            @PathVariable Long profileId,
            @RequestParam(value = "visitId", required = false) Long visitId
    ) {
        return service.generateVisitPrep(currentUser(), profileId, visitId);
    }

    @GetMapping("/profiles/{profileId}/updates")
    public List<Map<String, Object>> updates(@PathVariable Long profileId) {
        return service.listUpdates(currentUser(), profileId);
    }

    @PostMapping("/profiles/{profileId}/updates/{updateId}/share")
    public Map<String, Object> share(@PathVariable Long profileId, @PathVariable Long updateId) {
        return service.createShareLink(currentUser(), profileId, updateId);
    }

    @GetMapping("/profiles/{profileId}/updates/{updateId}/share")
    public List<Map<String, Object>> shares(@PathVariable Long profileId, @PathVariable Long updateId) {
        return service.listShareLinks(currentUser(), profileId, updateId);
    }

    @PostMapping("/profiles/{profileId}/share-links/{linkId}/revoke")
    public Map<String, Object> revokeShare(@PathVariable Long profileId, @PathVariable Long linkId) {
        return service.revokeShareLink(currentUser(), profileId, linkId);
    }

    private User currentUser() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication == null || !(authentication.getPrincipal() instanceof User user)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Sign in to manage caregiver profiles");
        }
        return user;
    }
}
