package de.baier.familyadmin.auth;

import org.junit.jupiter.api.Test;

import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class TotpCodesTest {

    /** The SHA-1 secret of RFC 6238, appendix B ("12345678901234567890"). */
    private static final String RFC_SECRET = TotpCodes.base32Encode("12345678901234567890".getBytes(StandardCharsets.US_ASCII));

    @Test
    void base32MatchesTheRfcSecret() {
        assertThat(RFC_SECRET).isEqualTo("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
        assertThat(new String(TotpCodes.base32Decode("gezd gnbv-gy3tqojqgezdgnbvgy3tqojq"), StandardCharsets.US_ASCII))
                .isEqualTo("12345678901234567890");
    }

    @Test
    void codesMatchTheRfcTestVectors() {
        // RFC 6238 gives 8 digits; authenticator apps use the last 6.
        assertThat(TotpCodes.code(RFC_SECRET, TotpCodes.stepAt(59))).isEqualTo("287082");
        assertThat(TotpCodes.code(RFC_SECRET, TotpCodes.stepAt(1111111109))).isEqualTo("081804");
        assertThat(TotpCodes.code(RFC_SECRET, TotpCodes.stepAt(1234567890))).isEqualTo("005924");
        assertThat(TotpCodes.code(RFC_SECRET, TotpCodes.stepAt(2000000000))).isEqualTo("279037");
    }

    @Test
    void acceptsTheNeighbouringStepsOnly() {
        long now = 1_000_000;
        assertThat(TotpCodes.matchingStep(RFC_SECRET, TotpCodes.code(RFC_SECRET, now - 1), now, 0)).hasValue(now - 1);
        assertThat(TotpCodes.matchingStep(RFC_SECRET, TotpCodes.code(RFC_SECRET, now + 1), now, 0)).hasValue(now + 1);
        assertThat(TotpCodes.matchingStep(RFC_SECRET, TotpCodes.code(RFC_SECRET, now - 2), now, 0)).isEmpty();
        assertThat(TotpCodes.matchingStep(RFC_SECRET, TotpCodes.code(RFC_SECRET, now + 2), now, 0)).isEmpty();
    }

    @Test
    void aCodeIsAcceptedOnlyOnce() {
        long now = 1_000_000;
        String code = TotpCodes.code(RFC_SECRET, now);
        assertThat(TotpCodes.matchingStep(RFC_SECRET, code, now, now - 1)).hasValue(now);
        assertThat(TotpCodes.matchingStep(RFC_SECRET, code, now, now)).isEmpty();
    }

    @Test
    void rejectsMalformedCodes() {
        long now = 1_000_000;
        assertThat(TotpCodes.matchingStep(RFC_SECRET, null, now, 0)).isEmpty();
        assertThat(TotpCodes.matchingStep(RFC_SECRET, "12345", now, 0)).isEmpty();
        assertThat(TotpCodes.matchingStep(RFC_SECRET, "abcdef", now, 0)).isEmpty();
        String code = TotpCodes.code(RFC_SECRET, now);
        assertThat(TotpCodes.matchingStep(RFC_SECRET, code.substring(0, 3) + " " + code.substring(3), now, 0)).hasValue(now);
        assertThatThrownBy(() -> TotpCodes.base32Decode("not base32!")).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void newSecretsAreRandomAndDecodeTo160Bits() {
        String a = TotpCodes.newSecret();
        assertThat(a).isNotEqualTo(TotpCodes.newSecret()).matches("[A-Z2-7]{32}");
        assertThat(TotpCodes.base32Decode(a)).hasSize(20);
    }

    @Test
    void otpauthUriCarriesIssuerAccountAndSecret() {
        assertThat(TotpCodes.otpauthUri("FamilyAdmin", "frank@example.de", "ABC234"))
                .isEqualTo("otpauth://totp/FamilyAdmin:frank%40example.de?secret=ABC234&issuer=FamilyAdmin"
                        + "&algorithm=SHA1&digits=6&period=30");
    }

    @Test
    void secretBoxRoundTripsAndNeedsTheSameKey() {
        TotpSecretBox box = new TotpSecretBox("a".repeat(64));
        String sealed = box.seal("GEZDGNBV");
        assertThat(sealed).doesNotContain("GEZDGNBV");
        assertThat(box.seal("GEZDGNBV")).isNotEqualTo(sealed); // random IV
        assertThat(box.open(sealed)).isEqualTo("GEZDGNBV");
        assertThatThrownBy(() -> new TotpSecretBox("b".repeat(64)).open(sealed)).isInstanceOf(IllegalStateException.class);
    }
}
