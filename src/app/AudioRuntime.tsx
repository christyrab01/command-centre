import { useCallback, useEffect, useRef, useState } from "react";
import { bridge } from "../core/bridge";
import { requestAudio, subscribeAudio, type AudioRequest } from "../core/audio";
import { useConfig } from "../core/store";
import { useUI } from "../core/ui";

type ChannelName = "startup" | "ambient" | "notifications";

export function AudioRuntime({ startupEnabled }: { startupEnabled: boolean }) {
  const audio = useConfig((state) => state.audio);
  const profile = audio.profiles.find((item) => item.id === audio.activeProfile) ?? audio.profiles[0];
  const focused = useUI((state) => state.window.focused);
  const audioRef = useRef(audio);
  const startupActive = useRef(startupEnabled);
  const gameMuted = useRef(false);
  const lastNotification = useRef(0);
  const players = useRef(new Map<ChannelName, HTMLAudioElement>());
  const generations = useRef(new Map<ChannelName, number>());
  const fades = useRef(new Map<ChannelName, number>());
  const lastTrackIndex = useRef(new Map<ChannelName, number>());
  const [gameMuteState, setGameMuteState] = useState(false);

  audioRef.current = audio;

  const ramp = useCallback((channel: ChannelName, player: HTMLAudioElement, target: number, duration: number, done?: () => void) => {
    const old = fades.current.get(channel);
    if (old !== undefined) window.clearInterval(old);
    if (duration <= 0) {
      player.volume = target;
      done?.();
      return;
    }
    const from = player.volume;
    const started = Date.now();
    const timer = window.setInterval(() => {
      const progress = Math.min(1, (Date.now() - started) / duration);
      player.volume = from + (target - from) * progress;
      if (progress === 1) {
        window.clearInterval(timer);
        fades.current.delete(channel);
        done?.();
      }
    }, 30);
    fades.current.set(channel, timer);
  }, []);

  const stop = useCallback((channel: ChannelName, duration = 0) => {
    generations.current.set(channel, (generations.current.get(channel) ?? 0) + 1);
    const player = players.current.get(channel);
    if (!player) return;
    if (duration > 0 && fades.current.has(channel)) return;
    const finish = () => {
      player.pause();
      player.currentTime = 0;
      if (players.current.get(channel) === player) players.current.delete(channel);
    };
    if (duration > 0 && !player.paused && player.volume > 0) ramp(channel, player, 0, duration, finish);
    else {
      const timer = fades.current.get(channel);
      if (timer !== undefined) window.clearInterval(timer);
      fades.current.delete(channel);
      finish();
    }
  }, [ramp]);

  const play = useCallback(async (channel: ChannelName) => {
    const currentAudio = audioRef.current;
    const currentProfile = currentAudio.profiles.find((item) => item.id === currentAudio.activeProfile) ?? currentAudio.profiles[0];
    if (!currentProfile) return;
    const settings = currentProfile[channel];
    if (!currentAudio.enabled || !settings.enabled || !settings.tracks.length ||
      (gameMuted.current && currentProfile.muteWhenGameLaunched)) {
      stop(channel);
      return;
    }
    const available = settings.tracks
      .map((id) => currentAudio.tracks.find((track) => track.id === id))
      .filter((track) => track !== undefined);
    if (!available.length) {
      stop(channel);
      return;
    }
    const previous = lastTrackIndex.current.get(channel) ?? -1;
    let index = settings.shuffle ? Math.floor(Math.random() * available.length) : (previous + 1) % available.length;
    if (settings.shuffle && available.length > 1 && index === previous) index = (index + 1) % available.length;
    lastTrackIndex.current.set(channel, index);
    const selected = available[index];
    const generation = (generations.current.get(channel) ?? 0) + 1;
    generations.current.set(channel, generation);
    const old = players.current.get(channel);
    if (old) {
      old.pause();
      players.current.delete(channel);
    }
    const timer = fades.current.get(channel);
    if (timer !== undefined) window.clearInterval(timer);
    fades.current.delete(channel);
    let source: string | null;
    try {
      source = await bridge.audioSource(selected);
    } catch (error) {
      if (generations.current.get(channel) === generation) console.error(`Couldn't load the selected ${channel} audio track`, error);
      return;
    }
    if (!source || generations.current.get(channel) !== generation) return;
    const player = new Audio(source);
    players.current.set(channel, player);
    player.volume = 0;
    player.loop = false;
    let fadingOut = false;
    player.addEventListener("timeupdate", () => {
      if (fadingOut || settings.fadeOut <= 0 || !Number.isFinite(player.duration) || player.duration <= 0) return;
      const remaining = Math.max(0, (player.duration - player.currentTime) * 1000);
      if (remaining <= settings.fadeOut) {
        fadingOut = true;
        ramp(channel, player, 0, Math.min(settings.fadeOut, remaining));
      }
    });
    player.onended = () => {
      if (channel === "ambient" && generations.current.get(channel) === generation) void play(channel);
    };
    try {
      await player.play();
      if (generations.current.get(channel) !== generation) {
        player.pause();
        return;
      }
      ramp(channel, player, settings.volume / 100, settings.fadeIn);
    } catch (error) {
      if (players.current.get(channel) === player) players.current.delete(channel);
      console.error(`Couldn't play the selected ${channel} audio track`, error);
    }
  }, [ramp, stop]);

  const handleRequest = useCallback((request: AudioRequest) => {
    const selected = audioRef.current.profiles.find((item) => item.id === audioRef.current.activeProfile);
    if (request === "startup-start") {
      startupActive.current = true;
      if (!gameMuted.current) void play("startup");
    } else if (request === "startup-stop") {
      if (!startupActive.current) return;
      stop("startup", selected?.startup.fadeOut);
      startupActive.current = false;
      if (!gameMuted.current && audioRef.current.enabled) void play("ambient");
    } else if (request === "notification") {
      const now = Date.now();
      if (!gameMuted.current && now - lastNotification.current > 350) {
        lastNotification.current = now;
        void play("notifications");
      }
    } else if (request === "game-launch" && selected?.muteWhenGameLaunched && !gameMuted.current) {
      gameMuted.current = true;
      setGameMuteState(true);
      stop("startup", selected.startup.fadeOut);
      stop("ambient", selected.ambient.fadeOut);
      stop("notifications", selected.notifications.fadeOut);
    }
  }, [play, stop]);

  useEffect(() => subscribeAudio(handleRequest), [handleRequest]);
  useEffect(() => {
    if (!audio.enabled) {
      stop("startup");
      stop("ambient");
      stop("notifications");
    }
  }, [audio.enabled, stop]);
  useEffect(() => {
    if (!profile?.startup.enabled || !profile.startup.tracks.length) stop("startup");
    else if (startupActive.current && audio.enabled) void play("startup");
    if (!profile?.notifications.enabled || !profile.notifications.tracks.length) stop("notifications");
  }, [audio.enabled, play, profile, stop]);
  useEffect(() => {
    if (focused && gameMuted.current) {
      gameMuted.current = false;
      setGameMuteState(false);
    }
  }, [focused]);
  useEffect(() => {
    if (!profile || startupActive.current || gameMuteState || !audio.enabled) {
      stop("ambient", profile?.ambient.fadeOut);
      return;
    }
    void play("ambient");
    return () => stop("ambient", profile.ambient.fadeOut);
  }, [audio.enabled, gameMuteState, play, profile, stop]);
  useEffect(() => {
    const sound = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element) || !target.closest("button,[role='button']")) return;
      const current = audioRef.current;
      const selected = current.profiles.find((item) => item.id === current.activeProfile);
      if (!current.enabled || !selected?.interfaceSounds || gameMuted.current) return;
      const context = new AudioContext();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const now = context.currentTime;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, selected.interfaceVolume / 100 * 0.035), now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
      oscillator.type = "sine";
      oscillator.frequency.setValueAtTime(720, now);
      oscillator.frequency.exponentialRampToValueAtTime(490, now + 0.085);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(now);
      oscillator.stop(now + 0.09);
      oscillator.onended = () => void context.close();
    };
    document.addEventListener("click", sound, true);
    return () => document.removeEventListener("click", sound, true);
  }, []);
  useEffect(() => () => {
    for (const channel of ["startup", "ambient", "notifications"] as const) stop(channel);
    fades.current.forEach((timer) => window.clearInterval(timer));
    fades.current.clear();
  }, [stop]);
  return null;
}

export function startStartupAudio() {
  requestAudio("startup-start");
}

export function stopStartupAudio() {
  requestAudio("startup-stop");
}
