package de.baier.familyadmin.config;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.util.StringUtils;

/**
 * The client's address as seen through Caddy: its {@code X-Forwarded-For} (Caddy replaces a
 * client-sent one from untrusted peers, so the first entry is the real client), else the socket.
 */
public final class ClientIp {

    private ClientIp() {}

    public static String of(HttpServletRequest request) {
        String xff = request.getHeader("X-Forwarded-For");
        if (StringUtils.hasText(xff)) return xff.split(",")[0].trim();
        return request.getRemoteAddr();
    }
}
