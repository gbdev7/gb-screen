import { FormEvent, Fragment, ReactNode, useCallback, useEffect, useRef, useState } from "react";
import {
    LiveKitRoom,
    VideoTrack,
    AudioTrack,
    useTracks,
    useLocalParticipant,
    useParticipants,
    useRoomContext,
    TrackReference
} from "@livekit/components-react";
import { RemoteParticipant, RoomEvent, Track, VideoPreset, VideoPresets } from "livekit-client";

import { TextShimmer } from "./components/ui/be-ui-text-animation";
import { GlowBorderButton } from "./components/ui/glow-border-button";
import { ShaderAnimation } from "./components/ui/neno-shader";

const LIVEKIT_URL = import.meta.env.VITE_LIVEKIT_URL || "wss://gb-screen-2ey4imqq.livekit.cloud";

const RAW_API_URL = import.meta.env.VITE_API_URL || "https://gb-screen.onrender.com";
const API_BASE_URL = RAW_API_URL.endsWith("/api/rooms")
    ? RAW_API_URL
    : `${RAW_API_URL.replace(/\/$/, "")}/api/rooms`;

// Cole aqui o seu código PIX Copia e Cola (EMV) ou sua chave PIX oficial
const PIX_COPY_PASTE_CODE = "f54475eb-dcdc-48a2-a847-dd6088a4b662";

const MAX_NAME_LENGTH = 30;
const MAX_CHAT_LENGTH = 500;
const MAX_LASER_POINTS = 120;
const REACTION_EMOJIS = ["🔥", "👏", "😂", "👍", "🤯"] as const;

const FALLBACK_QR_ROWS = [
    "11111110110010100101101111111",
    "10000010001011010110001000001",
    "10111010110110101111101011101",
    "10111010011001001011001011101",
    "10111010101110110100101011101",
    "10000010010011010111001000001",
    "11111110101010101010101111111",
    "00000000110100110011000000000",
    "11101111011011001101111011011",
    "01011000100101110110010101100",
    "10110111011110010011101110011",
    "01101001101001101100110011101",
    "11011110010110110111001101010",
    "00100101101101001001110110111",
    "11110110110011110110101001100",
    "01001001001101001001011110011",
    "10111110111010110111100101101",
    "01100001010110011010011010010",
    "10110110101101100101101111101",
    "01001101010010011010010000110",
    "11101011101111010111111011101",
    "00000000110100101100001001011",
    "11111110101111010011111010100",
    "10000010010100110110000011111",
    "10111010111011001011111100101",
    "10111010010110110101001011010",
    "10111010101101001110110100111",
    "10000010010011110010011011001",
    "11111110111010011101101100110"
];

type RoomMode = "PRIVATE" | "SUPER";

interface ChatMessage {
    id: string;
    sender: string;
    text: string;
    timestamp: string;
    isLocal: boolean;
}

interface LaserStroke {
    id: string;
    trackSid: string;
    color: string;
    points: { x: number; y: number }[];
    createdAt: number;
}

interface FloatingReaction {
    id: string;
    emoji: string;
    sender: string;
    leftPercent: number;
}

type IconName =
    | "arrow"
    | "bell"
    | "bellOff"
    | "check"
    | "cinema"
    | "copy"
    | "expand"
    | "github"
    | "heart"
    | "link"
    | "lock"
    | "message"
    | "monitor"
    | "pen"
    | "pip"
    | "radio"
    | "record"
    | "refresh"
    | "send"
    | "settings"
    | "shield"
    | "spark"
    | "unlock"
    | "userX"
    | "users"
    | "volumeHigh"
    | "volumeMute"
    | "x"
    | "zoomIn"
    | "zoomOut";

function playUiTone(type: "join" | "leave" | "message") {
    try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.connect(gain);
        gain.connect(ctx.destination);

        const now = ctx.currentTime;
        gain.gain.setValueAtTime(0.001, now);

        if (type === "join") {
            osc.type = "sine";
            osc.frequency.setValueAtTime(523.25, now);
            osc.frequency.exponentialRampToValueAtTime(659.25, now + 0.12);
            gain.gain.exponentialRampToValueAtTime(0.06, now + 0.03);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
            osc.start(now);
            osc.stop(now + 0.25);
        } else if (type === "leave") {
            osc.type = "sine";
            osc.frequency.setValueAtTime(440, now);
            osc.frequency.exponentialRampToValueAtTime(329.63, now + 0.14);
            gain.gain.exponentialRampToValueAtTime(0.05, now + 0.03);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
            osc.start(now);
            osc.stop(now + 0.23);
        } else {
            osc.type = "triangle";
            osc.frequency.setValueAtTime(783.99, now);
            gain.gain.exponentialRampToValueAtTime(0.05, now + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
            osc.start(now);
            osc.stop(now + 0.16);
        }

        window.setTimeout(() => ctx.close().catch(() => {}), 400);
    } catch {
        // Ignora bloqueios de autoplay do navegador
    }
}

function sanitizeRoomSession(roomId: string) {
    sessionStorage.removeItem(`lk_token_${roomId}`);
    sessionStorage.removeItem(`lk_secret_${roomId}`);
    sessionStorage.removeItem(`lk_ishost_${roomId}`);
    sessionStorage.removeItem(`lk_mode_${roomId}`);
    sessionStorage.removeItem(`lk_autocopied_${roomId}`);
}

function renderMessageWithLinks(text: string) {
    const urlRegex = /(https?:\/\/[^\s]+)/g;
    const parts = text.split(urlRegex);
    return parts.map((part, idx) => {
        if (/^https?:\/\//.test(part)) {
            return (
                <a
                    key={idx}
                    href={part}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                        color: "#60a5fa",
                        textDecoration: "underline",
                        wordBreak: "break-all"
                    }}
                >
                    {part}
                </a>
            );
        }
        return <Fragment key={idx}>{part}</Fragment>;
    });
}

function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
    const paths: Record<IconName, ReactNode> = {
        arrow: <><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></>,
        bell: <><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></>,
        bellOff: <><path d="M8.7 3A6 6 0 0 1 18 8a21.3 21.3 0 0 0 .6 5" /><path d="M17 17H3s3-2 3-9a4.67 4.67 0 0 1 .3-1.7" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /><line x1="2" y1="2" x2="22" y2="22" /></>,
        check: <path d="m5 12 4 4L19 6" />,
        cinema: <><rect width="20" height="14" x="2" y="5" rx="2" /><path d="M7 5v14" /><path d="M17 5v14" /></>,
        copy: <><rect width="13" height="13" x="9" y="9" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></>,
        expand: <><path d="M8 3H5a2 2 0 0 0-2 2v3" /><path d="M16 3h3a2 2 0 0 1 2 2v3" /><path d="M8 21H5a2 2 0 0 1-2-2v-3" /><path d="M16 21h3a2 2 0 0 0 2-2v-3" /></>,
        github: <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3.3-.4 6.8-1.6 6.8-7A5.4 5.4 0 0 0 19.4 4 5 5 0 0 0 19.3.5S18.2.1 15 1.8a13.4 13.4 0 0 0-7 0C4.8.1 3.7.5 3.7.5A5 5 0 0 0 3.6 4a5.4 5.4 0 0 0-1.4 3.7c0 5.3 3.5 6.5 6.8 6.9a4.8 4.8 0 0 0-1 3.4v4" />,
        heart: <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />,
        link: <><path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1.1 1.1" /><path d="M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1.1-1.1" /></>,
        lock: <><rect width="18" height="11" x="3" y="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></>,
        message: <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />,
        monitor: <><rect width="20" height="14" x="2" y="3" rx="2" /><path d="M8 21h8M12 17v4" /></>,
        pen: <><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" /><path d="m15 5 4 4" /></>,
        pip: <><path d="M21 9V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10c0 1.1.9 2 2 2h4" /><rect width="10" height="7" x="12" y="13" rx="2" /></>,
        radio: <><circle cx="12" cy="12" r="2" /><path d="M16.2 7.8a6 6 0 0 1 0 8.4M7.8 16.2a6 6 0 0 1 0-8.4" /><path d="M19.1 4.9a10 10 0 0 1 0 14.2M4.9 19.1a10 10 0 0 1 0-14.2" /></>,
        record: <><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4" fill="currentColor" /></>,
        refresh: <><path d="M3 12a9 9 0 0 1 15-6.7L21 8" /><path d="M21 3v5h-5" /><path d="M21 12a9 9 0 0 1-15 6.7L3 16" /><path d="M8 16H3v5" /></>,
        send: <><path d="m22 2-7 20-4-9-9-4Z" /><path d="M22 2 11 13" /></>,
        settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1Z" /></>,
        shield: <><path d="M20 13c0 5-3.5 7.5-8 9-4.5-1.5-8-4-8-9V5l8-3 8 3Z" /><path d="m9 12 2 2 4-4" /></>,
        spark: <path d="m13 2-2 7H4l6 4-2 9 9-11h-7l3-9Z" />,
        unlock: <><rect width="18" height="11" x="3" y="11" rx="2" ry="2" /><path d="M7 11V7a5 5 0 0 1 9.9-1" /></>,
        userX: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><line x1="17" y1="8" x2="22" y2="13" /><line x1="22" y1="8" x2="17" y2="13" /></>,
        users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></>,
        volumeHigh: <><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" /><path d="M15.54 8.46a5 5 0 0 1 0 7.07" /><path d="M19.07 4.93a10 10 0 0 1 0 14.14" /></>,
        volumeMute: <><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" /><line x1="23" y1="9" x2="17" y2="15" /><line x1="17" y1="9" x2="23" y2="15" /></>,
        x: <><path d="m18 6-12 12M6 6l12 12" /></>,
        zoomIn: <><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /><line x1="11" y1="8" x2="11" y2="14" /><line x1="8" y1="11" x2="14" y2="11" /></>,
        zoomOut: <><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /><line x1="8" y1="11" x2="14" y2="11" /></>,
    };

    return (
        <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            {paths[name]}
        </svg>
    );
}

