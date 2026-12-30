import { useState } from "react";
import { bridge } from "../core/bridge";
import { useConfig, type AudioChannel, type AudioProfile, type AudioTrack, type Config } from "../core/store";
import { ask, problem, toast } from "../core/ui";
import { Switch } from "../ui";

type ChannelName = "startup" | "ambient" | "notifications";
const CHANNELS: { key: ChannelName; label: string }[] = [
  { key: "startup", label: "Startup" },
  { key: "ambient", label: "Ambient" },
  { key: "notifications", label: "Notifications" },
];

function updateAudio(change: (audio: Config["audio"]) => Config["audio"]) {
  const store = useConfig.getState();
  store.patch({ audio: change(store.audio) });
}

function profileCopy(profile: AudioProfile, id: string, name: string): AudioProfile {
  return {
    ...profile,
    id,
    name,
    startup: { ...profile.startup, tracks: [...profile.startup.tracks] },
    ambient: { ...profile.ambient, tracks: [...profile.ambient.tracks] },
    notifications: { ...profile.notifications, tracks: [...profile.notifications.tracks] },
  };
}

function AudioChannelSettings({ profile, channel, tracks }: { profile: AudioProfile; channel: ChannelName; tracks: AudioTrack[] }) {
  const settings = profile[channel];
  const set = (change: Partial<AudioChannel>) => updateAudio((audio) => ({
    ...audio,
    profiles: audio.profiles.map((item) => item.id === profile.id ? { ...item, [channel]: { ...item[channel], ...change } } : item),
  }));
  const assigned = new Set(settings.tracks);
  const label = CHANNELS.find((item) => item.key === channel)!.label;
  return (
    <div className="audio-channel">
      <header className="audio-channel-title">
        <h3>{label}</h3>
        <Switch label={`${label} audio`} on={settings.enabled} change={(enabled) => set({ enabled })} />
      </header>
      <div className="audio-tracks" aria-label={`${label} tracks`}>
        {tracks.length ? tracks.map((track) => (
          <label key={track.id} className="audio-track">
            <input
              type="checkbox"
              checked={assigned.has(track.id)}
              onChange={(event) => set({ tracks: event.target.checked ? [...settings.tracks, track.id] : settings.tracks.filter((id) => id !== track.id) })}
            />
            <span className="clip">{track.name}</span>
          </label>
        )) : <p className="audio-empty">Import local MP3, WAV or OGG files to choose tracks.</p>}
      </div>
      <label className="audio-range">
        <span>Volume <output>{settings.volume}%</output></span>
        <input aria-label={`${label} volume`} type="range" min="0" max="100" step="1" value={settings.volume} onChange={(event) => set({ volume: Number(event.target.value) })} />
      </label>
      <div className="audio-fades">
        <label>Fade in
          <select className="input" aria-label={`${label} fade in`} value={settings.fadeIn} onChange={(event) => set({ fadeIn: Number(event.target.value) })}>
            {[0, 250, 500, 1000, 1800, 3000, 5000].map((ms) => <option key={ms} value={ms}>{ms ? `${ms / 1000 || 0.25} sec` : "Off"}</option>)}
          </select>
        </label>
        <label>Fade out
          <select className="input" aria-label={`${label} fade out`} value={settings.fadeOut} onChange={(event) => set({ fadeOut: Number(event.target.value) })}>
            {[0, 250, 500, 900, 1500, 3000, 5000].map((ms) => <option key={ms} value={ms}>{ms ? `${ms / 1000 || 0.25} sec` : "Off"}</option>)}
          </select>
        </label>
      </div>
      <Switch label={`Shuffle ${label.toLowerCase()} tracks`} on={settings.shuffle} change={(shuffle) => set({ shuffle })} />
    </div>
  );
}

