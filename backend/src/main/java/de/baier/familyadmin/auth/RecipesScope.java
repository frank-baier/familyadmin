package de.baier.familyadmin.auth;

/**
 * What an access token from a recipe session may do: everything in the recipes and the meal
 * plan. JwtAuthFilter ignores the token for every other request, so all other apps answer 401
 * and ask for the normal sign-in.
 */
public final class RecipesScope {

    public static final String MODULE = "recipes";
    /** Value of the "scope" claim. */
    public static final String CLAIM = "recipes";
    /** Marks the request as signed in through a recipe session only. */
    public static final String AUTHORITY = "SCOPE_recipes";

    public static boolean allows(String method, String path) {
        // Not a clean path: could mean another one once it is resolved
        if (path.contains("..") || path.contains("%") || path.contains(";") || path.contains("//")) return false;
        return isUnder(path, "/api/recipes") || isUnder(path, "/api/meal-plan")
                || (method.equals("GET") && path.equals("/api/auth/me"));
    }

    private static boolean isUnder(String path, String root) {
        return path.equals(root) || path.startsWith(root + "/");
    }

    private RecipesScope() {}
}