function PixSupportBox({ qrSize = 160 }: { qrSize?: number }) {
    const [copiedPix, setCopiedPix] = useState(false);
    const [imgFailed, setImgFailed] = useState(false);

    const hasRealPix = PIX_COPY_PASTE_CODE && PIX_COPY_PASTE_CODE !== "SUA_CHAVE_OU_CODIGO_PIX_AQUI";
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=${qrSize * 2}x${qrSize * 2}&margin=0&data=${encodeURIComponent(PIX_COPY_PASTE_CODE)}`;

    async function handleCopyPix() {
        await navigator.clipboard?.writeText(PIX_COPY_PASTE_CODE);
        setCopiedPix(true);
        window.setTimeout(() => setCopiedPix(false), 2400);
    }

    return (
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "12px" }}>
            <div style={{
                background: "#ffffff",
                padding: "12px",
                borderRadius: "16px",
                display: "inline-block",
                boxShadow: "0 10px 28px rgba(0,0,0,0.4)"
            }}>
                {hasRealPix && !imgFailed ? (
                    <img
                        src={qrUrl}
                        alt="QR Code PIX"
                        width={qrSize}
                        height={qrSize}
                        onError={() => setImgFailed(true)}
                        style={{ display: "block" }}
                    />
                ) : (
                    <svg
                        width={qrSize}
                        height={qrSize}
                        viewBox="0 0 29 29"
                        shapeRendering="crispEdges"
                        style={{ display: "block" }}
                    >
                        <rect width="29" height="29" fill="#ffffff" />
                        {FALLBACK_QR_ROWS.map((row, y) =>
                            row.split("").map((cell, x) =>
                                cell === "1" ? (
                                    <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="#000000" />
                                ) : null
                            )
                        )}
                    </svg>
                )}
            </div>

            <button
                type="button"
                onClick={handleCopyPix}
                className="ios-glass-pill"
                style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "7px",
                    padding: "8px 14px",
                    borderRadius: "12px",
                    fontSize: "12.5px",
                    fontWeight: 600,
                    cursor: "pointer",
                    borderColor: copiedPix ? "rgba(34, 197, 94, 0.5)" : undefined,
                    color: copiedPix ? "#4ade80" : "#f8fafc",
                    transition: "all 0.2s"
                }}
            >
                <Icon name={copiedPix ? "check" : "copy"} size={15} />
                {copiedPix ? "Código PIX Copiado!" : "Copiar Código PIX"}
            </button>
        </div>
    );
}

function Button({
                    children,
                    kind = "primary",
                    type = "button",
                    onClick,
                    className = "",
                    disabled = false,
                    style,
                }: {
    children: ReactNode;
    kind?: "primary" | "danger" | "ghost";
    type?: "button" | "submit";
    onClick?: () => void;
    className?: string;
    disabled?: boolean;
    style?: React.CSSProperties;
}) {
    return (
        <button
            type={type}
            onClick={onClick}
            disabled={disabled}
            className={`button button--${kind} ${className}`}
            style={{ ...style, ...(disabled ? { opacity: 0.65, cursor: "not-allowed" } : {}) }}
        >
            {children}
        </button>
    );
}

function TextInput({
                       value,
                       onChange,
                       placeholder = "Seu Nome ou Apelido",
                       maxLength = MAX_NAME_LENGTH
                   }: {
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    maxLength?: number;
}) {
    return (
        <input
            aria-label="Seu nome ou apelido"
            autoComplete="off"
            maxLength={maxLength}
            className="text-input"
            onChange={(event) => onChange(event.target.value)}
            placeholder={placeholder}
            value={value}
        />
    );
}

function Brand({ role, isSuper }: { role?: "Anfitrião" | "Espectador" | "Participante"; isSuper?: boolean }) {
    const [imgError, setImgError] = useState(false);

    return (
        <div className="brand-wrap">
            <button
                className="brand"
                onClick={() => navigate("/")}
                style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "10px",
                    background: "none",
                    border: "none",
                    cursor: "pointer",
                    padding: 0
                }}
            >
                {!imgError ? (
                    <img
                        src="/logo.png"
                        alt="GB Screen"
                        onError={() => setImgError(true)}
                        style={{ height: "34px", width: "auto" }}
                    />
                ) : (
                    <>
                        <span className="brand-mark"><Icon name="link" size={18} /></span>
                        <span style={{ fontSize: "20px", fontWeight: "bold", color: "#fff" }}>
                            GB <span style={{ color: "#3b82f6" }}>Screen</span>
                        </span>
                    </>
                )}
            </button>
            {role && <><span className="divider" /><span className="role-badge">{role}</span></>}
            {isSuper && (
                <span style={{
                    fontSize: "11px",
                    fontWeight: 700,
                    padding: "3px 8px",
                    borderRadius: "8px",
                    background: "linear-gradient(135deg, rgba(59,130,246,0.28), rgba(139,92,246,0.28))",
                    color: "#93c5fd",
                    border: "1px solid rgba(96,165,250,0.45)",
                    letterSpacing: "0.03em",
                    backdropFilter: "blur(10px)"
                }}>
                    ⚡ SUPER SALA
                </span>
            )}
        </div>
    );
}

function DonateModal({ onClose }: { onClose: () => void }) {
    return (
        <div style={{
            position: "fixed",
            inset: 0,
            zIndex: 100,
            background: "rgba(3, 7, 18, 0.72)",
            backdropFilter: "blur(10px)",
            display: "grid",
            placeItems: "center",
            padding: "20px"
        }}>
            <div
                className="ios-glass"
                style={{
                    borderRadius: "24px",
                    padding: "26px",
                    maxWidth: "385px",
                    width: "100%",
                    textAlign: "center",
                    position: "relative"
                }}
            >
                <button
                    onClick={onClose}
                    style={{
                        position: "absolute",
                        top: "16px",
                        right: "16px",
                        background: "rgba(255,255,255,0.06)",
                        border: "1px solid rgba(255,255,255,0.1)",
                        borderRadius: "999px",
                        width: "32px",
                        height: "32px",
                        display: "grid",
                        placeItems: "center",
                        color: "#94a3b8",
                        cursor: "pointer"
                    }}
                >
                    <Icon name="x" size={18} />
                </button>

                <div style={{
                    width: "50px",
                    height: "50px",
                    borderRadius: "16px",
                    background: "rgba(239, 68, 68, 0.14)",
                    border: "1px solid rgba(239, 68, 68, 0.25)",
                    color: "#ef4444",
                    display: "grid",
                    placeItems: "center",
                    margin: "0 auto 14px"
                }}>
                    <Icon name="heart" size={26} />
                </div>

                <h3 style={{ margin: "0 0 6px", fontSize: "20px", color: "#fff" }}>Apoie o GB Screen</h3>
                <p style={{ fontSize: "13px", color: "#94a3b8", margin: "0 0 18px", lineHeight: 1.5 }}>
                    Se a plataforma te ajudou, faça uma contribuição PIX de qualquer valor para manter os servidores ativos!
                </p>

                <div style={{ marginBottom: "14px" }}>
                    <PixSupportBox qrSize={172} />
                </div>

                <p style={{ fontSize: "11px", color: "#64748b", margin: 0 }}>
                    Escaneie o QR Code ou use o botão Copia e Cola acima. Obrigado pelo apoio!
                </p>
            </div>
        </div>
    );
}

function navigate(path: string) {
    window.history.pushState({}, "", path);
    window.dispatchEvent(new PopStateEvent("popstate"));
}

function Landing() {
    const [name, setName] = useState("");
    const [roomMode, setRoomMode] = useState<RoomMode>("PRIVATE");
    const [roomCode, setRoomCode] = useState("");
    const [nameError, setNameError] = useState("");
    const [codeError, setCodeError] = useState("");
    const [loading, setLoading] = useState(false);
    const [loadingMsgIndex, setLoadingMsgIndex] = useState(0);
    const [showDonateModal, setShowDonateModal] = useState(false);

    const loadingMessages = [
        "Ligando os motores...",
        "Conectando ao servidor...",
        "Preparando a sala...",
        "Quase lá, só mais alguns segundos..."
    ];

    useEffect(() => {
        let interval: number;
        if (loading) {
            interval = window.setInterval(() => {
                setLoadingMsgIndex((prev) => (prev + 1) % loadingMessages.length);
            }, 2500);
        } else {
            setLoadingMsgIndex(0);
        }
        return () => clearInterval(interval);
    }, [loading]);

    async function createRoom(event: FormEvent) {
        event.preventDefault();
        setNameError("");

        const cleanName = name.trim().slice(0, MAX_NAME_LENGTH);
        if (!cleanName) {
            setNameError("Por favor, digite seu nome antes de criar a sala.");
            return;
        }

        setLoading(true);

        try {
            const res = await fetch(API_BASE_URL, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ hostName: cleanName, mode: roomMode }),
            });

            if (res.status === 429) {
                alert("Muitas salas criadas em pouco tempo. Aguarde um minuto e tente novamente.");
                return;
            }
            if (!res.ok) throw new Error("Falha ao criar sala no servidor.");

            const data = await res.json();
            sessionStorage.setItem(`lk_token_${data.roomId}`, data.token);
            sessionStorage.setItem(`lk_secret_${data.roomId}`, data.hostSecret);
            sessionStorage.setItem(`lk_ishost_${data.roomId}`, "true");
            sessionStorage.setItem(`lk_mode_${data.roomId}`, data.mode || roomMode);

            const inviteUrl = `${window.location.origin}/room/${data.roomId}`;
            navigator.clipboard?.writeText(inviteUrl).catch(() => {});
            sessionStorage.setItem(`lk_autocopied_${data.roomId}`, "true");

            navigate(`/room/${data.roomId}`);
        } catch {
            alert("O servidor backend está inicializando ou indisponível. Aguarde alguns segundos e tente novamente.");
        } finally {
            setLoading(false);
        }
    }

    async function joinRoom(event: FormEvent) {
        event.preventDefault();
        setNameError("");
        setCodeError("");

        const cleanName = name.trim().slice(0, MAX_NAME_LENGTH);
        if (!cleanName) {
            setNameError("Por favor, digite seu nome antes de entrar em uma sala.");
            return;
        }

        const normalizedCode = roomCode
            .trim()
            .replace(/^.*\/room\//, "")
            .split(/[?#/]/)[0]
            .replace(/[^a-zA-Z0-9_-]/g, "");

        if (!normalizedCode) {
            setCodeError("Digite um código de transmissão válido.");
            return;
        }

        setLoading(true);

        try {
            const res = await fetch(`${API_BASE_URL}/${normalizedCode}/join?guestName=${encodeURIComponent(cleanName)}`);

            if (res.status === 423) {
                setCodeError("Esta sala foi trancada pelo anfitrião e não aceita novos participantes.");
                setLoading(false);
                return;
            }

            if (!res.ok) {
                setCodeError("Sala não encontrada ou encerrada.");
                setLoading(false);
                return;
            }

            const data = await res.json();
            sessionStorage.setItem(`lk_token_${normalizedCode}`, data.token);
            sessionStorage.setItem(`lk_ishost_${normalizedCode}`, "false");
            sessionStorage.setItem(`lk_mode_${normalizedCode}`, data.mode || "PRIVATE");

            navigate(`/room/${normalizedCode}`);
        } catch {
            setCodeError("Erro de conexão com o servidor.");
        } finally {
            setLoading(false);
        }
    }

    const benefits: { icon: IconName; text: string }[] = [
        { icon: "check", text: "Sem necessidade de conta" },
        { icon: "shield", text: "Conexão privada e segura" },
        { icon: "spark", text: "Baixa latência em tempo real" },
    ];

    return (
        <main className="landing relative overflow-hidden">
            <ShaderAnimation />
            <div className="ambient ambient--one" />
            <div className="ambient ambient--two" />

            <header className="landing-header relative z-10">
                <Brand />
                <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                    <Button
                        kind="ghost"
                        onClick={() => setShowDonateModal(true)}
                        style={{ color: "#ef4444", borderColor: "rgba(239, 68, 68, 0.3)" }}
                    >
                        <Icon name="heart" size={16} /> Apoiar Projeto
                    </Button>
                    <a className="github-link" href="https://github.com/gbdev7" target="_blank" rel="noreferrer">
                        <Icon name="github" size={17} /> GitHub
                        <span aria-hidden="true">↗</span>
                    </a>
                </div>
            </header>

            <section className="hero relative z-10">
                <div className="hero-icon">
                    <span className="hero-icon__glow" />
                    <Icon name="monitor" size={39} />
                    <span className="hero-icon__status" />
                </div>
                <div className="eyebrow"><span /> Compartilhamento seguro em tempo real</div>

                <h1 style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px', lineHeight: 1.1, textAlign: 'center', fontSize: '2.8rem' }}>
                    <span style={{ color: "#ffffff", fontWeight: "bold" }}>
                        Compartilhe sua tela instantaneamente
                    </span>
                    <span style={{ color: "#3b82f6", fontWeight: "bold" }}>
                        via link privado
                    </span>
                </h1>

                <p className="hero-copy">Transmissão em Full HD 1080p sem necessidade de instalação de software, conta ou assinatura.</p>

                <div className="create-card ios-glass">
                    <form onSubmit={createRoom}>
                        <label htmlFor="name">Seu Nome ou Apelido <span style={{ color: "#ef4444" }}>*</span></label>
                        <TextInput
                            value={name}
                            onChange={(val) => {
                                setName(val);
                                if (val.trim()) setNameError("");
                            }}
                            placeholder="Digite seu nome"
                        />
                        {nameError && <span className="join-error" style={{ color: "#ef4444" }}>{nameError}</span>}

                        <div style={{ marginTop: "14px" }}>
                            <label style={{ display: "block", marginBottom: "6px" }}>Modo da Sala</label>
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
                                <button
                                    type="button"
                                    onClick={() => setRoomMode("PRIVATE")}
                                    style={{
                                        padding: "10px 12px",
                                        borderRadius: "12px",
                                        border: roomMode === "PRIVATE" ? "1.5px solid #3b82f6" : "1px solid rgba(255,255,255,0.12)",
                                        background: roomMode === "PRIVATE" ? "rgba(59, 130, 246, 0.2)" : "rgba(255,255,255,0.04)",
                                        boxShadow: roomMode === "PRIVATE" ? "inset 0 1px 0 rgba(255,255,255,0.22)" : "none",
                                        backdropFilter: "blur(12px)",
                                        color: "#fff",
                                        cursor: "pointer",
                                        textAlign: "left",
                                        transition: "all 0.2s"
                                    }}
                                >
                                    <div style={{ fontWeight: 600, fontSize: "13px", display: "flex", alignItems: "center", gap: "6px" }}>
                                        <Icon name="monitor" size={15} /> Sala Privada
                                    </div>
                                    <div style={{ fontSize: "11px", color: "#94a3b8", marginTop: "2px" }}>
                                        Apenas 1 anfitrião transmite
                                    </div>
                                </button>

                                <button
                                    type="button"
                                    onClick={() => setRoomMode("SUPER")}
                                    style={{
                                        padding: "10px 12px",
                                        borderRadius: "12px",
                                        border: roomMode === "SUPER" ? "1.5px solid #8b5cf6" : "1px solid rgba(255,255,255,0.12)",
                                        background: roomMode === "SUPER" ? "rgba(139, 92, 246, 0.22)" : "rgba(255,255,255,0.04)",
                                        boxShadow: roomMode === "SUPER" ? "inset 0 1px 0 rgba(255,255,255,0.22)" : "none",
                                        backdropFilter: "blur(12px)",
                                        color: "#fff",
                                        cursor: "pointer",
                                        textAlign: "left",
                                        transition: "all 0.2s"
                                    }}
                                >
                                    <div style={{ fontWeight: 600, fontSize: "13px", display: "flex", alignItems: "center", gap: "6px", color: roomMode === "SUPER" ? "#c4b5fd" : "#fff" }}>
                                        <Icon name="users" size={15} /> Super Sala
                                    </div>
                                    <div style={{ fontSize: "11px", color: "#94a3b8", marginTop: "2px" }}>
                                        Todos transmitem juntos
                                    </div>
                                </button>
                            </div>
                        </div>

                        <div className="mt-[14px]">
                            <GlowBorderButton type="submit" disabled={loading} style={{ width: "100%", minHeight: "48px" }}>
                                {loading ? (
                                    <div style={{
                                        display: "flex",
                                        alignItems: "center",
                                        gap: "10px",
                                        justifyContent: "center",
                                        width: "100%",
                                        position: "relative",
                                        zIndex: 10
                                    }}>
                                        <span style={{
                                            width: "16px",
                                            height: "16px",
                                            border: "2px solid rgba(255, 255, 255, 0.3)",
                                            borderTopColor: "#ffffff",
                                            borderRadius: "50%",
                                            display: "inline-block",
                                            flexShrink: 0,
                                            animation: "spin 0.8s linear infinite"
                                        }} />
                                        <span style={{
                                            color: "#ffffff",
                                            fontWeight: 600,
                                            fontSize: "14px",
                                            display: "inline-block",
                                            opacity: 1,
                                            visibility: "visible"
                                        }}>
                                            {loadingMessages[loadingMsgIndex]}
                                        </span>
                                    </div>
                                ) : (
                                    <span style={{ display: "flex", alignItems: "center", gap: "8px", justifyContent: "center", width: "100%", color: "#ffffff", fontWeight: 600 }}>
                                        {roomMode === "SUPER" ? "Criar Super Sala" : "Criar Sala Privada"} <Icon name="arrow" size={19} />
                                    </span>
                                )}
                            </GlowBorderButton>
                        </div>

                        <p className="form-note">
                            <Icon name="shield" size={14} />{" "}
                            {roomMode === "SUPER"
                                ? "Qualquer pessoa com o link poderá compartilhar a tela."
                                : "O link de convite é copiado automaticamente ao criar."}
                        </p>
                    </form>

                    <div className="form-divider"><span>ou entre em uma transmissão</span></div>

                    <form className="join-form" onSubmit={joinRoom}>
                        <label htmlFor="room-code">Código ou link de transmissão</label>
                        <div className="join-row">
                            <input
                                id="room-code"
                                aria-label="Código ou link de transmissão"
                                autoComplete="off"
                                className="text-input code-input"
                                onChange={(event) => {
                                    setRoomCode(event.target.value);
                                    setCodeError("");
                                }}
                                placeholder="Ex.: s-e9185203 ou cole o link"
                                value={roomCode}
                                disabled={loading}
                            />
                            <Button type="submit" kind="ghost" disabled={loading}>
                                {loading ? "..." : <>Conectar <Icon name="arrow" size={17} /></>}
                            </Button>
                        </div>
                        {codeError && <span className="join-error">{codeError}</span>}
                    </form>

                    {loading && (
                        <div style={{ marginTop: "16px", width: "100%", background: "rgba(255,255,255,0.05)", borderRadius: "10px", padding: "10px 14px", border: "1px solid rgba(255,255,255,0.08)" }}>
                            <div style={{ height: "4px", width: "100%", background: "rgba(255,255,255,0.1)", borderRadius: "2px", overflow: "hidden" }}>
                                <div style={{
                                    height: "100%",
                                    width: "60%",
                                    background: "#3b82f6",
                                    borderRadius: "2px",
                                    animation: "loadingBar 2s ease-in-out infinite"
                                }} />
                            </div>
                            <span style={{ fontSize: "12px", color: "rgba(255,255,255,0.7)", display: "block", marginTop: "6px", textAlign: "center" }}>
                                <TextShimmer duration={1.5}>
                                    {loadingMessages[loadingMsgIndex]}
                                </TextShimmer>
                            </span>
                        </div>
                    )}
                </div>

                <div className="benefits">
                    {benefits.map((benefit) => (
                        <div className="benefit" key={benefit.text}>
                            <span><Icon name={benefit.icon} size={16} /></span>
                            {benefit.text}
                        </div>
                    ))}
                </div>
            </section>

            <footer className="landing-footer relative z-10">
                GB Screen <span>•</span> Compartilhamento simples. Colaboração instantânea.
            </footer>

            {showDonateModal && <DonateModal onClose={() => setShowDonateModal(false)} />}
        </main>
    );
}

function RoomHeader({
                        roomId,
                        isHost,
                        isSuper,
                        isLocked,
                        togglingLock,
                        onToggleLock,
                        soundEnabled,
                        onToggleSound,
                        cinemaMode,
                        onToggleCinema,
                        canShare,
                        isSharing,
                        onToggleShare,
                        onToggleParticipants,
                        participantCount,
                        showParticipants,
                        onToggleChat,
                        unreadCount,
                        showChat,
                        onOpenDonate
                    }: {
    roomId: string;
    isHost: boolean;
    isSuper: boolean;
    isLocked: boolean;
    togglingLock: boolean;
    onToggleLock: () => void;
    soundEnabled: boolean;
    onToggleSound: () => void;
    cinemaMode: boolean;
    onToggleCinema: () => void;
    canShare: boolean;
    isSharing: boolean;
    onToggleShare: () => void;
    onToggleParticipants: () => void;
    participantCount: number;
    showParticipants: boolean;
    onToggleChat: () => void;
    unreadCount: number;
    showChat: boolean;
    onOpenDonate: () => void;
}) {
    const [copiedCode, setCopiedCode] = useState(false);
    const [copiedLink, setCopiedLink] = useState(() => {
        const auto = sessionStorage.getItem(`lk_autocopied_${roomId}`) === "true";
        if (auto) sessionStorage.removeItem(`lk_autocopied_${roomId}`);
        return auto;
    });

    useEffect(() => {
        if (!copiedLink) return;
        const timer = window.setTimeout(() => setCopiedLink(false), 2600);
        return () => window.clearTimeout(timer);
    }, [copiedLink]);

    async function copyCodeOnly() {
        await navigator.clipboard?.writeText(roomId);
        setCopiedCode(true);
        window.setTimeout(() => setCopiedCode(false), 1800);
    }

    async function copyInviteLink() {
        const inviteUrl = `${window.location.origin}/room/${roomId}`;
        await navigator.clipboard?.writeText(inviteUrl);
        setCopiedLink(true);
    }

    async function endRoom() {
        const secret = sessionStorage.getItem(`lk_secret_${roomId}`);
        try {
            await fetch(`${API_BASE_URL}/${roomId}/end`, {
                method: "POST",
                headers: { "X-Host-Secret": secret || "" },
            });
        } catch (e) {
            console.error(e);
        }
        sanitizeRoomSession(roomId);
        navigate("/");
    }

    function leaveRoom() {
        sanitizeRoomSession(roomId);
        navigate("/");
    }

    const roleLabel = isHost ? "Anfitrião" : isSuper ? "Participante" : "Espectador";

    return (
        <header className="room-header ios-glass">
            <Brand role={roleLabel} isSuper={isSuper} />

            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <button
                    className="room-code"
                    onClick={copyInviteLink}
                    aria-label="Copiar link de convite"
                    style={{
                        borderColor: copiedLink ? "rgba(34, 197, 94, 0.5)" : "rgba(59, 130, 246, 0.45)",
                        background: copiedLink ? "rgba(34, 197, 94, 0.14)" : "rgba(59, 130, 246, 0.14)"
                    }}
                >
                    <span className={copiedLink ? "copied" : ""}>
                        <Icon name={copiedLink ? "check" : "link"} size={16} />
                    </span>
                    <span style={{ fontWeight: 600 }}>
                        {copiedLink ? "Link Copiado!" : "Copiar Link de Convite"}
                    </span>
                </button>

                <button className="room-code" onClick={copyCodeOnly} aria-label="Copiar código da sala">
                    <span className={copiedCode ? "copied" : ""}><Icon name={copiedCode ? "check" : "copy"} size={16} /></span>
                    <span>Código: <strong>{roomId}</strong></span>
                    <small>{copiedCode ? "Copiado!" : "Copiar"}</small>
                </button>
            </div>

            <div className="header-actions">
                {isHost && (
                    <Button
                        kind="ghost"
                        onClick={onToggleLock}
                        disabled={togglingLock}
                        style={{
                            borderColor: isLocked ? "rgba(245, 158, 11, 0.5)" : undefined,
                            color: isLocked ? "#fbbf24" : undefined,
                            background: isLocked ? "rgba(245, 158, 11, 0.12)" : undefined
                        }}
                    >
                        <Icon name={isLocked ? "lock" : "unlock"} size={17} />
                        {isLocked ? "Sala Trancada" : "Trancar Sala"}
                    </Button>
                )}

                <Button
                    kind="ghost"
                    onClick={onToggleCinema}
                    style={{
                        padding: "8px 10px",
                        borderColor: cinemaMode ? "#3b82f6" : undefined
                    }}
                >
                    <Icon name="cinema" size={17} />
                </Button>

                <Button
                    kind="ghost"
                    onClick={onToggleSound}
                    style={{ padding: "8px 10px" }}
                >
                    <Icon name={soundEnabled ? "bell" : "bellOff"} size={17} />
                </Button>

                <Button kind="ghost" onClick={onOpenDonate} style={{ color: "#ef4444", borderColor: "rgba(239, 68, 68, 0.3)" }}>
                    <Icon name="heart" size={17} /> Apoiar
                </Button>

                <Button
                    kind="ghost"
                    onClick={onToggleChat}
                    style={{
                        borderColor: showChat ? "#3b82f6" : undefined,
                        position: "relative"
                    }}
                >
                    <Icon name="message" size={17} /> Chat
                    {unreadCount > 0 && !showChat && (
                        <span style={{
                            background: "#ef4444",
                            color: "#fff",
                            fontSize: "10px",
                            fontWeight: 700,
                            borderRadius: "999px",
                            padding: "1px 6px",
                            marginLeft: "4px"
                        }}>
                            {unreadCount}
                        </span>
                    )}
                </Button>

                <Button kind="ghost" onClick={onToggleParticipants} style={{ borderColor: showParticipants ? "#3b82f6" : undefined }}>
                    <Icon name="users" size={18} /> {participantCount} {participantCount === 1 ? "Pessoa" : "Pessoas"}
                </Button>

                {canShare && (
                    <Button onClick={onToggleShare}>
                        <Icon name="radio" size={18} /> {isSharing ? "Parar Minha Tela" : "Compartilhar Tela"}
                    </Button>
                )}

                {isHost ? (
                    <Button kind="danger" onClick={endRoom}>
                        <Icon name="x" size={18} /> Encerrar Sala
                    </Button>
                ) : (
                    <Button kind="ghost" onClick={leaveRoom}>
                        <Icon name="x" size={18} /> Sair
                    </Button>
                )}
            </div>
        </header>
    );
}

function ParticipantsPanel({
                               onClose,
                               isHost: currentUserIsHost,
                               isSuper,
                               onKickParticipant,
                               kickingIdentity
                           }: {
    onClose: () => void;
    isHost: boolean;
    isSuper: boolean;
    onKickParticipant: (identity: string, displayName: string) => void;
    kickingIdentity: string | null;
}) {
    const participants = useParticipants();
    const screenTracks = useTracks([{ source: Track.Source.ScreenShare, withPlaceholder: false }]);
    const sharingIdentities = new Set(screenTracks.map((t) => t.participant.identity));

    return (
        <aside
            className="ios-glass"
            style={{
                width: "295px",
                borderRadius: "20px",
                padding: "16px",
                display: "flex",
                flexDirection: "column",
                gap: "12px"
            }}
        >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid rgba(255,255,255,0.1)", paddingBottom: "10px" }}>
                <h3 style={{ margin: 0, fontSize: "15px", display: "flex", alignItems: "center", gap: "8px" }}>
                    <Icon name="users" size={18} /> Na Sala ({participants.length})
                </h3>
                <button onClick={onClose} style={{ background: "none", border: "none", color: "#94a3b8", cursor: "pointer" }}>
                    <Icon name="x" size={18} />
                </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "8px", maxHeight: "400px", overflowY: "auto" }}>
                {participants.map((p) => {
                    const displayName = (p.name || p.identity.split("-")[0]).slice(0, MAX_NAME_LENGTH);
                    const isParticipantHost = p.isLocal
                        ? currentUserIsHost
                        : (!isSuper && p.permissions?.canPublish === true);
                    const isParticipantSharing = sharingIdentities.has(p.identity);
                    const canKick = currentUserIsHost && !p.isLocal;

                    return (
                        <div key={p.sid} style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "8px",
                            padding: "8px 12px",
                            background: "rgba(255,255,255,0.05)",
                            borderRadius: "12px",
                            border: "1px solid rgba(255,255,255,0.08)"
                        }}>
                            <div style={{ display: "flex", flexDirection: "column", gap: "2px", minWidth: 0 }}>
                                <span style={{ fontSize: "13px", fontWeight: 500, color: "#f8fafc", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                    {displayName} {p.isLocal ? "(Você)" : ""}
                                </span>
                                {isParticipantSharing && (
                                    <span style={{ fontSize: "10px", color: "#34d399", fontWeight: 600 }}>
                                        ● Transmitindo tela
                                    </span>
                                )}
                            </div>

                            <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
                                <span style={{
                                    fontSize: "10px",
                                    background: isParticipantHost ? "rgba(59, 130, 246, 0.22)" : "rgba(148, 163, 184, 0.14)",
                                    color: isParticipantHost ? "#60a5fa" : "#94a3b8",
                                    border: isParticipantHost ? "1px solid rgba(59, 130, 246, 0.35)" : "1px solid rgba(148, 163, 184, 0.2)",
                                    padding: "2px 8px",
                                    borderRadius: "6px",
                                    fontWeight: 600
                                }}>
                                    {isParticipantHost ? "Anfitrião" : isSuper ? "Membro" : "Convidado"}
                                </span>

                                {canKick && (
                                    <button
                                        type="button"
                                        disabled={kickingIdentity === p.identity}
                                        onClick={() => onKickParticipant(p.identity, displayName)}
                                        title={`Expulsar ${displayName} da sala`}
                                        style={{
                                            background: "rgba(239, 68, 68, 0.16)",
                                            border: "1px solid rgba(239, 68, 68, 0.35)",
                                            color: "#f87171",
                                            borderRadius: "8px",
                                            padding: "4px 6px",
                                            cursor: kickingIdentity === p.identity ? "wait" : "pointer",
                                            display: "flex",
                                            alignItems: "center"
                                        }}
                                    >
                                        <Icon name="userX" size={14} />
                                    </button>
                                )}
                            </div>
                        </div>
                    );
                })}
            </div>
        </aside>
    );
}

function ChatPanel({
                       messages,
                       onSendMessage,
                       onClose
                   }: {
    messages: ChatMessage[];
    onSendMessage: (text: string) => void;
    onClose: () => void;
}) {
    const [draft, setDraft] = useState("");
    const endRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        endRef.current?.scrollIntoView({ behavior: "smooth" });
    }, [messages]);

    function handleSubmit(e: FormEvent) {
        e.preventDefault();
        const clean = draft.trim().slice(0, MAX_CHAT_LENGTH);
        if (!clean) return;
        onSendMessage(clean);
        setDraft("");
    }

    return (
        <aside
            className="ios-glass"
            style={{
                width: "305px",
                borderRadius: "20px",
                padding: "16px",
                display: "flex",
                flexDirection: "column",
                gap: "12px",
                height: "480px"
            }}
        >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid rgba(255,255,255,0.1)", paddingBottom: "10px" }}>
                <h3 style={{ margin: 0, fontSize: "15px", display: "flex", alignItems: "center", gap: "8px" }}>
                    <Icon name="message" size={17} /> Chat da Sala
                </h3>
                <button onClick={onClose} style={{ background: "none", border: "none", color: "#94a3b8", cursor: "pointer" }}>
                    <Icon name="x" size={18} />
                </button>
            </div>

            <div style={{
                flex: 1,
                overflowY: "auto",
                display: "flex",
                flexDirection: "column",
                gap: "8px",
                paddingRight: "4px"
            }}>
                {messages.length === 0 ? (
                    <div style={{ margin: "auto", textAlign: "center", color: "#64748b", fontSize: "12px", padding: "16px" }}>
                        Nenhuma mensagem ainda.<br />Links enviados viram atalhos clicáveis!
                    </div>
                ) : (
                    messages.map((msg) => (
                        <div
                            key={msg.id}
                            style={{
                                alignSelf: msg.isLocal ? "flex-end" : "flex-start",
                                maxWidth: "85%",
                                background: msg.isLocal ? "rgba(59, 130, 246, 0.24)" : "rgba(255, 255, 255, 0.07)",
                                border: msg.isLocal ? "1px solid rgba(59, 130, 246, 0.4)" : "1px solid rgba(255, 255, 255, 0.1)",
                                borderRadius: "14px",
                                padding: "8px 11px"
                            }}
                        >
                            <div style={{ display: "flex", justifyContent: "space-between", gap: "8px", marginBottom: "3px" }}>
                                <span style={{ fontSize: "11px", fontWeight: 600, color: msg.isLocal ? "#93c5fd" : "#cbd5e1" }}>
                                    {msg.isLocal ? "Você" : msg.sender}
                                </span>
                                <span style={{ fontSize: "10px", color: "#64748b" }}>{msg.timestamp}</span>
                            </div>
                            <p style={{ margin: 0, fontSize: "13px", color: "#f8fafc", wordBreak: "break-word", lineHeight: 1.4 }}>
                                {renderMessageWithLinks(msg.text)}
                            </p>
                        </div>
                    ))
                )}
                <div ref={endRef} />
            </div>

            <form onSubmit={handleSubmit} style={{ display: "flex", gap: "6px" }}>
                <input
                    type="text"
                    maxLength={MAX_CHAT_LENGTH}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder="Enviar mensagem ou link..."
                    className="text-input"
                    style={{ padding: "8px 12px", fontSize: "13px", flex: 1 }}
                />
                <Button type="submit" style={{ padding: "8px 12px" }}>
                    <Icon name="send" size={15} />
                </Button>
            </form>
        </aside>
    );
}

function StreamTile({
                        trackRef,
                        audioTrackRef,
                        isFocused,
                        isThumbnail,
                        onToggleFocus,
                        showFocusButton,
                        laserStrokes,
                        onPublishLaserStroke,
                        onNotify
                    }: {
    trackRef: TrackReference;
    audioTrackRef?: TrackReference;
    isFocused: boolean;
    isThumbnail?: boolean;
    onToggleFocus: () => void;
    showFocusButton: boolean;
    laserStrokes: LaserStroke[];
    onPublishLaserStroke: (trackSid: string, points: { x: number; y: number }[]) => void;
    onNotify: (msg: string) => void;
}) {
    const publisherName = (trackRef.participant.name || trackRef.participant.identity.split("-")[0]).slice(0, MAX_NAME_LENGTH);
    const isLocal = trackRef.participant.isLocal;
    const trackSid = trackRef.publication.trackSid;

    const [volume, setVolume] = useState<number>(1);
    const [isMuted, setIsMuted] = useState<boolean>(false);

    const [zoom, setZoom] = useState<number>(1);
    const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
    const [isPanning, setIsPanning] = useState<boolean>(false);
    const panStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

    const [laserMode, setLaserMode] = useState<boolean>(false);
    const [currentPoints, setCurrentPoints] = useState<{ x: number; y: number }[]>([]);
    const isDrawingRef = useRef<boolean>(false);

    const [controlsVisible, setControlsVisible] = useState<boolean>(true);
    const hideTimerRef = useRef<number | null>(null);

    const [isRecording, setIsRecording] = useState<boolean>(false);
    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const recordedChunksRef = useRef<Blob[]>([]);

    const tileRef = useRef<HTMLDivElement>(null);

    const revealControls = useCallback(() => {
        setControlsVisible(true);
        if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = window.setTimeout(() => {
            setControlsVisible(false);
        }, 2200);
    }, []);

    useEffect(() => {
        revealControls();
        return () => {
            if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
        };
    }, [revealControls]);

    function handleWheel(e: React.WheelEvent<HTMLDivElement>) {
        if (isThumbnail) return;
        e.preventDefault();
        revealControls();
        const delta = e.deltaY < 0 ? 0.25 : -0.25;
        setZoom((prev) => {
            const next = Math.min(4, Math.max(1, Number((prev + delta).toFixed(2))));
            if (next === 1) setPan({ x: 0, y: 0 });
            return next;
        });
    }

    function resetZoom() {
        setZoom(1);
        setPan({ x: 0, y: 0 });
    }

    function getNormalizedPoint(e: React.MouseEvent<HTMLDivElement>): { x: number; y: number } | null {
        const rect = tileRef.current?.getBoundingClientRect();
        if (!rect) return null;
        return {
            x: Math.min(1, Math.max(0, Number(((e.clientX - rect.left) / rect.width).toFixed(4)))),
            y: Math.min(1, Math.max(0, Number(((e.clientY - rect.top) / rect.height).toFixed(4))))
        };
    }

    function handleMouseDown(e: React.MouseEvent<HTMLDivElement>) {
        if (isThumbnail || e.button !== 0) return;
        revealControls();

        if (laserMode) {
            isDrawingRef.current = true;
            const pt = getNormalizedPoint(e);
            if (pt) setCurrentPoints([pt]);
            return;
        }

        if (zoom > 1) {
            setIsPanning(true);
            panStartRef.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
        }
    }

    function handleMouseMove(e: React.MouseEvent<HTMLDivElement>) {
        if (!isThumbnail) revealControls();

        if (laserMode && isDrawingRef.current) {
            const pt = getNormalizedPoint(e);
            if (pt) {
                setCurrentPoints((prev) => (prev.length >= MAX_LASER_POINTS ? prev : [...prev, pt]));
            }
            return;
        }

        if (isPanning && zoom > 1) {
            setPan({
                x: e.clientX - panStartRef.current.x,
                y: e.clientY - panStartRef.current.y
            });
        }
    }

    function handleMouseUp() {
        if (laserMode && isDrawingRef.current) {
            isDrawingRef.current = false;
            if (currentPoints.length > 1) {
                onPublishLaserStroke(trackSid, currentPoints);
            }
            setCurrentPoints([]);
        }
        if (isPanning) {
            setIsPanning(false);
        }
    }

    function handleToggleRecord() {
        if (isRecording) {
            mediaRecorderRef.current?.stop();
            setIsRecording(false);
            return;
        }

        const videoEl = tileRef.current?.querySelector("video") as (HTMLVideoElement & { captureStream?: () => MediaStream }) | null;
        if (!videoEl || typeof videoEl.captureStream !== "function") {
            onNotify("Seu navegador não suporta gravação direta deste player.");
            return;
        }

        try {
            const stream = videoEl.captureStream();
            const recorder = new MediaRecorder(stream, { mimeType: "video/webm" });
            recordedChunksRef.current = [];

            recorder.ondataavailable = (ev) => {
                if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
            };

            recorder.onstop = () => {
                const blob = new Blob(recordedChunksRef.current, { type: "video/webm" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `gb-screen-${publisherName.toLowerCase().replace(/\s+/g, "-")}-${Date.now()}.webm`;
                a.click();
                URL.revokeObjectURL(url);
                onNotify("Gravação salva no seu computador!");
            };

            recorder.start(1000);
            mediaRecorderRef.current = recorder;
            setIsRecording(true);
            onNotify("Gravando transmissão localmente...");
        } catch {
            onNotify("Não foi possível iniciar a gravação local.");
        }
    }

    async function handlePictureInPicture() {
        const videoEl = tileRef.current?.querySelector("video");
        if (!videoEl) return;
        try {
            if (document.pictureInPictureElement) {
                await document.exitPictureInPicture();
            } else if (document.pictureInPictureEnabled) {
                await videoEl.requestPictureInPicture();
            }
        } catch (err) {
            console.error("Picture-in-Picture indisponível:", err);
        }
    }

    function handleTileFullscreen() {
        if (document.fullscreenElement) {
            document.exitFullscreen();
        } else {
            tileRef.current?.requestFullscreen();
        }
    }

    const tileStrokes = laserStrokes.filter((s) => s.trackSid === trackSid);
    const shouldShowChrome = isThumbnail || controlsVisible || laserMode || isRecording;

    return (
        <div
            ref={tileRef}
            className="stream-tile"
            onClick={isThumbnail ? onToggleFocus : undefined}
            onWheel={handleWheel}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={() => {
                handleMouseUp();
                if (!isThumbnail) setControlsVisible(false);
            }}
            style={{
                position: "relative",
                width: "100%",
                height: isThumbnail ? "130px" : "100%",
                minHeight: isThumbnail ? "130px" : "260px",
                background: "#05080f",
                borderRadius: "16px",
                overflow: "hidden",
                border: laserMode
                    ? "2px solid #f43f5e"
                    : isFocused
                        ? "2px solid #3b82f6"
                        : "1px solid rgba(255,255,255,0.12)",
                cursor: isThumbnail
                    ? "pointer"
                    : laserMode
                        ? "crosshair"
                        : zoom > 1
                            ? (isPanning ? "grabbing" : "grab")
                            : "default",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                userSelect: "none"
            }}
        >
            {audioTrackRef && !isLocal && (
                <AudioTrack
                    trackRef={audioTrackRef}
                    volume={isMuted ? 0 : volume}
                />
            )}

            <div
                style={{
                    width: "100%",
                    height: "100%",
                    transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                    transformOrigin: "center center",
                    transition: isPanning ? "none" : "transform 0.1s ease-out"
                }}
            >
                <VideoTrack
                    trackRef={trackRef}
                    className="livekit-video-track"
                    style={{ width: "100%", height: "100%", objectFit: "contain" }}
                />

                {!isThumbnail && (tileStrokes.length > 0 || currentPoints.length > 1) && (
                    <svg
                        viewBox="0 0 100 100"
                        preserveAspectRatio="none"
                        style={{
                            position: "absolute",
                            inset: 0,
                            width: "100%",
                            height: "100%",
                            pointerEvents: "none",
                            zIndex: 4
                        }}
                    >
                        {tileStrokes.map((stroke) => (
                            <polyline
                                key={stroke.id}
                                fill="none"
                                stroke={stroke.color}
                                strokeWidth="0.7"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                points={stroke.points.map((p) => `${p.x * 100},${p.y * 100}`).join(" ")}
                                style={{ filter: `drop-shadow(0 0 2px ${stroke.color})` }}
                            />
                        ))}
                        {currentPoints.length > 1 && (
                            <polyline
                                fill="none"
                                stroke="#f43f5e"
                                strokeWidth="0.7"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                points={currentPoints.map((p) => `${p.x * 100},${p.y * 100}`).join(" ")}
                            />
                        )}
                    </svg>
                )}
            </div>

            <div
                onMouseDown={(e) => e.stopPropagation()}
                className="ios-glass-pill"
                style={{
                    position: "absolute",
                    bottom: "12px",
                    left: "12px",
                    padding: "6px 12px",
                    borderRadius: "12px",
                    fontSize: "12px",
                    fontWeight: 600,
                    color: "#f8fafc",
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    zIndex: 5,
                    opacity: shouldShowChrome ? 1 : 0,
                    transition: "opacity 0.25s ease"
                }}
            >
                <span style={{
                    width: "7px",
                    height: "7px",
                    borderRadius: "50%",
                    background: "#ef4444",
                    display: "inline-block"
                }} />
                <span>{publisherName} {isLocal ? "(Sua tela)" : ""}</span>

                {!isThumbnail && !isLocal && (
                    <div style={{ display: "flex", alignItems: "center", gap: "5px", marginLeft: "4px", borderLeft: "1px solid rgba(255,255,255,0.16)", paddingLeft: "8px" }}>
                        <button
                            type="button"
                            onClick={() => setIsMuted(!isMuted)}
                            title={isMuted ? "Ativar som desta tela" : "Mutar esta tela"}
                            style={{ background: "none", border: "none", color: "#fff", cursor: "pointer", display: "flex", padding: 0 }}
                        >
                            <Icon name={isMuted || volume === 0 ? "volumeMute" : "volumeHigh"} size={14} />
                        </button>
                        <input
                            type="range"
                            min="0"
                            max="1"
                            step="0.05"
                            value={isMuted ? 0 : volume}
                            onChange={(e) => {
                                setVolume(parseFloat(e.target.value));
                                setIsMuted(false);
                            }}
                            style={{ width: "56px", cursor: "pointer" }}
                            title={`Volume de ${publisherName}`}
                        />
                    </div>
                )}
            </div>

            {!isThumbnail && (
                <div
                    onMouseDown={(e) => e.stopPropagation()}
                    style={{
                        position: "absolute",
                        top: "12px",
                        right: "12px",
                        display: "flex",
                        gap: "6px",
                        zIndex: 5,
                        flexWrap: "wrap",
                        justifyContent: "flex-end",
                        opacity: shouldShowChrome ? 1 : 0,
                        transition: "opacity 0.25s ease"
                    }}
                >
                    <button
                        type="button"
                        onClick={handleToggleRecord}
                        title={isRecording ? "Parar e baixar gravação" : "Gravar transmissão localmente"}
                        className="ios-glass-pill"
                        style={{
                            background: isRecording ? "rgba(239, 68, 68, 0.85)" : undefined,
                            color: "#fff",
                            borderRadius: "10px",
                            padding: "5px 9px",
                            fontSize: "11px",
                            fontWeight: 600,
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            gap: "4px"
                        }}
                    >
                        <Icon name="record" size={13} /> {isRecording ? "Parar Gravação" : "Gravar"}
                    </button>

                    <button
                        type="button"
                        onClick={() => setLaserMode(!laserMode)}
                        title="Caneta Laser (desenhe na tela para apontar algo)"
                        className="ios-glass-pill"
                        style={{
                            background: laserMode ? "rgba(244, 63, 94, 0.85)" : undefined,
                            color: "#fff",
                            borderRadius: "10px",
                            padding: "5px 9px",
                            fontSize: "11px",
                            fontWeight: 600,
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            gap: "4px"
                        }}
                    >
                        <Icon name="pen" size={13} /> {laserMode ? "Laser Ativo" : "Laser"}
                    </button>

                    <div
                        className="ios-glass-pill"
                        style={{
                            display: "flex",
                            alignItems: "center",
                            borderRadius: "10px",
                            overflow: "hidden"
                        }}
                    >
                        <button
                            type="button"
                            onClick={() => setZoom((z) => {
                                const next = Math.max(1, Number((z - 0.25).toFixed(2)));
                                if (next === 1) setPan({ x: 0, y: 0 });
                                return next;
                            })}
                            title="Diminuir zoom"
                            style={{ background: "none", border: "none", color: "#fff", padding: "5px 7px", cursor: "pointer", display: "flex" }}
                        >
                            <Icon name="zoomOut" size={13} />
                        </button>
                        <button
                            type="button"
                            onClick={resetZoom}
                            title="Resetar zoom (ou use o scroll do mouse)"
                            style={{ background: "none", border: "none", color: "#cbd5e1", fontSize: "11px", fontWeight: 600, padding: "0 4px", cursor: "pointer" }}
                        >
                            {Math.round(zoom * 100)}%
                        </button>
                        <button
                            type="button"
                            onClick={() => setZoom((z) => Math.min(4, Number((z + 0.25).toFixed(2))))}
                            title="Aumentar zoom"
                            style={{ background: "none", border: "none", color: "#fff", padding: "5px 7px", cursor: "pointer", display: "flex" }}
                        >
                            <Icon name="zoomIn" size={13} />
                        </button>
                    </div>

                    {showFocusButton && (
                        <button
                            type="button"
                            onClick={onToggleFocus}
                            className="ios-glass-pill"
                            style={{
                                background: isFocused ? "rgba(59, 130, 246, 0.85)" : undefined,
                                color: "#fff",
                                borderRadius: "10px",
                                padding: "5px 10px",
                                fontSize: "11px",
                                fontWeight: 600,
                                cursor: "pointer"
                            }}
                        >
                            {isFocused ? "Voltar à Grade" : "Focar"}
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={handlePictureInPicture}
                        title="Mini-janela flutuante (Picture-in-Picture)"
                        className="ios-glass-pill"
                        style={{
                            color: "#fff",
                            borderRadius: "10px",
                            padding: "5px 8px",
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center"
                        }}
                    >
                        <Icon name="pip" size={14} />
                    </button>

                    <button
                        type="button"
                        onClick={handleTileFullscreen}
                        title="Tela cheia"
                        className="ios-glass-pill"
                        style={{
                            color: "#fff",
                            borderRadius: "10px",
                            padding: "5px 8px",
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center"
                        }}
                    >
                        <Icon name="expand" size={14} />
                    </button>
                </div>
            )}
        </div>
    );
}

function StreamViewer({
                          canShare,
                          isSharing,
                          isSuper,
                          onStart,
                          onSwitchSource,
                          selectedPreset,
                          onPresetChange,
                          laserStrokes,
                          onPublishLaserStroke,
                          reactions,
                          onSendReaction,
                          onNotify
                      }: {
    canShare: boolean;
    isSharing: boolean;
    isSuper: boolean;
    onStart: () => void;
    onSwitchSource: () => void;
    selectedPreset: string;
    onPresetChange: (preset: string) => void;
    laserStrokes: LaserStroke[];
    onPublishLaserStroke: (trackSid: string, points: { x: number; y: number }[]) => void;
    reactions: FloatingReaction[];
    onSendReaction: (emoji: string) => void;
    onNotify: (msg: string) => void;
}) {
    const screenVideoTracks = useTracks([{ source: Track.Source.ScreenShare, withPlaceholder: false }]);
    const screenAudioTracks = useTracks([{ source: Track.Source.ScreenShareAudio, withPlaceholder: false }]);
    const [focusedIdentity, setFocusedIdentity] = useState<string | null>(null);

    useEffect(() => {
        if (focusedIdentity && !screenVideoTracks.some((t) => t.participant.identity === focusedIdentity)) {
            setFocusedIdentity(null);
        }
    }, [screenVideoTracks, focusedIdentity]);

    function getAudioForParticipant(identity: string): TrackReference | undefined {
        return screenAudioTracks.find((t) => t.participant.identity === identity);
    }

    if (screenVideoTracks.length === 0) {
        return (
            <div className="empty-state">
                <div className="empty-visual">
                    <span className="signal signal--one" />
                    <span className="signal signal--two" />
                    <span className="empty-icon"><Icon name="monitor" size={46} /></span>
                </div>
                <h2>
                    {canShare
                        ? (isSuper ? "Nenhuma tela sendo compartilhada ainda" : "Sua tela ainda não está sendo compartilhada")
                        : "Aguardando o anfitrião"}
                </h2>
                <p>
                    {canShare
                        ? "Clique em “Compartilhar Tela” para transmitir em 1080p."
                        : "A transmissão aparecerá aqui assim que o anfitrião compartilhar a tela."}
                </p>
                {canShare && (
                    <Button onClick={onStart}>
                        <Icon name="radio" size={18} /> Iniciar agora
                    </Button>
                )}
            </div>
        );
    }

    const focusedTrack = focusedIdentity
        ? screenVideoTracks.find((t) => t.participant.identity === focusedIdentity)
        : null;
    const otherTracks = focusedTrack
        ? screenVideoTracks.filter((t) => t.participant.identity !== focusedIdentity)
        : [];

    return (
        <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", position: "relative" }}>
            <div className="live-tag ios-glass-pill" style={{ zIndex: 10 }}>
                <i /> {screenVideoTracks.length === 1 ? "1 Transmissão ao vivo" : `${screenVideoTracks.length} Transmissões simultâneas`}
            </div>

            <div style={{ position: "absolute", inset: 0, pointerEvents: "none", overflow: "hidden", zIndex: 25 }}>
                {reactions.map((r) => (
                    <div
                        key={r.id}
                        className="floating-reaction"
                        style={{
                            position: "absolute",
                            bottom: "62px",
                            left: `${r.leftPercent}%`,
                            display: "flex",
                            flexDirection: "column",
                            alignItems: "center",
                            gap: "2px"
                        }}
                    >
                        <span style={{ fontSize: "28px", filter: "drop-shadow(0 4px 10px rgba(0,0,0,0.5))" }}>{r.emoji}</span>
                        <span style={{
                            fontSize: "10px",
                            fontWeight: 600,
                            color: "#fff",
                            background: "rgba(15, 23, 42, 0.72)",
                            padding: "1px 6px",
                            borderRadius: "999px"
                        }}>
                            {r.sender}
                        </span>
                    </div>
                ))}
            </div>

            {focusedTrack ? (
                <div style={{
                    display: "flex",
                    gap: "12px",
                    width: "100%",
                    height: "100%",
                    padding: "12px",
                    paddingBottom: "56px"
                }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                        <StreamTile
                            trackRef={focusedTrack}
                            audioTrackRef={getAudioForParticipant(focusedTrack.participant.identity)}
                            isFocused={true}
                            showFocusButton={screenVideoTracks.length > 1}
                            onToggleFocus={() => setFocusedIdentity(null)}
                            laserStrokes={laserStrokes}
                            onPublishLaserStroke={onPublishLaserStroke}
                            onNotify={onNotify}
                        />
                    </div>

                    {otherTracks.length > 0 && (
                        <div style={{
                            width: "230px",
                            display: "flex",
                            flexDirection: "column",
                            gap: "10px",
                            overflowY: "auto"
                        }}>
                            <span style={{ fontSize: "11px", color: "#94a3b8", fontWeight: 600, textTransform: "uppercase" }}>
                                Outras telas ({otherTracks.length})
                            </span>
                            {otherTracks.map((track) => (
                                <StreamTile
                                    key={track.publication.trackSid}
                                    trackRef={track}
                                    audioTrackRef={getAudioForParticipant(track.participant.identity)}
                                    isFocused={false}
                                    isThumbnail={true}
                                    showFocusButton={false}
                                    onToggleFocus={() => setFocusedIdentity(track.participant.identity)}
                                    laserStrokes={laserStrokes}
                                    onPublishLaserStroke={onPublishLaserStroke}
                                    onNotify={onNotify}
                                />
                            ))}
                        </div>
                    )}
                </div>
            ) : (
                <div style={{
                    display: "grid",
                    gridTemplateColumns: screenVideoTracks.length === 1 ? "1fr" : "repeat(auto-fit, minmax(360px, 1fr))",
                    gap: "12px",
                    width: "100%",
                    height: "100%",
                    padding: screenVideoTracks.length > 1 ? "12px" : "0",
                    paddingBottom: "56px"
                }}>
                    {screenVideoTracks.map((track) => (
                        <StreamTile
                            key={track.publication.trackSid}
                            trackRef={track}
                            audioTrackRef={getAudioForParticipant(track.participant.identity)}
                            isFocused={false}
                            showFocusButton={screenVideoTracks.length > 1}
                            onToggleFocus={() => setFocusedIdentity(track.participant.identity)}
                            laserStrokes={laserStrokes}
                            onPublishLaserStroke={onPublishLaserStroke}
                            onNotify={onNotify}
                        />
                    ))}
                </div>
            )}

            <div
                className="viewer-controls ios-glass-pill"
                style={{
                    display: "flex",
                    gap: "10px",
                    alignItems: "center",
                    zIndex: 10,
                    borderRadius: "14px",
                    padding: "6px 12px"
                }}
            >
                <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                    {REACTION_EMOJIS.map((emoji) => (
                        <button
                            key={emoji}
                            type="button"
                            onClick={() => onSendReaction(emoji)}
                            title={`Reagir com ${emoji}`}
                            style={{
                                background: "rgba(255,255,255,0.06)",
                                border: "1px solid rgba(255,255,255,0.1)",
                                borderRadius: "8px",
                                padding: "3px 6px",
                                fontSize: "14px",
                                cursor: "pointer",
                                transition: "transform 0.15s"
                            }}
                        >
                            {emoji}
                        </button>
                    ))}
                </div>

                {canShare && isSharing && (
                    <button
                        type="button"
                        onClick={onSwitchSource}
                        title="Trocar janela ou monitor sem encerrar"
                        style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "5px",
                            background: "rgba(59, 130, 246, 0.18)",
                            border: "1px solid rgba(59, 130, 246, 0.38)",
                            color: "#93c5fd",
                            borderRadius: "8px",
                            padding: "4px 9px",
                            fontSize: "12px",
                            fontWeight: 600,
                            cursor: "pointer"
                        }}
                    >
                        <Icon name="refresh" size={13} /> Trocar Tela
                    </button>
                )}

                {canShare && (
                    <div style={{ display: "flex", alignItems: "center", gap: "6px", borderLeft: "1px solid rgba(255,255,255,0.14)", paddingLeft: "8px" }}>
                        <Icon name="settings" size={15} />
                        <select
                            value={selectedPreset}
                            onChange={(e) => onPresetChange(e.target.value)}
                            title="Qualidade da sua transmissão"
                            style={{
                                background: "rgba(255,255,255,0.1)",
                                color: "#fff",
                                border: "1px solid rgba(255,255,255,0.18)",
                                borderRadius: "8px",
                                padding: "4px 8px",
                                fontSize: "12px",
                                cursor: "pointer"
                            }}
                        >
                            <option value="1080p" style={{ color: "#000" }}>1080p · Full HD (Livre)</option>
                            <option value="720p" style={{ color: "#000" }}>720p · HD</option>
                            <option value="480p" style={{ color: "#000" }}>480p · Fluida</option>
                        </select>
                    </div>
                )}
            </div>
        </div>
    );
}

function RoomContent({ roomId, isHost, isSuper }: { roomId: string; isHost: boolean; isSuper: boolean }) {
    const room = useRoomContext();
    const { localParticipant } = useLocalParticipant();
    const screenShareTracks = useTracks([{ source: Track.Source.ScreenShare, withPlaceholder: false }]);
    const participants = useParticipants();

    const [selectedPreset, setSelectedPreset] = useState<string>("1080p");
    const [showParticipants, setShowParticipants] = useState<boolean>(false);
    const [showChat, setShowChat] = useState<boolean>(false);
    const [unreadCount, setUnreadCount] = useState<number>(0);
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [laserStrokes, setLaserStrokes] = useState<LaserStroke[]>([]);
    const [reactions, setReactions] = useState<FloatingReaction[]>([]);
    const [showDonateModal, setShowDonateModal] = useState<boolean>(false);
    const [cinemaMode, setCinemaMode] = useState<boolean>(false);

    const [isLocked, setIsLocked] = useState<boolean>(false);
    const [togglingLock, setTogglingLock] = useState<boolean>(false);
    const [kickingIdentity, setKickingIdentity] = useState<string | null>(null);
    const [toastBanner, setToastBanner] = useState<string>("");

    const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
    const soundEnabledRef = useRef<boolean>(true);
    soundEnabledRef.current = soundEnabled;

    const lastChatSentAtRef = useRef<number>(0);
    const lastLaserSentAtRef = useRef<number>(0);
    const lastReactionSentAtRef = useRef<number>(0);

    const showToast = useCallback((msg: string) => {
        setToastBanner(msg);
        window.setTimeout(() => {
            setToastBanner((curr) => (curr === msg ? "" : curr));
        }, 3200);
    }, []);

    const spawnReaction = useCallback((emoji: string, sender: string) => {
        const id = `${Date.now()}-${Math.random()}`;
        const leftPercent = 18 + Math.floor(Math.random() * 64);
        setReactions((prev) => [...prev.slice(-24), { id, emoji, sender, leftPercent }]);
        window.setTimeout(() => {
            setReactions((prev) => prev.filter((item) => item.id !== id));
        }, 2700);
    }, []);

    const canShare = isHost || isSuper;
    const isSharing = screenShareTracks.some(t => t.participant.identity === localParticipant.identity);

    useEffect(() => {
        const keepAlive = window.setInterval(() => {
            fetch(`${API_BASE_URL}/ping`).catch(() => {});
        }, 10 * 60 * 1000);

        return () => window.clearInterval(keepAlive);
    }, []);

    useEffect(() => {
        function onParticipantConnected(participant: RemoteParticipant) {
            const pName = (participant.name || participant.identity.split("-")[0]).slice(0, MAX_NAME_LENGTH);
            if (soundEnabledRef.current) playUiTone("join");
            showToast(`${pName} entrou na sala`);
        }

        function onParticipantDisconnected(participant: RemoteParticipant) {
            const pName = (participant.name || participant.identity.split("-")[0]).slice(0, MAX_NAME_LENGTH);
            if (soundEnabledRef.current) playUiTone("leave");
            showToast(`${pName} saiu da sala`);
        }

        function onDisconnected() {
            if (!isHost) {
                sanitizeRoomSession(roomId);
                alert("Você foi desconectado ou removido pelo anfitrião.");
                navigate("/");
            }
        }

        room.on(RoomEvent.ParticipantConnected, onParticipantConnected);
        room.on(RoomEvent.ParticipantDisconnected, onParticipantDisconnected);
        room.on(RoomEvent.Disconnected, onDisconnected);

        return () => {
            room.off(RoomEvent.ParticipantConnected, onParticipantConnected);
            room.off(RoomEvent.ParticipantDisconnected, onParticipantDisconnected);
            room.off(RoomEvent.Disconnected, onDisconnected);
        };
    }, [room, isHost, roomId, showToast]);

    useEffect(() => {
        const decoder = new TextDecoder();

        function handleDataReceived(payload: Uint8Array, participant?: { name?: string; identity: string }) {
            if (payload.byteLength > 16_384) return;
            try {
                const parsed = JSON.parse(decoder.decode(payload));
                const senderName = (participant?.name || participant?.identity.split("-")[0] || "Participante").slice(0, MAX_NAME_LENGTH);

                if (parsed.type === "CHAT" && typeof parsed.text === "string") {
                    const cleanText = parsed.text.trim().slice(0, MAX_CHAT_LENGTH);
                    if (!cleanText) return;

                    setMessages((prev) => [
                        ...prev.slice(-199),
                        {
                            id: typeof parsed.id === "string" ? parsed.id.slice(0, 64) : `${Date.now()}-${Math.random()}`,
                            sender: senderName,
                            text: cleanText,
                            timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
                            isLocal: false
                        }
                    ]);
                    setUnreadCount((c) => c + 1);
                    if (soundEnabledRef.current) playUiTone("message");
                } else if (
                    parsed.type === "REACTION" &&
                    typeof parsed.emoji === "string" &&
                    (REACTION_EMOJIS as readonly string[]).includes(parsed.emoji)
                ) {
                    spawnReaction(parsed.emoji, senderName);
                } else if (
                    parsed.type === "LASER" &&
                    typeof parsed.trackSid === "string" &&
                    Array.isArray(parsed.points)
                ) {
                    const safePoints = parsed.points
                        .slice(0, MAX_LASER_POINTS)
                        .filter((pt: unknown): pt is { x: number; y: number } =>
                            typeof pt === "object" &&
                            pt !== null &&
                            typeof (pt as { x: unknown }).x === "number" &&
                            typeof (pt as { y: unknown }).y === "number" &&
                            (pt as { x: number }).x >= 0 &&
                            (pt as { x: number }).x <= 1 &&
                            (pt as { y: number }).y >= 0 &&
                            (pt as { y: number }).y <= 1
                        );

                    if (safePoints.length > 1) {
                        setLaserStrokes((prev) => [
                            ...prev.slice(-40),
                            {
                                id: typeof parsed.id === "string" ? parsed.id.slice(0, 64) : `${Date.now()}-${Math.random()}`,
                                trackSid: parsed.trackSid.slice(0, 64),
                                color: "#38bdf8",
                                points: safePoints,
                                createdAt: Date.now()
                            }
                        ]);
                    }
                }
            } catch {
                // Ignora pacotes malformados
            }
        }

        room.on(RoomEvent.DataReceived, handleDataReceived);
        return () => {
            room.off(RoomEvent.DataReceived, handleDataReceived);
        };
    }, [room, spawnReaction]);

    useEffect(() => {
        if (laserStrokes.length === 0) return;
        const timer = window.setInterval(() => {
            const cutoff = Date.now() - 3000;
            setLaserStrokes((prev) => prev.filter((s) => s.createdAt > cutoff));
        }, 400);
        return () => window.clearInterval(timer);
    }, [laserStrokes.length]);

    async function handleToggleLock() {
        if (!isHost || togglingLock) return;
        const secret = sessionStorage.getItem(`lk_secret_${roomId}`) || "";
        const nextLocked = !isLocked;
        setTogglingLock(true);

        try {
            const res = await fetch(`${API_BASE_URL}/${roomId}/lock?locked=${nextLocked}`, {
                method: "POST",
                headers: { "X-Host-Secret": secret }
            });
            if (res.ok) {
                setIsLocked(nextLocked);
                showToast(nextLocked ? "Sala trancada para novos convidados." : "Sala destrancada.");
            } else {
                showToast("Não foi possível alterar o bloqueio da sala.");
            }
        } catch {
            showToast("Erro de conexão ao alterar o bloqueio.");
        } finally {
            setTogglingLock(false);
        }
    }

    async function handleKickParticipant(identity: string, displayName: string) {
        if (!isHost || kickingIdentity) return;
        const secret = sessionStorage.getItem(`lk_secret_${roomId}`) || "";
        setKickingIdentity(identity);

        try {
            const res = await fetch(`${API_BASE_URL}/${roomId}/kick/${encodeURIComponent(identity)}`, {
                method: "POST",
                headers: { "X-Host-Secret": secret }
            });
            if (res.ok) {
                showToast(`${displayName} foi removido da sala.`);
            } else {
                showToast(`Não foi possível remover ${displayName}.`);
            }
        } catch {
            showToast("Erro de conexão ao remover participante.");
        } finally {
            setKickingIdentity(null);
        }
    }

    async function handleSendMessage(text: string) {
        const now = Date.now();
        if (now - lastChatSentAtRef.current < 600) return;
        lastChatSentAtRef.current = now;

        const cleanText = text.trim().slice(0, MAX_CHAT_LENGTH);
        if (!cleanText) return;

        const id = `${now}-${Math.random()}`;
        const timestamp = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

        setMessages((prev) => [
            ...prev.slice(-199),
            {
                id,
                sender: (localParticipant.name || "Você").slice(0, MAX_NAME_LENGTH),
                text: cleanText,
                timestamp,
                isLocal: true
            }
        ]);

        const encoder = new TextEncoder();
        const data = encoder.encode(JSON.stringify({ type: "CHAT", id, text: cleanText }));
        await localParticipant.publishData(data, { reliable: true });
    }

    async function handleSendReaction(emoji: string) {
        const now = Date.now();
        if (now - lastReactionSentAtRef.current < 450) return;
        lastReactionSentAtRef.current = now;

        spawnReaction(emoji, (localParticipant.name || "Você").slice(0, MAX_NAME_LENGTH));
        const encoder = new TextEncoder();
        const data = encoder.encode(JSON.stringify({ type: "REACTION", emoji }));
        await localParticipant.publishData(data, { reliable: false });
    }

    async function handlePublishLaserStroke(trackSid: string, points: { x: number; y: number }[]) {
        const now = Date.now();
        if (now - lastLaserSentAtRef.current < 250) return;
        lastLaserSentAtRef.current = now;

        const safePoints = points.slice(0, MAX_LASER_POINTS);
        const id = `${now}-${Math.random()}`;
        setLaserStrokes((prev) => [
            ...prev.slice(-40),
            { id, trackSid, color: "#f43f5e", points: safePoints, createdAt: now }
        ]);

        const encoder = new TextEncoder();
        const data = encoder.encode(
            JSON.stringify({ type: "LASER", id, trackSid, points: safePoints })
        );
        await localParticipant.publishData(data, { reliable: false });
    }

    function getPresetResolution(presetName: string): VideoPreset {
        switch (presetName) {
            case "720p":
                return VideoPresets.h720;
            case "480p":
                return VideoPresets.h480;
            case "1080p":
            default:
                return VideoPresets.h1080;
        }
    }

    async function startScreenShare(presetName: string) {
        const resolution = getPresetResolution(presetName);
        try {
            await localParticipant.setScreenShareEnabled(true, {
                audio: {
                    echoCancellation: true,
                    noiseSuppression: true,
                    autoGainControl: false
                },
                resolution,
                windowAudio: "window"
            });
        } catch {
            try {
                await localParticipant.setScreenShareEnabled(true, {
                    audio: false,
                    resolution
                });
            } catch (e) {
                console.error("Permissão negada ou falha ao capturar tela:", e);
            }
        }
    }

    async function handleToggleShare() {
        if (!canShare) return;

        if (isSharing) {
            try {
                await localParticipant.setScreenShareEnabled(false);
            } catch (e) {
                console.error("Erro ao interromper compartilhamento:", e);
            }
        } else {
            await startScreenShare(selectedPreset);
        }
    }

    async function handleSwitchSource() {
        if (!canShare || !isSharing) return;
        try {
            await localParticipant.setScreenShareEnabled(false);
            await startScreenShare(selectedPreset);
        } catch (e) {
            console.error("Erro ao trocar janela/tela:", e);
        }
    }

    async function handlePresetChange(newPreset: string) {
        setSelectedPreset(newPreset);
        if (isSharing) {
            await handleSwitchSource();
        }
    }

    return (
        <>
            {!cinemaMode ? (
                <RoomHeader
                    roomId={roomId}
                    isHost={isHost}
                    isSuper={isSuper}
                    isLocked={isLocked}
                    togglingLock={togglingLock}
                    onToggleLock={handleToggleLock}
                    soundEnabled={soundEnabled}
                    onToggleSound={() => setSoundEnabled((prev) => !prev)}
                    cinemaMode={cinemaMode}
                    onToggleCinema={() => setCinemaMode(true)}
                    canShare={canShare}
                    isSharing={isSharing}
                    onToggleShare={handleToggleShare}
                    onToggleParticipants={() => {
                        setShowParticipants((prev) => !prev);
                        setShowChat(false);
                    }}
                    participantCount={participants.length}
                    showParticipants={showParticipants}
                    onToggleChat={() => {
                        setShowChat((prev) => {
                            if (!prev) setUnreadCount(0);
                            return !prev;
                        });
                        setShowParticipants(false);
                    }}
                    unreadCount={unreadCount}
                    showChat={showChat}
                    onOpenDonate={() => setShowDonateModal(true)}
                />
            ) : (
                <button
                    type="button"
                    onClick={() => setCinemaMode(false)}
                    className="ios-glass-pill"
                    style={{
                        position: "fixed",
                        top: "12px",
                        left: "50%",
                        transform: "translateX(-50%)",
                        zIndex: 80,
                        padding: "6px 14px",
                        borderRadius: "999px",
                        color: "#f8fafc",
                        fontSize: "12px",
                        fontWeight: 600,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        gap: "6px"
                    }}
                >
                    <Icon name="cinema" size={14} /> Sair do Modo Cinema
                </button>
            )}

            {toastBanner && (
                <div
                    className="ios-glass-pill"
                    style={{
                        position: "fixed",
                        bottom: "22px",
                        right: "22px",
                        zIndex: 90,
                        color: "#f8fafc",
                        padding: "10px 16px",
                        borderRadius: "14px",
                        fontSize: "13px",
                        fontWeight: 500
                    }}
                >
                    {toastBanner}
                </div>
            )}

            <section className="room-main" style={cinemaMode ? { paddingTop: "46px" } : undefined}>
                {!cinemaMode && (
                    <div className="room-meta">
                        <div>
                            <span className="room-kicker">
                                {isSuper ? "Super Sala · Transmissão colaborativa" : isHost ? "Sua sala privada" : "Transmissão compartilhada"}
                            </span>
                            <h1>
                                {isSuper
                                    ? "Compartilhem suas telas juntos"
                                    : isHost ? "Pronto para apresentar?" : "Sala de transmissão"}
                            </h1>
                        </div>
                        <span className="connection connection--live"><i /> Conectado</span>
                    </div>
                )}

                <div style={{ display: "flex", gap: "20px", alignItems: "flex-start" }}>
                    <div className="player player--live" style={{ flex: 1, ...(cinemaMode ? { height: "calc(100vh - 76px)" } : {}) }}>
                        <StreamViewer
                            canShare={canShare}
                            isSharing={isSharing}
                            isSuper={isSuper}
                            onStart={handleToggleShare}
                            onSwitchSource={handleSwitchSource}
                            selectedPreset={selectedPreset}
                            onPresetChange={handlePresetChange}
                            laserStrokes={laserStrokes}
                            onPublishLaserStroke={handlePublishLaserStroke}
                            reactions={reactions}
                            onSendReaction={handleSendReaction}
                            onNotify={showToast}
                        />
                    </div>

                    {showParticipants && (
                        <ParticipantsPanel
                            onClose={() => setShowParticipants(false)}
                            isHost={isHost}
                            isSuper={isSuper}
                            onKickParticipant={handleKickParticipant}
                            kickingIdentity={kickingIdentity}
                        />
                    )}

                    {showChat && (
                        <ChatPanel
                            messages={messages}
                            onSendMessage={handleSendMessage}
                            onClose={() => setShowChat(false)}
                        />
                    )}
                </div>

                {!cinemaMode && (
                    <p className="security-note">
                        <Icon name="shield" size={15} /> Role o mouse sobre a tela para dar zoom (até 400%), reaja com emojis ao vivo ou grave a sessão localmente.
                    </p>
                )}
            </section>

            {showDonateModal && <DonateModal onClose={() => setShowDonateModal(false)} />}
        </>
    );
}

function InviteWelcomeScreen({
                                 roomId,
                                 isSuper,
                                 onJoined
                             }: {
    roomId: string;
    isSuper: boolean;
    onJoined: (token: string, resolvedMode: RoomMode) => void;
}) {
    const [guestName, setGuestName] = useState("");
    const [nameError, setNameError] = useState("");
    const [loading, setLoading] = useState(false);
    const [serverError, setServerError] = useState("");

    async function handleEnterRoom(event: FormEvent) {
        event.preventDefault();
        setNameError("");
        setServerError("");

        const trimmedName = guestName.trim().slice(0, MAX_NAME_LENGTH);
        if (!trimmedName) {
            setNameError("Digite seu nome ou apelido para entrar na sala.");
            return;
        }

        setLoading(true);

        try {
            const res = await fetch(`${API_BASE_URL}/${roomId}/join?guestName=${encodeURIComponent(trimmedName)}`);
            if (res.status === 423) {
                setServerError("Esta sala foi trancada pelo anfitrião e não está aceitando novos convidados.");
                setLoading(false);
                return;
            }
            if (!res.ok) {
                setServerError("Esta sala foi encerrada ou o link de convite é inválido.");
                setLoading(false);
                return;
            }

            const data = await res.json();
            const resolvedMode: RoomMode = data.mode === "SUPER" ? "SUPER" : "PRIVATE";

            sessionStorage.setItem(`lk_token_${roomId}`, data.token);
            sessionStorage.setItem(`lk_ishost_${roomId}`, "false");
            sessionStorage.setItem(`lk_mode_${roomId}`, resolvedMode);

            onJoined(data.token, resolvedMode);
        } catch {
            setServerError("Não foi possível conectar ao servidor. Tente novamente em instantes.");
        } finally {
            setLoading(false);
        }
    }

    return (
        <main className="landing relative overflow-hidden">
            <ShaderAnimation />
            <div className="ambient ambient--one" />
            <div className="ambient ambient--two" />

            <header className="landing-header relative z-10">
                <Brand isSuper={isSuper} />
                <Button kind="ghost" onClick={() => navigate("/")}>
                    Criar Minha Própria Sala
                </Button>
            </header>

            <section className="hero relative z-10" style={{ maxWidth: "860px", margin: "0 auto" }}>
                <div className="eyebrow">
                    <span /> Convite para transmissão ao vivo · Sala <strong>{roomId}</strong>
                </div>

                <h1 style={{ fontSize: "2.4rem", fontWeight: "bold", color: "#ffffff", textAlign: "center", lineHeight: 1.15 }}>
                    Bem-vindo ao <span style={{ color: "#3b82f6" }}>GB Screen</span>
                </h1>

                <p className="hero-copy" style={{ maxWidth: "560px" }}>
                    {isSuper
                        ? "Você foi convidado para uma Super Sala! Todos podem compartilhar suas telas em Full HD 1080p ao mesmo tempo."
                        : "Você recebeu um convite para assistir a uma transmissão de tela privada em Full HD 1080p sem instalar nada."}
                </p>

                <div style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
                    gap: "20px",
                    width: "100%",
                    marginTop: "12px",
                    alignItems: "stretch"
                }}>
                    <div className="create-card ios-glass" style={{ margin: 0, display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
                        <form onSubmit={handleEnterRoom}>
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "12px" }}>
                                <span style={{ fontSize: "12px", fontWeight: 700, color: "#60a5fa", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                                    Entrar na Sala
                                </span>
                                <span style={{
                                    fontSize: "11px",
                                    padding: "3px 8px",
                                    borderRadius: "8px",
                                    background: "rgba(255,255,255,0.08)",
                                    color: "#cbd5e1",
                                    fontFamily: "monospace"
                                }}>
                                    #{roomId}
                                </span>
                            </div>

                            <label htmlFor="guest-name-input">
                                Digite seu nome <span style={{ color: "#ef4444" }}>*</span>
                            </label>
                            <input
                                id="guest-name-input"
                                autoFocus
                                autoComplete="off"
                                maxLength={MAX_NAME_LENGTH}
                                className="text-input"
                                placeholder="Ex.: Gabriel, Lucas..."
                                value={guestName}
                                onChange={(e) => {
                                    setGuestName(e.target.value);
                                    if (e.target.value.trim()) setNameError("");
                                }}
                                disabled={loading}
                            />
                            {nameError && (
                                <span className="join-error" style={{ color: "#ef4444", display: "block", marginTop: "6px" }}>
                                    {nameError}
                                </span>
                            )}
                            {serverError && (
                                <span className="join-error" style={{ color: "#ef4444", display: "block", marginTop: "6px" }}>
                                    {serverError}
                                </span>
                            )}

                            <div style={{ marginTop: "16px" }}>
                                <GlowBorderButton type="submit" disabled={loading} style={{ width: "100%", minHeight: "48px" }}>
                                    <span style={{ display: "flex", alignItems: "center", gap: "8px", justifyContent: "center", width: "100%", color: "#ffffff", fontWeight: 600 }}>
                                        {loading ? "Conectando à sala..." : <>Entrar na Transmissão <Icon name="arrow" size={18} /></>}
                                    </span>
                                </GlowBorderButton>
                            </div>
                        </form>

                        <p className="form-note" style={{ marginTop: "14px" }}>
                            <Icon name="shield" size={14} /> Seu nome será exibido para os outros participantes da sala.
                        </p>
                    </div>

                    <div className="create-card ios-glass" style={{
                        margin: 0,
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        justifyContent: "center",
                        textAlign: "center"
                    }}>
                        <div style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "6px",
                            fontSize: "12px",
                            fontWeight: 700,
                            color: "#f87171",
                            background: "rgba(239, 68, 68, 0.14)",
                            border: "1px solid rgba(239, 68, 68, 0.28)",
                            padding: "4px 10px",
                            borderRadius: "999px",
                            marginBottom: "10px"
                        }}>
                            <Icon name="heart" size={14} /> Apoie o Projeto
                        </div>

                        <p style={{ fontSize: "12.5px", color: "#94a3b8", margin: "0 0 12px", lineHeight: 1.45 }}>
                            O GB Screen é gratuito e livre de paywalls. Contribua via PIX para ajudar a manter os servidores no ar!
                        </p>

                        <PixSupportBox qrSize={132} />
                    </div>
                </div>
            </section>

            <footer className="landing-footer relative z-10">
                GB Screen <span>•</span> Compartilhamento simples. Colaboração instantânea.
            </footer>
        </main>
    );
}

function Room() {
    const roomId = window.location.pathname.split("/")[2] || "";
    const [token, setToken] = useState<string | null>(() => sessionStorage.getItem(`lk_token_${roomId}`));
    const [mode, setMode] = useState<RoomMode>(() =>
        sessionStorage.getItem(`lk_mode_${roomId}`) === "SUPER" || roomId.startsWith("s-") ? "SUPER" : "PRIVATE"
    );

    const isHost = sessionStorage.getItem(`lk_ishost_${roomId}`) === "true";

    if (!token) {
        return (
            <InviteWelcomeScreen
                roomId={roomId}
                isSuper={roomId.startsWith("s-")}
                onJoined={(newToken, resolvedMode) => {
                    setMode(resolvedMode);
                    setToken(newToken);
                }}
            />
        );
    }

    return (
        <LiveKitRoom
            video={false}
            audio={false}
            token={token}
            serverUrl={LIVEKIT_URL}
            data-lk-theme="default"
            className="room-page"
        >
            <RoomContent roomId={roomId} isHost={isHost} isSuper={mode === "SUPER"} />
        </LiveKitRoom>
    );
}

export default function App() {
    const [path, setPath] = useState(window.location.pathname);

    useEffect(() => {
        const updatePath = () => setPath(window.location.pathname);
        window.addEventListener("popstate", updatePath);
        return () => window.removeEventListener("popstate", updatePath);
    }, []);

    return path.startsWith("/room/") ? <Room /> : <Landing />;
}