export function AudioSettings() {
  const audio = useConfig((state) => state.audio);
  const profile = audio.profiles.find((item) => item.id === audio.activeProfile) ?? audio.profiles[0];
  const [importing, setImporting] = useState(false);
  if (!profile) return null;

  const rename = (name: string) => updateAudio((current) => ({
    ...current,
    profiles: current.profiles.map((item) => item.id === profile.id ? { ...item, name } : item),
  }));
  const addProfile = () => updateAudio((current) => {
    const id = crypto.randomUUID();
    return {
      ...current,
      activeProfile: id,
      profiles: [...current.profiles, profileCopy(profile, id, `Profile ${current.profiles.length + 1}`)],
    };
  });
  const removeTrack = (track: AudioTrack) => {
    void bridge.removeAudio(track).then(() => {
      updateAudio((current) => ({
        ...current,
        tracks: current.tracks.filter((item) => item.id !== track.id),
        profiles: current.profiles.map((item) => ({
          ...item,
          startup: { ...item.startup, tracks: item.startup.tracks.filter((id) => id !== track.id) },
          ambient: { ...item.ambient, tracks: item.ambient.tracks.filter((id) => id !== track.id) },
          notifications: { ...item.notifications, tracks: item.notifications.tracks.filter((id) => id !== track.id) },
        })),
      }));
      toast(`${track.name} removed`);
    }, problem);
  };
  const importTracks = async () => {
    setImporting(true);
    try {
      const imported = await bridge.importAudio();
      if (!imported.length) return;
      updateAudio((current) => ({
        ...current,
        tracks: [...current.tracks, ...imported.filter((track) => !current.tracks.some((saved) => saved.id === track.id))],
      }));
      toast(imported.length === 1 ? "Audio track imported" : `${imported.length} audio tracks imported`);
    } catch (error) {
      problem(error);
    } finally {
      setImporting(false);
    }
  };
  const removeProfile = () => ask({
    title: `Delete ${profile.name}?`,
    body: "The profile and its audio assignments will be removed. Your imported files stay in the local library.",
    yes: "Delete profile",
    run: () => updateAudio((current) => {
      const profiles = current.profiles.filter((item) => item.id !== profile.id);
      return { ...current, profiles, activeProfile: profiles[0].id };
    }),
  });

  return (
    <section className="audio-settings">
      <h2>Audio</h2>
      <div className="audio-global">
        <div>
          <b>Enable dashboard audio</b>
          <p>Turn this off to mute music, alerts and interface sounds everywhere.</p>
        </div>
        <Switch label="Enable dashboard audio" on={audio.enabled} change={(enabled) => updateAudio((current) => ({ ...current, enabled }))} />
      </div>
      <div className="audio-profile">
        <label>Audio profile
          <select className="input" aria-label="Audio profile" value={profile.id} onChange={(event) => updateAudio((current) => ({ ...current, activeProfile: event.target.value }))}>
            {audio.profiles.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <label>Profile name
          <input className="input" aria-label="Profile name" maxLength={40} value={profile.name} onChange={(event) => rename(event.target.value)} />
        </label>
        <div className="audio-profile-actions">
          <button className="btn" onClick={addProfile}>New profile</button>
          <button className="btn" disabled={audio.profiles.length <= 1} onClick={removeProfile}>Delete</button>
        </div>
      </div>
      <div className="audio-library">
        <div className="audio-library-heading">
          <div>
            <h3>Local audio library</h3>
            <p>Files are copied into this PC's app data folder. Atmospheric orchestral, ambient synth and cinematic electronic tracks work well.</p>
          </div>
          <button className="btn main" disabled={importing} onClick={() => void importTracks()}>{importing ? "Importing…" : "Import audio"}</button>
        </div>
        {audio.tracks.length ? (
          <ul className="audio-library-list">
            {audio.tracks.map((track) => (
              <li key={track.id}>
                <span className="clip">{track.name}<small>{track.extension.toUpperCase()}</small></span>
                <button className="btn plain" aria-label={`Remove ${track.name}`} onClick={() => removeTrack(track)}>Remove</button>
              </li>
            ))}
          </ul>
        ) : <p className="audio-empty">No imported audio yet. Choose MP3, WAV or OGG files.</p>}
      </div>
      <div className="audio-channels">
        {CHANNELS.map(({ key }) => <AudioChannelSettings key={key} profile={profile} channel={key} tracks={audio.tracks} />)}
      </div>
      <div className="audio-extras">
        <div>
          <Switch label="Futuristic interface sounds" on={profile.interfaceSounds} change={(interfaceSounds) => updateAudio((current) => ({
            ...current,
            profiles: current.profiles.map((item) => item.id === profile.id ? { ...item, interfaceSounds } : item),
          }))} />
          <label className="audio-range">
            <span>Interface sound volume <output>{profile.interfaceVolume}%</output></span>
            <input aria-label="Interface sound volume" type="range" min="0" max="100" step="1" value={profile.interfaceVolume} onChange={(event) => updateAudio((current) => ({
              ...current,
              profiles: current.profiles.map((item) => item.id === profile.id ? { ...item, interfaceVolume: Number(event.target.value) } : item),
            }))} />
          </label>
        </div>
        <div>
          <Switch label="Mute when a game launches from Command Centre" on={profile.muteWhenGameLaunched} change={(muteWhenGameLaunched) => updateAudio((current) => ({
            ...current,
            profiles: current.profiles.map((item) => item.id === profile.id ? { ...item, muteWhenGameLaunched } : item),
          }))} />
          <p className="audio-empty">Applies to games opened from Games or search. Audio resumes when Command Centre is focused again.</p>
        </div>
      </div>
    </section>
  );
}
