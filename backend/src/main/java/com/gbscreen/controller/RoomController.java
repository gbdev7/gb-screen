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

    private record RoomSession(String hostSecret, String mode) {}

    private final LiveKitTokenService tokenService;
    private final ConcurrentHashMap<String, RoomSession> activeRooms = new ConcurrentHashMap<>();

    public RoomController(LiveKitTokenService tokenService) {
        this.tokenService = tokenService;
    }

    @PostMapping
    public ResponseEntity<TokenResponse> createRoom(@RequestBody RoomCreateRequest request) {
        String roomId = UUID.randomUUID().toString().substring(0, 8);
        String hostSecret = UUID.randomUUID().toString();
        String mode = request.resolvedMode();

        activeRooms.put(roomId, new RoomSession(hostSecret, mode));

        String token = tokenService.createToken(roomId, request.hostName(), true);
        return ResponseEntity.ok(new TokenResponse(roomId, token, hostSecret, mode));
    }

    @GetMapping("/{id}/join")
    public ResponseEntity<TokenResponse> joinRoom(@PathVariable String id, @RequestParam String guestName) {
        RoomSession session = activeRooms.get(id);
        if (session == null) {
            return ResponseEntity.notFound().build();
        }

        // Na Super Sala, convidados também ganham permissão de publicar tela (canPublish = true)
        boolean canPublish = "SUPER".equals(session.mode());
        String token = tokenService.createToken(id, guestName, canPublish);

        return ResponseEntity.ok(new TokenResponse(id, token, null, session.mode()));
    }

    @PostMapping("/{id}/end")
    public ResponseEntity<Void> endRoom(@PathVariable String id, @RequestHeader("X-Host-Secret") String secret) {
        RoomSession session = activeRooms.get(id);
        if (session == null || !session.hostSecret().equals(secret)) {
            return ResponseEntity.status(403).build();
        }
        activeRooms.remove(id);
        return ResponseEntity.noContent().build();
    }
}