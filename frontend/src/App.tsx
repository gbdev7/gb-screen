import { FormEvent, ReactNode, useEffect, useState } from "react";
import {
    LiveKitRoom,
    VideoTrack,
    RoomAudioRenderer,
    useTracks,
    useLocalParticipant,
    useParticipants,
    TrackReference
} from "@livekit/components-react";
import { Track, VideoPreset, VideoPresets } from "livekit-client";

import { TextShimmer } from "./components/ui/be-ui-text-animation";
import { GlowBorderButton } from "./components/ui/glow-border-button";
import { ShaderAnimation } from "./components/ui/neno-shader";
import pixQrImg from "./assets/pix.png";

const LIVEKIT_URL = import.meta.env.VITE_LIVEKIT_URL || "wss://gb-screen-2ey4imqq.livekit.cloud";

const RAW_API_URL = import.meta.env.VITE_API_URL || "https://gb-screen.onrender.com";
const API_BASE_URL = RAW_API_URL.endsWith("/api/rooms")
    ? RAW_API_URL
    : `${RAW_API_URL.replace(/\/$/, "")}/api/rooms`;

type RoomMode = "PRIVATE" | "SUPER";

type IconName =
    | "arrow"
    | "check"
    | "copy"
    | "expand"
    | "github"
    | "heart"
    | "link"
    | "monitor"
    | "radio"
    | "settings"
    | "shield"
    | "spark"
    | "users"
    | "volumeHigh"
    | "volumeMute"
    | "x";

function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
    const paths: Record<IconName, ReactNode> = {
        arrow: <><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></>,
        check: <path d="m5 12 4 4L19 6" />,
        copy: <><rect width="13" height="13" x="9" y="9" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></>,
        expand: <><path d="M8 3H5a2 2 0 0 0-2 2v3" /><path d="M16 3h3a2 2 0 0 1 2 2v3" /><path d="M8 21H5a2 2 0 0 1-2-2v-3" /><path d="M16 21h3a2 2 0 0 0 2-2v-3" /></>,
        github: <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3.3-.4 6.8-1.6 6.8-7A5.4 5.4 0 0 0 19.4 4 5 5 0 0 0 19.3.5S18.2.1 15 1.8a13.4 13.4 0 0 0-7 0C4.8.1 3.7.5 3.7.5A5 5 0 0 0 3.6 4a5.4 5.4 0 0 0-1.4 3.7c0 5.3 3.5 6.5 6.8 6.9a4.8 4.8 0 0 0-1 3.4v4" />,
        heart: <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />,
        link: <><path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1.1 1.1" /><path d="M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1.1-1.1" /></>,
        monitor: <><rect width="20" height="14" x="2" y="3" rx="2" /><path d="M8 21h8M12 17v4" /></>,
        radio: <><circle cx="12" cy="12" r="2" /><path d="M16.2 7.8a6 6 0 0 1 0 8.4M7.8 16.2a6 6 0 0 1 0-8.4" /><path d="M19.1 4.9a10 10 0 0 1 0 14.2M4.9 19.1a10 10 0 0 1 0-14.2" /></>,
        settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1Z" /></>,
        shield: <><path d="M20 13c0 5-3.5 7.5-8 9-4.5-1.5-8-4-8-9V5l8-3 8 3Z" /><path d="m9 12 2 2 4-4" /></>,
        spark: <path d="m13 2-2 7H4l6 4-2 9 9-11h-7l3-9Z" />,
        users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></>,
        volumeHigh: <><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" /><path d="M15.54 8.46a5 5 0 0 1 0 7.07" /><path d="M19.07 4.93a10 10 0 0 1 0 14.14" /></>,
        volumeMute: <><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" /><line x1="23" y1="9" x2="17" y2="15" /><line x1="17" y1="9" x2="23" y2="15" /></>,
        x: <><path d="m18 6-12 12M6 6l12 12" /></>,
    };

    return (
        <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            {paths[name]}
        </svg>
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
                       placeholder = "Seu Nome ou Apelido"
                   }: {
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
}) {
    return (
        <input
            aria-label="Seu nome ou apelido"
            autoComplete="name"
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
                    borderRadius: "6px",
                    background: "linear-gradient(135deg, rgba(59,130,246,0.25), rgba(139,92,246,0.25))",
                    color: "#93c5fd",
                    border: "1px solid rgba(96,165,250,0.4)",
                    letterSpacing: "0.03em"
                }}>
                    ⚡ SUPER SALA
                </span>
            )}
        </div>
    );
}

