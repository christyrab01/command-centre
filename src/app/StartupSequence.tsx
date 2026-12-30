import { useCallback, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { bridge, type SystemService } from "../core/bridge";
import { useReading } from "../core/readings";
import { startupCheckOutcome, startupGreeting } from "./startup";
import { startStartupAudio, stopStartupAudio } from "./AudioRuntime";
import "./startup.css";

type Phase = "boot" | "diagnostics" | "welcome";

function localGreeting(text: string) {
  if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") return;
  const voice = window.speechSynthesis.getVoices().find((candidate) =>
    candidate.localService && candidate.lang.toLowerCase().startsWith("en"),
  );
  if (!voice) return;
  const greeting = new SpeechSynthesisUtterance(text);
  greeting.voice = voice;
  greeting.lang = voice.lang;
  window.speechSynthesis.speak(greeting);
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export function StartupSequence({
  name, duration, particles, spokenGreeting, motion, onComplete,
}: {
  name: string;
  duration: 5000 | 6500 | 8000;
  particles: boolean;
  spokenGreeting: boolean;
  motion: boolean;
  onComplete: () => void;
}) {
  const displayName = name.trim() || "Christopher";
  const [services, setServices] = useState<SystemService[] | null>(null);
  const [serviceError, setServiceError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>(() =>
    !motion || window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "welcome" : "boot",
  );
  const [reduced, setReduced] = useState(() => !motion || window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [leaving, setLeaving] = useState(false);
  const [done, setDone] = useState(false);
  const closeTimer = useRef<number | undefined>(undefined);
  const closing = useRef(false);
  const cpu = useReading((reading) => Math.round(reading.cpu));
  const memory = useReading((reading) => reading.memTotal > 0 ? Math.round(reading.memUsed / reading.memTotal * 100) : null);
  const gpu = useReading((reading) => reading.gpu?.usage == null ? null : Math.round(reading.gpu.usage));
  const outcome = startupCheckOutcome(services, serviceError, cpu, memory);
  const greeting = startupGreeting(displayName, outcome);

  const finish = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    stopStartupAudio();
    setLeaving(true);
    closeTimer.current = window.setTimeout(() => { setDone(true); onComplete(); }, reduced ? 0 : 220);
  }, [onComplete, reduced]);

  useEffect(() => {
    startStartupAudio();
    return stopStartupAudio;
  }, []);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(!motion || preference.matches);
    update();
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, [motion]);

  useEffect(() => {
    let alive = true;
    bridge.systemServices().then(
      (result) => { if (alive) setServices(result); },
      (error: unknown) => { if (alive) setServiceError(errorText(error)); },
    );
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    setPhase(reduced ? "welcome" : "boot");
    if (!reduced) {
      const diagnostics = window.setTimeout(() => setPhase("diagnostics"), 1100);
      const welcome = window.setTimeout(() => setPhase("welcome"), duration - 1500);
      const timers = [diagnostics, welcome];
      const clear = window.setTimeout(finish, duration - 220);
      return () => { timers.forEach((timer) => clearTimeout(timer)); clearTimeout(clear); };
    }
    const clear = window.setTimeout(finish, duration);
    return () => clearTimeout(clear);
  }, [duration, finish, reduced]);

  useEffect(() => {
    if (!spokenGreeting || phase !== "welcome" || !("speechSynthesis" in window)) return;
    localGreeting(greeting.spoken);
    return () => window.speechSynthesis.cancel();
  }, [displayName, phase, spokenGreeting]);

  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      finish();
    };
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, [finish]);

  useEffect(() => () => {
    if (closeTimer.current !== undefined) clearTimeout(closeTimer.current);
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);

  if (done) return null;
  return (
    <div
      className="startup-overlay"
      data-phase={phase}
      data-reduced={reduced}
      data-leaving={leaving}
      style={{ "--startup-duration": `${duration}ms` } as CSSProperties}
      role="dialog"
      aria-modal="true"
      aria-labelledby="startup-title"
    >
      <div className="startup-particles" aria-hidden="true">
        {particles && !reduced && Array.from({ length: 14 }, (_, i) => <i key={i} />)}
      </div>
      <header className="startup-header">
        <span>COMMAND CENTRE <b>/</b> LOCAL STARTUP</span>
        <button className="btn plain startup-skip" autoFocus onClick={finish}>Skip <kbd>Esc</kbd></button>
      </header>
      <div className="startup-content">
        <div className="startup-core" aria-hidden="true">
          <span className="startup-ring ring-one" />
          <span className="startup-ring ring-two" />
          <span className="startup-ring ring-three" />
          <span className="startup-orb" />
          <span className="startup-core-label">CC // AI CORE</span>
        </div>
        <div className="startup-info">
          {phase === "boot" ? (
            <div className="startup-boot" id="startup-title">
              <span className="startup-eyebrow">INITIALISING LOCAL SYSTEM</span>
              <h1>Preparing your command centre</h1>
              <p>Connecting to live hardware telemetry and Windows services.</p>
              <span className="startup-loader" aria-hidden="true" />
            </div>
          ) : (
            <>
              <div className="startup-welcome">
                <span className="startup-eyebrow">{phase === "welcome" ? "LOCAL SYSTEM SNAPSHOT" : "READING SYSTEM STATUS"}</span>
                <h1 id="startup-title">{phase === "welcome" ? greeting.welcome : "Diagnostics"}</h1>
                <p>{phase === "welcome" ? `${greeting.status} Service states are shown as Windows reports them.` : "Live readings from this PC. Service states are shown as Windows reports them."}</p>
              </div>
              <section className="startup-diagnostics" aria-label="Local system diagnostics">
                <div className="startup-section-heading">
                  <span>WINDOWS SERVICES</span>
                  <small>READ ONLY · SERVICE CONTROL MANAGER</small>
                </div>
                {serviceError ? (
                  <p className="startup-message">Could not read service statuses: {serviceError}</p>
                ) : services === null ? (
                  <p className="startup-message" role="status">Reading Windows service statuses…</p>
                ) : (
                  <ul className="startup-services" aria-live="polite">
                    {services.map((service, index) => (
                      <li key={service.serviceName} style={{ "--service-order": index } as CSSProperties}>
                        <span className="startup-service-name">{service.name}<small>{service.serviceName}</small></span>
                        <span className={`startup-state ${service.state === "Running" ? "running" : ""}`}>{service.state}</span>
                        {service.detail && <small className="startup-service-detail">{service.detail}</small>}
                      </li>
                    ))}
                  </ul>
                )}
                <div className="startup-section-heading startup-hardware-heading">
                  <span>LIVE HARDWARE TELEMETRY</span>
                  <small>EXISTING LOCAL READINGS</small>
                </div>
                <p className="startup-hardware" aria-live="polite">
                  {cpu === null ? "Waiting for the first live reading…" : `CPU ${cpu}% · Memory ${memory === null ? "—" : `${memory}%`} · GPU ${gpu === null ? "not reported" : `${gpu}%`}`}
                </p>
              </section>
            </>
          )}
        </div>
      </div>
      <div className="startup-progress" aria-hidden="true"><i /></div>
    </div>
  );
}
