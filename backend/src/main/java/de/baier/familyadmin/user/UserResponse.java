package de.baier.familyadmin.user;

  
import java.util.UUID;

public record UserResponse(
        UUID id,
        String name,
        String email,
        Role role,
        java.util.List<String> modules,
        boolean googleLinked
) {
    public static UserResponse from(User user) {
        return new UserResponse(user.getId(), user.getName(), user.getEmail(), user.getRole(), user.effectiveModules(),
                user.getGoogleSub() != null);
    }
}