function DonateModal({ onClose }: { onClose: () => void }) {
    // Matriz exata do seu QR Code (29x29)
    const qrRows = [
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

    return (
        <div style={{
            position: "fixed",
            inset: 0,
            zIndex: 100,
            background: "rgba(0, 0, 0, 0.75)",
            backdropFilter: "blur(6px)",
            display: "grid",
            placeItems: "center",
            padding: "20px"
        }}>
            <div style={{
                background: "#0d1420",
                border: "1px solid #253247",
                borderRadius: "20px",
                padding: "24px",
                maxWidth: "380px",
                width: "100%",
                textAlign: "center",
                boxShadow: "0 25px 60px rgba(0,0,0,0.5)",
                position: "relative"
            }}>
                <button
                    onClick={onClose}
                    style={{
                        position: "absolute",
                        top: "16px",
                        right: "16px",
                        background: "none",
                        border: "none",
                        color: "#94a3b8",
                        cursor: "pointer"
                    }}
                >
                    <Icon name="x" size={20} />
                </button>

                <div style={{
                    width: "48px",
                    height: "48px",
                    borderRadius: "14px",
                    background: "rgba(239, 68, 68, 0.12)",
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

                <div style={{
                    background: "#ffffff",
                    padding: "16px",
                    borderRadius: "14px",
                    display: "inline-block",
                    boxShadow: "0 8px 25px rgba(0,0,0,0.3)",
                    marginBottom: "16px"
                }}>
                    <svg
                        width="180"
                        height="180"
                        viewBox="0 0 29 29"
                        shapeRendering="crispEdges"
                        style={{ display: "block" }}
                    >
                        <rect width="29" height="29" fill="#ffffff" />
                        {qrRows.map((row, y) =>
                            row.split("").map((cell, x) =>
                                cell === "1" ? (
                                    <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="#000000" />
                                ) : null
                            )
                        )}
                    </svg>
                </div>

                <p style={{ fontSize: "11px", color: "#64748b", margin: 0 }}>
                    Escaneie o QR Code acima pelo app do seu banco. Obrigado pelo apoio!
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

        if (!name.trim()) {
            setNameError("Por favor, digite seu nome antes de criar a sala.");
            return;
        }

        setLoading(true);

        try {
            const res = await fetch(API_BASE_URL, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ hostName: name.trim(), mode: roomMode }),
            });

            if (!res.ok) throw new Error("Falha ao criar sala no servidor.");

            const data = await res.json();
            sessionStorage.setItem(`lk_token_${data.roomId}`, data.token);
            sessionStorage.setItem(`lk_secret_${data.roomId}`, data.hostSecret);
            sessionStorage.setItem(`lk_ishost_${data.roomId}`, "true");
            sessionStorage.setItem(`lk_mode_${data.roomId}`, data.mode || roomMode);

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

        if (!name.trim()) {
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
            const res = await fetch(`${API_BASE_URL}/${normalizedCode}/join?guestName=${encodeURIComponent(name.trim())}`);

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
        { icon: "check", text: "Sem instalação" },
        { icon: "shield", text: "Link criptografado" },
        { icon: "spark", text: "Multitelas em tempo real" },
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

                <p className="hero-copy">Transmissão em tempo real de alta performance sem necessidade de instalação de software ou cadastro.</p>

                <div className="create-card">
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
                                        borderRadius: "10px",
                                        border: roomMode === "PRIVATE" ? "1.5px solid #3b82f6" : "1px solid rgba(255,255,255,0.12)",
                                        background: roomMode === "PRIVATE" ? "rgba(59, 130, 246, 0.16)" : "rgba(255,255,255,0.03)",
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
                                        borderRadius: "10px",
                                        border: roomMode === "SUPER" ? "1.5px solid #8b5cf6" : "1px solid rgba(255,255,255,0.12)",
                                        background: roomMode === "SUPER" ? "rgba(139, 92, 246, 0.18)" : "rgba(255,255,255,0.03)",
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
                                ? "Qualquer pessoa com o código poderá compartilhar a tela."
                                : "Sua sala é privada e expira automaticamente."}
                        </p>
                    </form>

                    <div className="form-divider"><span>ou entre em uma transmissão</span></div>

                    <form className="join-form" onSubmit={joinRoom}>
                        <label htmlFor="room-code">Código de transmissão</label>
                        <div className="join-row">
                            <input
                                id="room-code"
                                aria-label="Código de transmissão"
                                autoComplete="off"
                                className="text-input code-input"
                                onChange={(event) => {
                                    setRoomCode(event.target.value);
                                    setCodeError("");
                                }}
                                placeholder="Ex.: s-e9185203"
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
                        <div style={{ marginTop: "16px", width: "100%", background: "rgba(255,255,255,0.05)", borderRadius: "8px", padding: "10px 14px", border: "1px solid rgba(255,255,255,0.08)" }}>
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
                        canShare,
                        isSharing,
                        onToggleShare,
                        onToggleParticipants,
                        participantCount,
                        showParticipants,
                        onOpenDonate
                    }: {
    roomId: string;
    isHost: boolean;
    isSuper: boolean;
    canShare: boolean;
    isSharing: boolean;
    onToggleShare: () => void;
    onToggleParticipants: () => void;
    participantCount: number;
    showParticipants: boolean;
    onOpenDonate: () => void;
}) {
    const [copied, setCopied] = useState(false);

    async function copyCodeOnly() {
        await navigator.clipboard?.writeText(roomId);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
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
        sessionStorage.clear();
        navigate("/");
    }

    function leaveRoom() {
        sessionStorage.removeItem(`lk_token_${roomId}`);
        sessionStorage.removeItem(`lk_ishost_${roomId}`);
        sessionStorage.removeItem(`lk_mode_${roomId}`);
        navigate("/");
    }

    const roleLabel = isHost ? "Anfitrião" : isSuper ? "Participante" : "Espectador";

    return (
        <header className="room-header">
            <Brand role={roleLabel} isSuper={isSuper} />
            <button className="room-code" onClick={copyCodeOnly} aria-label="Copiar código da sala">
                <span className={copied ? "copied" : ""}><Icon name={copied ? "check" : "copy"} size={17} /></span>
                <span>Código: <strong>{roomId}</strong></span>
                <small>{copied ? "Copiado!" : "Copiar código"}</small>
            </button>

            <div className="header-actions">
                <Button kind="ghost" onClick={onOpenDonate} style={{ color: "#ef4444", borderColor: "rgba(239, 68, 68, 0.3)" }}>
                    <Icon name="heart" size={17} /> Apoiar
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
                               isSuper
                           }: {
    onClose: () => void;
    isHost: boolean;
    isSuper: boolean;
}) {
    const participants = useParticipants();
    const screenTracks = useTracks([{ source: Track.Source.ScreenShare, withPlaceholder: false }]);
    const sharingIdentities = new Set(screenTracks.map((t) => t.participant.identity));

    return (
        <aside style={{
            width: "280px",
            background: "#0d1420",
            border: "1px solid #253247",
            borderRadius: "18px",
            padding: "16px",
            display: "flex",
            flexDirection: "column",
            gap: "12px",
            boxShadow: "0 20px 50px rgba(0,0,0,0.4)"
        }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "1px solid #253247", paddingBottom: "10px" }}>
                <h3 style={{ margin: 0, fontSize: "15px", display: "flex", alignItems: "center", gap: "8px" }}>
                    <Icon name="users" size={18} /> Na Sala ({participants.length})
                </h3>
                <button onClick={onClose} style={{ background: "none", border: "none", color: "#94a3b8", cursor: "pointer" }}>
                    <Icon name="x" size={18} />
                </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "8px", maxHeight: "400px", overflowY: "auto" }}>
                {participants.map((p) => {
                    const isParticipantHost = p.isLocal
                        ? currentUserIsHost
                        : (!isSuper && p.permissions?.canPublish === true);
                    const isParticipantSharing = sharingIdentities.has(p.identity);

                    return (
                        <div key={p.sid} style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            padding: "8px 12px",
                            background: "rgba(255,255,255,0.04)",
                            borderRadius: "8px",
                            border: "1px solid rgba(255,255,255,0.06)"
                        }}>
                            <div style={{ display: "flex", flexDirection: "column", gap: "2px" }}>
                                <span style={{ fontSize: "13px", fontWeight: 500, color: "#f8fafc" }}>
                                    {p.name || p.identity.split("-")[0]} {p.isLocal ? "(Você)" : ""}
                                </span>
                                {isParticipantSharing && (
                                    <span style={{ fontSize: "10px", color: "#34d399", fontWeight: 600 }}>
                                        ● Transmitindo tela
                                    </span>
                                )}
                            </div>

                            <span style={{
                                fontSize: "10px",
                                background: isParticipantHost ? "rgba(59, 130, 246, 0.2)" : "rgba(148, 163, 184, 0.12)",
                                color: isParticipantHost ? "#60a5fa" : "#94a3b8",
                                border: isParticipantHost ? "1px solid rgba(59, 130, 246, 0.3)" : "1px solid rgba(148, 163, 184, 0.2)",
                                padding: "2px 8px",
                                borderRadius: "4px",
                                fontWeight: 600
                            }}>
                                {isParticipantHost ? "Anfitrião" : isSuper ? "Membro" : "Convidado"}
                            </span>
                        </div>
                    );
                })}
            </div>
        </aside>
    );
}

