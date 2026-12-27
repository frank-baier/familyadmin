package de.baier.familyadmin.auth;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;

public record LoginRequest(
        @NotBlank @Email String email,
        @NotBlank String password,
        /** Second factor of the admin emergency access: TOTP code or backup code; null on the first try. */
        String code
) {}
