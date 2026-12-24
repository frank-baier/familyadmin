package de.baier.familyadmin.config;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.util.StringUtils;

/**
 * The client's address as seen through our proxies. Behind the Cloudflare Tunnel every request
 * reaches Caddy from cloudflared, so only Cloudflare's {@code CF-Connecting-IP} names the client;
 * trust it only then, since without the tunnel anyone could send it. Otherwise Caddy's
 * {@code X-Forwarded-For} (Caddy drops a client-sent one from untrusted peers), then the socket.
 */
public final class ClientIp {

    private ClientIp() {}

    public static String of(HttpServletRequest request, boolean behindCloudflare) {
        if (behindCloudflare) {
            String cf = request.getHeader("CF-Connecting-IP");
            if (StringUtils.hasText(cf)) return cf.trim();
        }
        String xff = request.getHeader("X-Forwarded-For");
        if (StringUtils.hasText(xff)) return xff.split(",")[0].trim();
        return request.getRemoteAddr();
    }
}
