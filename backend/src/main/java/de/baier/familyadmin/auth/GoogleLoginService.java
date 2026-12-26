package de.baier.familyadmin.auth;

import de.baier.familyadmin.auth.GoogleIdTokenVerifier.GoogleIdentity;
import de.baier.familyadmin.user.User;
import de.baier.familyadmin.user.UserRepository;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Optional;

/**
 * Google sign-in for existing users only: it never creates an account. A user is found by the
 * linked Google account ID, or else by an e-mail Google has verified that equals the app e-mail
 * (then the account is linked on the spot). A Google account with another address is linked once
 * from the profile, while signed in.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class GoogleLoginService {

    public enum LinkResult { LINKED, INVALID_TOKEN, TAKEN }

    private final GoogleIdTokenVerifier verifier;
    private final UserRepository userRepository;

    public boolean isEnabled() {
        return verifier.isEnabled();
    }

    public String clientId() {
        return verifier.clientId();
    }

    @Transactional
    public Optional<User> login(String idToken) {
        Optional<GoogleIdentity> identity = verifier.verify(idToken);
        if (identity.isEmpty()) return Optional.empty();
        GoogleIdentity g = identity.get();

        Optional<User> linked = userRepository.findByGoogleSub(g.subject());
        if (linked.isPresent()) return linked;

        Optional<User> byEmail = userRepository.findByEmailIgnoreCase(g.email())
                .filter(u -> u.getGoogleSub() == null);
        byEmail.ifPresent(u -> {
            u.setGoogleSub(g.subject());
            userRepository.save(u);
            log.info("Google account linked by verified e-mail for user {}", u.getId());
        });
        return byEmail;
    }

    @Transactional
    public LinkResult link(User user, String idToken) {
        Optional<GoogleIdentity> identity = verifier.verify(idToken);
        if (identity.isEmpty()) return LinkResult.INVALID_TOKEN;
        String sub = identity.get().subject();
        Optional<User> owner = userRepository.findByGoogleSub(sub);
        if (owner.isPresent() && !owner.get().getId().equals(user.getId())) return LinkResult.TAKEN;
        User fresh = userRepository.findById(user.getId()).orElseThrow();
        fresh.setGoogleSub(sub);
        userRepository.save(fresh);
        log.info("Google account linked from profile for user {}", user.getId());
        return LinkResult.LINKED;
    }

    @Transactional
    public User unlink(User user) {
        User fresh = userRepository.findById(user.getId()).orElseThrow();
        fresh.setGoogleSub(null);
        return userRepository.save(fresh);
    }
}
