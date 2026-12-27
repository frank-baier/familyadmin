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

    /** What a recipe session gets to see: no role or contact data. The other apps are listed, but ask for a sign-in. */
    public static UserResponse recipesOnly(User user) {
        return new UserResponse(user.getId(), user.getName(), null, Role.MEMBER,
                user.effectiveModules(), false);
    }
}