function StreamTile({
                        trackRef,
                        isFocused,
                        isThumbnail,
                        onToggleFocus,
                        showFocusButton
                    }: {
    trackRef: TrackReference;
    isFocused: boolean;
    isThumbnail?: boolean;
    onToggleFocus: () => void;
    showFocusButton: boolean;
}) {
    const publisherName = trackRef.participant.name || trackRef.participant.identity.split("-")[0];
    const isLocal = trackRef.participant.isLocal;

    function handleTileFullscreen(e: React.MouseEvent<HTMLButtonElement>) {
        const container = e.currentTarget.closest(".stream-tile");
        if (document.fullscreenElement) {
            document.exitFullscreen();
        } else {
            container?.requestFullscreen();
        }
    }

    return (
        <div
            className="stream-tile"
            onClick={isThumbnail ? onToggleFocus : undefined}
            style={{
                position: "relative",
                width: "100%",
                height: isThumbnail ? "130px" : "100%",
                minHeight: isThumbnail ? "130px" : "260px",
                background: "#05080f",
                borderRadius: "12px",
                overflow: "hidden",
                border: isFocused ? "2px solid #3b82f6" : "1px solid rgba(255,255,255,0.1)",
                cursor: isThumbnail ? "pointer" : "default",
                display: "flex",
                alignItems: "center",
                justifyContent: "center"
            }}
        >
            <VideoTrack
                trackRef={trackRef}
                className="livekit-video-track"
                style={{ width: "100%", height: "100%", objectFit: "contain" }}
            />

            <div style={{
                position: "absolute",
                bottom: "10px",
                left: "10px",
                background: "rgba(9, 13, 22, 0.82)",
                backdropFilter: "blur(6px)",
                border: "1px solid rgba(255,255,255,0.12)",
                padding: "4px 10px",
                borderRadius: "8px",
                fontSize: "12px",
                fontWeight: 600,
                color: "#f8fafc",
                display: "flex",
                alignItems: "center",
                gap: "6px",
                zIndex: 5
            }}>
                <span style={{
                    width: "7px",
                    height: "7px",
                    borderRadius: "50%",
                    background: "#ef4444",
                    display: "inline-block"
                }} />
                {publisherName} {isLocal ? "(Sua tela)" : ""}
            </div>

            {!isThumbnail && (
                <div style={{
                    position: "absolute",
                    top: "10px",
                    right: "10px",
                    display: "flex",
                    gap: "6px",
                    zIndex: 5
                }}>
                    {showFocusButton && (
                        <button
                            type="button"
                            onClick={onToggleFocus}
                            style={{
                                background: isFocused ? "#3b82f6" : "rgba(9, 13, 22, 0.82)",
                                color: "#fff",
                                border: "1px solid rgba(255,255,255,0.18)",
                                borderRadius: "8px",
                                padding: "5px 10px",
                                fontSize: "11px",
                                fontWeight: 600,
                                cursor: "pointer"
                            }}
                        >
                            {isFocused ? "Voltar à Grade" : "Focar Tela"}
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={handleTileFullscreen}
                        title="Tela cheia"
                        style={{
                            background: "rgba(9, 13, 22, 0.82)",
                            color: "#fff",
                            border: "1px solid rgba(255,255,255,0.18)",
                            borderRadius: "8px",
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
                          isSuper,
                          onStart,
                          selectedPreset,
                          onPresetChange
                      }: {
    canShare: boolean;
    isSuper: boolean;
    onStart: () => void;
    selectedPreset: string;
    onPresetChange: (preset: string) => void;
}) {
    const tracks = useTracks([{ source: Track.Source.ScreenShare, withPlaceholder: false }]);
    const [volume, setVolume] = useState<number>(1);
    const [isMuted, setIsMuted] = useState<boolean>(false);
    const [focusedIdentity, setFocusedIdentity] = useState<string | null>(null);

    useEffect(() => {
        const mediaElements = document.querySelectorAll("video, audio");
        mediaElements.forEach((el) => {
            if (el instanceof HTMLMediaElement) {
                el.volume = isMuted ? 0 : volume;
            }
        });
    }, [volume, isMuted, tracks]);

    useEffect(() => {
        if (focusedIdentity && !tracks.some((t) => t.participant.identity === focusedIdentity)) {
            setFocusedIdentity(null);
        }
    }, [tracks, focusedIdentity]);

    if (tracks.length === 0) {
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
                        ? "Clique em “Compartilhar Tela” para iniciar sua transmissão."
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
        ? tracks.find((t) => t.participant.identity === focusedIdentity)
        : null;
    const otherTracks = focusedTrack
        ? tracks.filter((t) => t.participant.identity !== focusedIdentity)
        : [];

    return (
        <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", position: "relative" }}>
            <div className="live-tag" style={{ zIndex: 10 }}>
                <i /> {tracks.length === 1 ? "1 Transmissão ao vivo" : `${tracks.length} Transmissões simultâneas`}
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
                            isFocused={true}
                            showFocusButton={tracks.length > 1}
                            onToggleFocus={() => setFocusedIdentity(null)}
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
                                    isFocused={false}
                                    isThumbnail={true}
                                    showFocusButton={false}
                                    onToggleFocus={() => setFocusedIdentity(track.participant.identity)}
                                />
                            ))}
                        </div>
                    )}
                </div>
            ) : (
                <div style={{
                    display: "grid",
                    gridTemplateColumns: tracks.length === 1 ? "1fr" : "repeat(auto-fit, minmax(360px, 1fr))",
                    gap: "12px",
                    width: "100%",
                    height: "100%",
                    padding: tracks.length > 1 ? "12px" : "0",
                    paddingBottom: "54px"
                }}>
                    {tracks.map((track) => (
                        <StreamTile
                            key={track.publication.trackSid}
                            trackRef={track}
                            isFocused={false}
                            showFocusButton={tracks.length > 1}
                            onToggleFocus={() => setFocusedIdentity(track.participant.identity)}
                        />
                    ))}
                </div>
            )}

            <div className="viewer-controls" style={{ display: "flex", gap: "12px", alignItems: "center", zIndex: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    <button
                        type="button"
                        onClick={() => setIsMuted(!isMuted)}
                        style={{ background: "transparent", border: "none", color: "#fff", cursor: "pointer", display: "flex", alignItems: "center" }}
                        title={isMuted ? "Desmutar" : "Mutar"}
                    >
                        <Icon name={isMuted || volume === 0 ? "volumeMute" : "volumeHigh"} size={18} />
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
                        style={{ width: "80px", cursor: "pointer" }}
                        title="Ajustar Volume Geral"
                    />
                </div>

                {canShare && (
                    <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                        <Icon name="settings" size={16} />
                        <select
                            value={selectedPreset}
                            onChange={(e) => onPresetChange(e.target.value)}
                            title="Qualidade da sua transmissão"
                            style={{
                                background: "rgba(255,255,255,0.12)",
                                color: "#fff",
                                border: "1px solid rgba(255,255,255,0.2)",
                                borderRadius: "6px",
                                padding: "4px 8px",
                                fontSize: "12px",
                                cursor: "pointer"
                            }}
                        >
                            <option value="1080p" style={{ color: "#000" }}>1080p · Alta (FHD)</option>
                            <option value="720p" style={{ color: "#000" }}>720p · Média (HD)</option>
                            <option value="480p" style={{ color: "#000" }}>480p · Baixa (Fluida)</option>
                        </select>
                    </div>
                )}
            </div>
        </div>
    );
}

function RoomContent({ roomId, isHost, isSuper }: { roomId: string; isHost: boolean; isSuper: boolean }) {
    const { localParticipant } = useLocalParticipant();
    const screenShareTracks = useTracks([{ source: Track.Source.ScreenShare, withPlaceholder: false }]);
    const participants = useParticipants();

    const [selectedPreset, setSelectedPreset] = useState<string>("1080p");
    const [showParticipants, setShowParticipants] = useState<boolean>(false);
    const [showDonateModal, setShowDonateModal] = useState<boolean>(false);

    const canShare = isHost || isSuper;
    const isSharing = screenShareTracks.some(t => t.participant.identity === localParticipant.identity);

    // Mantém o backend do Render acordado enquanto a sala estiver em uso
    useEffect(() => {
        const keepAlive = window.setInterval(() => {
            fetch(`${API_BASE_URL}/ping`).catch(() => {});
        }, 10 * 60 * 1000);

        return () => window.clearInterval(keepAlive);
    }, []);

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

    async function handlePresetChange(newPreset: string) {
        setSelectedPreset(newPreset);
        if (isSharing) {
            try {
                await localParticipant.setScreenShareEnabled(false);
                await startScreenShare(newPreset);
            } catch (e) {
                console.error("Erro ao alterar qualidade durante a transmissão:", e);
            }
        }
    }

    return (
        <>
            <RoomHeader
                roomId={roomId}
                isHost={isHost}
                isSuper={isSuper}
                canShare={canShare}
                isSharing={isSharing}
                onToggleShare={handleToggleShare}
                onToggleParticipants={() => setShowParticipants(!showParticipants)}
                participantCount={participants.length}
                showParticipants={showParticipants}
                onOpenDonate={() => setShowDonateModal(true)}
            />
            <section className="room-main">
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

                <div style={{ display: "flex", gap: "20px", alignItems: "flex-start" }}>
                    <div className="player player--live" style={{ flex: 1 }}>
                        <StreamViewer
                            canShare={canShare}
                            isSuper={isSuper}
                            onStart={handleToggleShare}
                            selectedPreset={selectedPreset}
                            onPresetChange={handlePresetChange}
                        />
                    </div>

                    {showParticipants && (
                        <ParticipantsPanel onClose={() => setShowParticipants(false)} isHost={isHost} isSuper={isSuper} />
                    )}
                </div>

                <p className="security-note">
                    <Icon name="shield" size={15} /> A transmissão é protegida e visível apenas para quem tem o código.
                </p>
            </section>

            {showDonateModal && <DonateModal onClose={() => setShowDonateModal(false)} />}
        </>
    );
}

function Room() {
    const roomId = window.location.pathname.split("/")[2] || "";
    const [token, setToken] = useState<string | null>(null);
    const [mode, setMode] = useState<RoomMode>(() =>
        sessionStorage.getItem(`lk_mode_${roomId}`) === "SUPER" || roomId.startsWith("s-") ? "SUPER" : "PRIVATE"
    );
    const [error, setError] = useState("");

    const isHost = sessionStorage.getItem(`lk_ishost_${roomId}`) === "true";

    useEffect(() => {
        const existingToken = sessionStorage.getItem(`lk_token_${roomId}`);
        if (existingToken) {
            setToken(existingToken);
            return;
        }

        let guestName = "";
        while (!guestName || !guestName.trim()) {
            const input = prompt("Digite obrigatoriamente seu nome para entrar na sala:");
            if (input === null) {
                navigate("/");
                return;
            }
            guestName = input.trim();
        }

        fetch(`${API_BASE_URL}/${roomId}/join?guestName=${encodeURIComponent(guestName)}`)
            .then((res) => {
                if (!res.ok) throw new Error("Sala encerrada ou não encontrada.");
                return res.json();
            })
            .then((data) => {
                const resolvedMode: RoomMode = data.mode === "SUPER" ? "SUPER" : "PRIVATE";
                sessionStorage.setItem(`lk_token_${roomId}`, data.token);
                sessionStorage.setItem(`lk_mode_${roomId}`, resolvedMode);
                setMode(resolvedMode);
                setToken(data.token);
            })
            .catch((err) => setError(err.message));
    }, [roomId]);

    if (error) {
        return (
            <main className="room-page">
                <div className="empty-state" style={{ marginTop: "100px" }}>
                    <h2>Acesso Indisponível</h2>
                    <p>{error}</p>
                    <Button onClick={() => navigate("/")}>Voltar para o Início</Button>
                </div>
            </main>
        );
    }

    if (!token) {
        return (
            <main className="room-page">
                <div className="empty-state" style={{ marginTop: "100px" }}>
                    <h2>Conectando à sala...</h2>
                </div>
            </main>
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
            <RoomAudioRenderer />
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