package com.aitelemedicine.telemedicine.caregiver;

import com.aitelemedicine.telemedicine.model.User;
import com.aitelemedicine.telemedicine.repository.UserRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.util.Map;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.greaterThanOrEqualTo;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class CaregiverCoordinationIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private ProfileMembershipRepository membershipRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @MockBean
    private JavaMailSender mailSender;

    private String ownerToken;
    private String helperToken;

    @BeforeEach
    void setUp() throws Exception {
        saveUser("careowner", "owner@care.test", "Owner", "Care");
        ownerToken = login("careowner");
        mockMvc.perform(post("/api/public/family-updates/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "username", "carehelper",
                                "email", "helper@care.test",
                                "password", "password123",
                                "firstName", "Helper",
                                "lastName", "Sibling"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.emailVerified").value(false));
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "username", "carehelper",
                                "password", "password123"
                        ))))
                .andExpect(status().isUnauthorized());
        User helper = userRepository.findByUsername("carehelper").orElseThrow();
        mockMvc.perform(post("/api/auth/verify-email").param("token", helper.getEmailVerificationToken()))
                .andExpect(status().isOk());
        helperToken = login("carehelper");
    }

    @Test
    void caregiverCanSwitchProfilesReconcileMedsAndShareARevocableUpdate() throws Exception {
        mockMvc.perform(get("/api/caregiver/profiles").header("Authorization", bearer(ownerToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(greaterThanOrEqualTo(1))))
                .andExpect(jsonPath("$[0].kind").value("SELF"));

        MvcResult created = mockMvc.perform(post("/api/caregiver/profiles")
                        .header("Authorization", bearer(ownerToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "displayName", "Margaret Chen",
                                "relationship", "Parent",
                                "dateOfBirth", "1942-03-12"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.displayName").value("Margaret Chen"))
                .andReturn();
        long profileId = objectMapper.readTree(created.getResponse().getContentAsString()).get("id").asLong();

        mockMvc.perform(post("/api/caregiver/profiles/" + profileId + "/medications")
                        .header("Authorization", bearer(ownerToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "name", "Lisinopril",
                                "dosage", "10 mg",
                                "timing", "morning",
                                "prescriber", "Dr. Patel"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.reviewStatus").value("CONFIRMED"));

        MockMultipartFile file = new MockMultipartFile(
                "file",
                "pharmacy-list.txt",
                "text/plain",
                "Lisinopril 10 mg morning Dr. Patel".getBytes(StandardCharsets.UTF_8)
        );
        mockMvc.perform(multipart("/api/caregiver/profiles/" + profileId + "/medications/documents")
                        .file(file)
                        .param("extractedText", "Lisinopril 10 mg morning Dr. Patel")
                        .header("Authorization", bearer(ownerToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.addedMedications", hasSize(1)));

        mockMvc.perform(get("/api/caregiver/profiles/" + profileId + "/medications")
                        .header("Authorization", bearer(ownerToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.flags", hasSize(greaterThanOrEqualTo(1))))
                .andExpect(jsonPath("$.disclaimer", containsString("not medical advice")));

        MvcResult board = mockMvc.perform(get("/api/caregiver/profiles/" + profileId + "/medications")
                        .header("Authorization", bearer(ownerToken)))
                .andExpect(status().isOk())
                .andReturn();
        long flagId = objectMapper.readTree(board.getResponse().getContentAsString()).get("flags").get(0).get("id").asLong();
        mockMvc.perform(post("/api/caregiver/profiles/" + profileId + "/flags/" + flagId + "/resolve")
                        .header("Authorization", bearer(ownerToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("action", "DISMISS"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("DISMISSED"));
        mockMvc.perform(get("/api/caregiver/profiles/" + profileId + "/medications")
                        .header("Authorization", bearer(ownerToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.flags", hasSize(0)));

        MvcResult invite = mockMvc.perform(post("/api/caregiver/profiles/" + profileId + "/invites")
                        .header("Authorization", bearer(ownerToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", "helper@care.test",
                                "role", "HELPER"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PENDING"))
                .andReturn();
        String inviteToken = objectMapper.readTree(invite.getResponse().getContentAsString()).get("inviteToken").asText();

        mockMvc.perform(get("/api/caregiver/invites").header("Authorization", bearer(helperToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].profileName").value("Margaret Chen"));

        mockMvc.perform(post("/api/caregiver/invites/accept")
                        .header("Authorization", bearer(helperToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("token", inviteToken))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.role").value("HELPER"));

        mockMvc.perform(get("/api/caregiver/profiles/" + profileId + "/medications")
                        .header("Authorization", bearer(helperToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.medications", hasSize(greaterThanOrEqualTo(2))));

        MvcResult visit = mockMvc.perform(post("/api/caregiver/profiles/" + profileId + "/visits")
                        .header("Authorization", bearer(ownerToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "title", "Cardiology follow-up",
                                "providerName", "Dr. Shah",
                                "location", "North clinic",
                                "scheduledAt", "2026-12-22T09:30:00",
                                "reason", "Blood pressure check",
                                "questionsToAsk", "Should the morning dose stay the same?"
                        ))))
                .andExpect(status().isOk())
                .andReturn();
        long visitId = objectMapper.readTree(visit.getResponse().getContentAsString()).get("id").asLong();

        MvcResult update = mockMvc.perform(post("/api/caregiver/profiles/" + profileId + "/visit-prep")
                        .header("Authorization", bearer(ownerToken))
                        .param("visitId", String.valueOf(visitId)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.body", containsString("Family update for Margaret Chen")))
                .andExpect(jsonPath("$.body", containsString("not medical advice")))
                .andReturn();
        long updateId = objectMapper.readTree(update.getResponse().getContentAsString()).get("id").asLong();

        MvcResult share = mockMvc.perform(post("/api/caregiver/profiles/" + profileId + "/updates/" + updateId + "/share")
                        .header("Authorization", bearer(ownerToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.active").value(true))
                .andReturn();
        JsonNode shareJson = objectMapper.readTree(share.getResponse().getContentAsString());
        String token = shareJson.get("token").asText();
        long linkId = shareJson.get("id").asLong();

        mockMvc.perform(get("/api/public/family-updates/" + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Family update for Margaret Chen"))
                .andExpect(jsonPath("$.disclaimer", containsString("not medical advice")));

        mockMvc.perform(get("/api/public/family-updates/" + token + "/pdf"))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.APPLICATION_PDF));

        mockMvc.perform(post("/api/caregiver/profiles/" + profileId + "/share-links/" + linkId + "/revoke")
                        .header("Authorization", bearer(ownerToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.active").value(false));

        mockMvc.perform(get("/api/public/family-updates/" + token))
                .andExpect(status().isNotFound());
    }

    @Test
    void unverifiedActiveAccountCanLoadProfilesWithoutSeeingInvites() throws Exception {
        saveUser("unverified", "unverified@care.test", "Una", "Verified");
        User unverified = userRepository.findByUsername("unverified").orElseThrow();
        unverified.setEmailVerified(false);
        userRepository.save(unverified);
        String token = login("unverified");

        mockMvc.perform(get("/api/caregiver/profiles").header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].kind").value("SELF"));
        mockMvc.perform(get("/api/caregiver/invites").header("Authorization", bearer(token)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(0)));
        mockMvc.perform(post("/api/caregiver/invites/accept")
                        .header("Authorization", bearer(token))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("token", "missing"))))
                .andExpect(status().isForbidden());
    }

    @Test
    void managerCheckUsesTheStrongestActiveMembership() throws Exception {
        MvcResult created = mockMvc.perform(post("/api/caregiver/profiles")
                        .header("Authorization", bearer(ownerToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "displayName", "Shared Parent",
                                "relationship", "Parent"
                        ))))
                .andExpect(status().isOk())
                .andReturn();
        long profileId = objectMapper.readTree(created.getResponse().getContentAsString()).get("id").asLong();
        User helper = userRepository.findByUsername("carehelper").orElseThrow();

        ProfileMembership helperRow = new ProfileMembership();
        helperRow.setProfileId(profileId);
        helperRow.setUserId(helper.getId());
        helperRow.setInviteEmail(helper.getEmail());
        helperRow.setRole("HELPER");
        helperRow.setStatus("ACTIVE");
        membershipRepository.save(helperRow);

        ProfileMembership caregiverRow = new ProfileMembership();
        caregiverRow.setProfileId(profileId);
        caregiverRow.setUserId(helper.getId());
        caregiverRow.setInviteEmail(helper.getEmail());
        caregiverRow.setRole("CAREGIVER");
        caregiverRow.setStatus("ACTIVE");
        membershipRepository.save(caregiverRow);

        mockMvc.perform(get("/api/caregiver/profiles").header("Authorization", bearer(helperToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.id == " + profileId + ")].role").value("CAREGIVER"));

        mockMvc.perform(post("/api/caregiver/profiles/" + profileId + "/invites")
                        .header("Authorization", bearer(helperToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", "sibling@care.test",
                                "role", "HELPER"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("PENDING"));
    }

    @Test
    void helperCannotPublishAShareLinkAndRevokingAMemberRevokesTheirLinks() throws Exception {
        MvcResult created = mockMvc.perform(post("/api/caregiver/profiles")
                        .header("Authorization", bearer(ownerToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "displayName", "Link Parent",
                                "relationship", "Parent"
                        ))))
                .andExpect(status().isOk())
                .andReturn();
        long profileId = objectMapper.readTree(created.getResponse().getContentAsString()).get("id").asLong();
        User helper = userRepository.findByUsername("carehelper").orElseThrow();

        ProfileMembership caregiverRow = new ProfileMembership();
        caregiverRow.setProfileId(profileId);
        caregiverRow.setUserId(helper.getId());
        caregiverRow.setInviteEmail(helper.getEmail());
        caregiverRow.setRole("CAREGIVER");
        caregiverRow.setStatus("ACTIVE");
        caregiverRow = membershipRepository.save(caregiverRow);

        MvcResult update = mockMvc.perform(post("/api/caregiver/profiles/" + profileId + "/visit-prep")
                        .header("Authorization", bearer(helperToken)))
                .andExpect(status().isOk())
                .andReturn();
        long updateId = objectMapper.readTree(update.getResponse().getContentAsString()).get("id").asLong();

        MvcResult link = mockMvc.perform(post("/api/caregiver/profiles/" + profileId + "/updates/" + updateId + "/share")
                        .header("Authorization", bearer(helperToken)))
                .andExpect(status().isOk())
                .andReturn();
        String token = objectMapper.readTree(link.getResponse().getContentAsString()).get("token").asText();

        mockMvc.perform(get("/api/public/family-updates/" + token))
                .andExpect(status().isOk());

        mockMvc.perform(delete("/api/caregiver/profiles/" + profileId + "/members/" + caregiverRow.getId())
                        .header("Authorization", bearer(ownerToken)))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/public/family-updates/" + token))
                .andExpect(status().isNotFound());

        ProfileMembership helperRow = new ProfileMembership();
        helperRow.setProfileId(profileId);
        helperRow.setUserId(helper.getId());
        helperRow.setInviteEmail(helper.getEmail());
        helperRow.setRole("HELPER");
        helperRow.setStatus("ACTIVE");
        membershipRepository.save(helperRow);

        mockMvc.perform(post("/api/caregiver/profiles/" + profileId + "/updates/" + updateId + "/share")
                        .header("Authorization", bearer(helperToken)))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/caregiver/profiles/" + profileId + "/updates/" + updateId + "/share")
                        .header("Authorization", bearer(helperToken)))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/caregiver/profiles/" + profileId + "/updates/" + updateId + "/share")
                        .header("Authorization", bearer(ownerToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].token").value(token));
    }

    @Test
    void revokingALeftoverMembershipKeepsLinksWhileAccessRemains() throws Exception {
        MvcResult created = mockMvc.perform(post("/api/caregiver/profiles")
                        .header("Authorization", bearer(ownerToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "displayName", "Remaining Parent",
                                "relationship", "Parent"
                        ))))
                .andExpect(status().isOk())
                .andReturn();
        long profileId = objectMapper.readTree(created.getResponse().getContentAsString()).get("id").asLong();
        User helper = userRepository.findByUsername("carehelper").orElseThrow();

        ProfileMembership leftover = new ProfileMembership();
        leftover.setProfileId(profileId);
        leftover.setUserId(helper.getId());
        leftover.setInviteEmail(helper.getEmail());
        leftover.setRole("HELPER");
        leftover.setStatus("ACTIVE");
        leftover = membershipRepository.save(leftover);

        ProfileMembership caregiverRow = new ProfileMembership();
        caregiverRow.setProfileId(profileId);
        caregiverRow.setUserId(helper.getId());
        caregiverRow.setInviteEmail(helper.getEmail());
        caregiverRow.setRole("CAREGIVER");
        caregiverRow.setStatus("ACTIVE");
        membershipRepository.save(caregiverRow);

        MvcResult update = mockMvc.perform(post("/api/caregiver/profiles/" + profileId + "/visit-prep")
                        .header("Authorization", bearer(helperToken)))
                .andExpect(status().isOk())
                .andReturn();
        long updateId = objectMapper.readTree(update.getResponse().getContentAsString()).get("id").asLong();
        MvcResult link = mockMvc.perform(post("/api/caregiver/profiles/" + profileId + "/updates/" + updateId + "/share")
                        .header("Authorization", bearer(helperToken)))
                .andExpect(status().isOk())
                .andReturn();
        String token = objectMapper.readTree(link.getResponse().getContentAsString()).get("token").asText();

        mockMvc.perform(delete("/api/caregiver/profiles/" + profileId + "/members/" + leftover.getId())
                        .header("Authorization", bearer(ownerToken)))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/public/family-updates/" + token))
                .andExpect(status().isOk());

        mockMvc.perform(delete("/api/caregiver/profiles/" + profileId + "/members/" + leftover.getId())
                        .header("Authorization", bearer(ownerToken)))
                .andExpect(status().isBadRequest());
        mockMvc.perform(get("/api/public/family-updates/" + token))
                .andExpect(status().isOk());
    }

    private void saveUser(String username, String email, String firstName, String lastName) {
        User user = new User();
        user.setUsername(username);
        user.setEmail(email);
        user.setPassword(passwordEncoder.encode("password123"));
        user.setFirstName(firstName);
        user.setLastName(lastName);
        user.setRole(User.UserRole.PATIENT);
        user.setStatus(User.UserStatus.ACTIVE);
        user.setEmailVerified(true);
        userRepository.save(user);
    }

    private String login(String username) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "username", username,
                                "password", "password123"
                        ))))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString()).get("accessToken").asText();
    }

    private static String bearer(String token) {
        return "Bearer " + token;
    }
}
