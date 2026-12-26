package de.baier.familyadmin.auth;

import jakarta.validation.constraints.NotBlank;

/** The ID token ("credential") Google Identity Services returns to the page. */
public record GoogleCredentialRequest(@NotBlank String credential) {}
