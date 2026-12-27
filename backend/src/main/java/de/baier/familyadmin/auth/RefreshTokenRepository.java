package de.baier.familyadmin.auth;

import de.baier.familyadmin.user.User;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

public interface RefreshTokenRepository extends JpaRepository<RefreshToken, UUID> {

    Optional<RefreshToken> findByJti(String jti);

    void deleteByJti(String jti);

    void deleteByUser(User user);

    /** A plain UPDATE: if the device is signed out at the same moment, that wins without an error. */
    @Modifying
    @Query("UPDATE RefreshToken rt SET rt.expiresAt = :until WHERE rt.jti = :jti")
    void extend(String jti, Instant until);

    @Modifying
    @Query("DELETE FROM RefreshToken rt WHERE rt.expiresAt < :now")
    int deleteExpired(Instant now);
}
