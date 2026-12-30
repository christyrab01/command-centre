export type AudioRequest = "startup-start" | "startup-stop" | "notification" | "game-launch";

type Listener = (request: AudioRequest) => void;
const listeners = new Set<Listener>();
const pending: AudioRequest[] = [];

export function requestAudio(request: AudioRequest) {
  if (!listeners.size) {
    if (request === "startup-start" || request === "startup-stop") pending.push(request);
  }
  else listeners.forEach((listener) => listener(request));
}

export function subscribeAudio(listener: Listener) {
  listeners.add(listener);
  pending.splice(0).forEach(listener);
  return () => { listeners.delete(listener); };
}
