package com.gbscreen.controller;

import com.gbscreen.dto.request.RoomCreateRequest;
import com.gbscreen.dto.response.TokenResponse;
import com.gbscreen.service.LiveKitTokenService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

@RestController
@RequestMapping("/api/rooms")
@CrossOrigin(
        origins = "*",
        allowedHeaders = "*",
        methods = {RequestMethod.GET, RequestMethod.POST, RequestMethod.OPTIONS, RequestMethod.PUT, RequestMethod.DELETE}
)
public class RoomController {

    private final LiveKitTokenService tokenService;
    private final ConcurrentHashMap<String, String> endedRooms = new ConcurrentHashMap<>();

    public RoomController(LiveKitTokenService tokenService) {
        this.tokenService = tokenService;
    }

    @PostMapping
    public ResponseEntity<TokenResponse> createRoom(@RequestBody RoomCreateRequest request) {
        if (request.hostName() == null || request.hostName().isBlank()) {
            return ResponseEntity.badRequest().build();
        }

        String mode = request.resolvedMode();
        String prefix = "SUPER".equals(mode) ? "s-" : "p-";
        String roomId = prefix + UUID.randomUUID().toString().substring(0, 8);
        String hostSecret = UUID.randomUUID().toString();

        String token = tokenService.createToken(roomId, request.hostName().trim(), true);
        return ResponseEntity.ok(new TokenResponse(roomId, token, hostSecret, mode));
    }

    @GetMapping("/{id}/join")
    public ResponseEntity<TokenResponse> joinRoom(@PathVariable String id, @RequestParam String guestName) {
        if (guestName == null || guestName.isBlank()) {
            return ResponseEntity.badRequest().build();
        }

        // Bloqueia se a sala foi encerrada pelo anfitrião ou se o prefixo não for válido
        if (endedRooms.containsKey(id) || (!id.startsWith("s-") && !id.startsWith("p-"))) {
            return ResponseEntity.notFound().build();
        }

        boolean isSuper = id.startsWith("s-");
        String mode = isSuper ? "SUPER" : "PRIVATE";
        String token = tokenService.createToken(id, guestName.trim(), isSuper);

        return ResponseEntity.ok(new TokenResponse(id, token, null, mode));
    }

    @PostMapping("/{id}/end")
    public ResponseEntity<Void> endRoom(@PathVariable String id, @RequestHeader("X-Host-Secret") String secret) {
        if (secret == null || secret.isBlank()) {
            return ResponseEntity.status(403).build();
        }
        endedRooms.put(id, "ENDED");
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/ping")
    public ResponseEntity<Void> ping() {
        return ResponseEntity.ok().build();
    }
}