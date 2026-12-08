package com.gbscreen.dto.request;

public record RoomCreateRequest(String hostName, String mode) {
    public String resolvedMode() {
        return "SUPER".equalsIgnoreCase(mode) ? "SUPER" : "PRIVATE";
    }
}