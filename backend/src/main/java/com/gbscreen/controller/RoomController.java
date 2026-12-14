package com.gbscreen.controller;

import com.gbscreen.dto.request.RoomCreateRequest;
import com.gbscreen.dto.response.TokenResponse;
import com.gbscreen.service.LiveKitTokenService;
import io.livekit.server.RoomServiceClient;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.Deque;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedDeque;

@RestController
@RequestMapping("/api/rooms")
@CrossOrigin(
        origins = {
                "https://gb-screen-seven.vercel.app",
                "http://localhost:5173"
        },
        allowedHeaders = "*",
        methods = {RequestMethod.GET, RequestMethod.POST, RequestMethod.OPTIONS}
)
public class RoomController {

    private static final int MAX_NAME_LENGTH = 30;
    private static final int MAX_ROOMS_PER_MINUTE = 6;
    private static final long ROOM_TTL_MS = 6 * 60 * 60 * 1000L; // 6 horas

    private final LiveKitTokenService tokenService;
    private final RoomServiceClient roomServiceClient;

    private final ConcurrentHashMap<String, String> roomSecrets = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Long> roomCreatedAt = new ConcurrentHashMap<>();
    private final Set<String> endedRooms = ConcurrentHashMap.newKeySet();
    private final Set<String> lockedRooms = ConcurrentHashMap.newKeySet();
    private final ConcurrentHashMap<String, Deque<Long>> createRateLimit = new ConcurrentHashMap<>();

    public RoomController(
            LiveKitTokenService tokenService,
            @Value("${livekit.url:wss://gb-screen-2ey4imqq.livekit.cloud}") String livekitUrl,
            @Value("${livekit.api-key}") String apiKey,
            @Value("${livekit.api-secret}") String apiSecret
    ) {
        this.tokenService = tokenService;
        String httpUrl = livekitUrl.replace("wss://", "https://").replace("ws://", "http://");
        this.roomServiceClient = RoomServiceClient.createClient(httpUrl, apiKey, apiSecret);
    }

    private String sanitizeName(String rawName) {
        String trimmed = rawName.trim();
        return trimmed.length() > MAX_NAME_LENGTH ? trimmed.substring(0, MAX_NAME_LENGTH) : trimmed;
    }

    private boolean isValidHost(String roomId, String secret) {
        if (roomId == null || secret == null || secret.isBlank()) {
            return false;
        }
        String expected = roomSecrets.get(roomId);
        return expected != null && expected.equals(secret);
    }

    private String extractClientIp(HttpServletRequest request) {
        String forwarded = request.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            return forwarded.split(",")[0].trim();
        }
        return request.getRemoteAddr();
    }

    private boolean isRateLimited(String ip) {
        long now = Instant.now().toEpochMilli();
        Deque<Long> timestamps = createRateLimit.computeIfAbsent(ip, k -> new ConcurrentLinkedDeque<>());
        while (!timestamps.isEmpty() && now - timestamps.peekFirst() > 60_000) {
            timestamps.pollFirst();
        }
        if (timestamps.size() >= MAX_ROOMS_PER_MINUTE) {
            return true;
        }
        timestamps.addLast(now);
        return false;
    }

    @PostMapping
    public ResponseEntity<TokenResponse> createRoom(
            @RequestBody RoomCreateRequest request,
            HttpServletRequest httpRequest
    ) {
        if (request == null || request.hostName() == null || request.hostName().isBlank()) {
            return ResponseEntity.badRequest().build();
        }

        if (isRateLimited(extractClientIp(httpRequest))) {
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS).build();
        }

        String safeHostName = sanitizeName(request.hostName());
        String mode = request.resolvedMode();
        String prefix = "SUPER".equals(mode) ? "s-" : "p-";
        String roomId = prefix + UUID.randomUUID().toString().substring(0, 8);
        String hostSecret = UUID.randomUUID().toString();

        roomSecrets.put(roomId, hostSecret);
        roomCreatedAt.put(roomId, Instant.now().toEpochMilli());

        String token = tokenService.createToken(roomId, safeHostName, true);
        return ResponseEntity.ok(new TokenResponse(roomId, token, hostSecret, mode));
    }

    @GetMapping("/{id}/join")
    public ResponseEntity<TokenResponse> joinRoom(@PathVariable String id, @RequestParam String guestName) {
        if (guestName == null || guestName.isBlank()) {
            return ResponseEntity.badRequest().build();
        }

        if (endedRooms.contains(id) || (!id.startsWith("s-") && !id.startsWith("p-"))) {
            return ResponseEntity.notFound().build();
        }

        if (lockedRooms.contains(id)) {
            return ResponseEntity.status(HttpStatus.LOCKED).build();
        }

        String safeGuestName = sanitizeName(guestName);
        boolean isSuper = id.startsWith("s-");
        String mode = isSuper ? "SUPER" : "PRIVATE";
        String token = tokenService.createToken(id, safeGuestName, isSuper);

        return ResponseEntity.ok(new TokenResponse(id, token, null, mode));
    }


    @PostMapping("/{id}/lock")
    public ResponseEntity<Object> toggleLock(
            @PathVariable String id,
            @RequestParam boolean locked,
            @RequestHeader(value = "X-Host-Secret", required = false) String secret
    ) {
        if (!isValidHost(id, secret)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }

        if (locked) {
            lockedRooms.add(id);
        } else {
            lockedRooms.remove(id);
        }

        return ResponseEntity.ok(Map.of("locked", locked));
    }

    @PostMapping("/{id}/kick/{identity}")
    public ResponseEntity<Void> kickParticipant(
            @PathVariable String id,
            @PathVariable String identity,
            @RequestHeader(value = "X-Host-Secret", required = false) String secret
    ) {
        if (!isValidHost(id, secret)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }

        try {
            roomServiceClient.removeParticipant(id, identity).execute();
            return ResponseEntity.noContent().build();
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).build();
        }
    }

    @PostMapping("/{id}/end")
    public ResponseEntity<Void> endRoom(
            @PathVariable String id,
            @RequestHeader(value = "X-Host-Secret", required = false) String secret
    ) {
        if (!isValidHost(id, secret)) {
            return ResponseEntity.status(HttpStatus.FORBIDDEN).build();
        }

        endedRooms.add(id);
        lockedRooms.remove(id);
        roomSecrets.remove(id);
        roomCreatedAt.remove(id);

        try {
            roomServiceClient.deleteRoom(id).execute();
        } catch (Exception ignored) {
            // Caso a sala já tenha sido encerrada no LiveKit, apenas finaliza localmente
        }

        return ResponseEntity.noContent().build();
    }

    @GetMapping("/ping")
    public ResponseEntity<Void> ping() {
        return ResponseEntity.ok().build();
    }

    @Scheduled(fixedRate = 1_800_000)
    public void cleanupExpiredRooms() {
        long cutoff = Instant.now().toEpochMilli() - ROOM_TTL_MS;
        roomCreatedAt.forEach((id, createdAt) -> {
            if (createdAt < cutoff) {
                roomCreatedAt.remove(id);
                roomSecrets.remove(id);
                lockedRooms.remove(id);
                endedRooms.remove(id);
            }
        });
    }
}