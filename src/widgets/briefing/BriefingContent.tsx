import { Volume2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { bridge } from "../../core/bridge";
import { chooseDailyQuote, dailyGreeting, greetingDate } from "../../core/briefing";
import { addDays, dayKey, fromKey, relativeDay } from "../../core/format";
import { useConfig, useLibrary, type Board } from "../../core/store";
import { problem, useUI } from "../../core/ui";

interface WeatherPlace { name: string; lat: number; lon: number }
interface WeatherNow { temperature_2m: number; apparent_temperature: number; weather_code: number }
type WeatherState = { place?: WeatherPlace; current?: WeatherNow; error?: boolean };

function findWeatherPlace(boards: Board[]): WeatherPlace | null {
  for (const board of boards) {
    for (const widget of board.widgets) {
      if (widget.type !== "weather") continue;
      const place = (widget.options as { place?: Partial<WeatherPlace> | null }).place;
      if (place && typeof place.name === "string" && typeof place.lat === "number" && typeof place.lon === "number") {
        return { name: place.name, lat: place.lat, lon: place.lon };
      }
    }
  }
  return null;
}

function weatherName(code: number) {
  if (code === 0) return "clear";
  if (code <= 2) return "partly cloudy";
  if (code === 3) return "overcast";
  if (code <= 48) return "foggy";
  if (code <= 57) return "drizzly";
  if (code <= 67) return "rainy";
  if (code <= 77) return "snowy";
  if (code <= 82) return "showery";
  if (code <= 86) return "snowy";
  return "stormy";
}

function useLocalWeather(place: WeatherPlace | null, enabled: boolean) {
  const [state, setState] = useState<WeatherState>({});
  const [again, setAgain] = useState(0);
  const visible = useUI((ui) => ui.window.visible);
  useEffect(() => {
    if (!enabled || !place) { setState({}); return; }
    if (!visible) return;
    setState({ place });
    const controller = new AbortController();
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}&timezone=auto&current=temperature_2m,apparent_temperature,weather_code`;
    fetch(url, { signal: controller.signal }).then((response) => {
      if (!response.ok) throw new Error(`Forecast request failed (${response.status})`);
      return response.json() as Promise<{ current?: WeatherNow }>;
    }).then((result) => {
      if (!result.current || !Number.isFinite(result.current.temperature_2m)) throw new Error("Forecast data was incomplete");
      setState({ place, current: result.current });
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        setState({ place, error: true });
        console.error("Daily briefing weather could not be loaded", error);
      }
    });
    const refresh = window.setInterval(() => setAgain((count) => count + 1), 20 * 60_000);
    return () => { controller.abort(); clearInterval(refresh); };
  }, [enabled, place?.lat, place?.lon, place?.name, visible, again]);
  return { ...state, retry: () => setAgain((count) => count + 1) };
}

function sayLocally(text: string) {
  if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") return false;
  const voice = window.speechSynthesis.getVoices().find((candidate) =>
    candidate.localService && candidate.lang.toLowerCase().startsWith("en"),
  );
  if (!voice) return false;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice;
  utterance.lang = voice.lang;
  window.speechSynthesis.speak(utterance);
  return true;
}

function appointmentTime(startsAt: number) {
  const date = new Date(startsAt);
  return `${date.toLocaleDateString("en-IE", { weekday: "short", day: "numeric", month: "short" })} · ${date.toLocaleTimeString("en-IE", { hour: "2-digit", minute: "2-digit" })}`;
}

export function BriefingContent({ autoRead = false }: { autoRead?: boolean }) {
  const briefing = useConfig((state) => state.briefing);
  const patch = useConfig((state) => state.patch);
  const name = useConfig((state) => state.name);
  const boards = useConfig((state) => state.boards);
  const tasks = useLibrary((state) => state.tasks);
  const appointments = useLibrary((state) => state.appointments);
  const [speechMessage, setSpeechMessage] = useState("");
  const autoReadDone = useRef(false);
  const hasSpoken = useRef(false);
  const today = dayKey(new Date());
  const quoteChoice = chooseDailyQuote(briefing, today);
  const weatherPlace = useMemo(() => findWeatherPlace(boards), [boards]);
  const weather = useLocalWeather(weatherPlace, briefing.sections.weather);
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const weekEnd = addDays(todayStart, 7).getTime();
  const upcoming = appointments
    .filter((appointment) => appointment.startsAt >= Date.now() && appointment.startsAt < weekEnd)
    .sort((a, b) => a.startsAt - b.startsAt)
    .slice(0, 5);
  const openTasks = tasks.filter((task) => !task.done)
    .sort((a, b) => (a.due ?? "9").localeCompare(b.due ?? "9") || a.created - b.created)
    .slice(0, 5);

  useEffect(() => {
    if (briefing.quoteId !== quoteChoice.quoteId || briefing.quoteDay !== quoteChoice.quoteDay) {
      patch({ briefing: { ...briefing, quoteId: quoteChoice.quoteId, quoteDay: quoteChoice.quoteDay, quoteHistory: quoteChoice.quoteHistory } });
    }
  }, [briefing, patch, quoteChoice.quoteDay, quoteChoice.quoteHistory, quoteChoice.quoteId]);

  const quote = quoteChoice.quote;
  const speak = useCallback(() => {
    const lines = [dailyGreeting(new Date(), name)];
    lines.push(greetingDate());
    if (briefing.sections.quote && quote) lines.push(`Today's quote: ${quote.text} By ${quote.author}.`);
    if (briefing.sections.weather) {
      lines.push(weather.current
        ? `Weather in ${weather.place?.name}: ${Math.round(weather.current.temperature_2m)} degrees, ${weatherName(weather.current.weather_code)}.`
        : weather.error ? "The weather forecast is unavailable." : weatherPlace ? "The local weather forecast is loading." : "Set a town in a Weather widget to add a local forecast.");
    }
    if (briefing.sections.appointments) lines.push(upcoming.length
      ? `Upcoming appointments: ${upcoming.map((appointment) => `${appointment.title}, ${appointmentTime(appointment.startsAt)}`).join(". ")}.`
      : "No upcoming appointments this week.");
    if (briefing.sections.tasks) lines.push(openTasks.length
      ? `Outstanding tasks: ${openTasks.map((task) => task.text).join(". ")}.`
      : "No outstanding tasks.");
    if (briefing.sections.priorities) {
      const priorities = briefing.priorities.map((priority) => priority.trim()).filter(Boolean);
      lines.push(priorities.length ? `Your priorities: ${priorities.join(". ")}.` : "Add your three priorities in Settings.");
    }
    const success = sayLocally(lines.join(" "));
    hasSpoken.current = success;
    setSpeechMessage(success ? "Speaking with an installed local voice." : "No installed local English voice is available.");
  }, [briefing, name, openTasks, quote, upcoming, weather, weatherPlace]);

  useEffect(() => {
    if (!autoRead || autoReadDone.current || !quote) return;
    autoReadDone.current = true;
    speak();
  }, [autoRead, quote, speak]);

  useEffect(() => () => {
    if (hasSpoken.current && "speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);

  const showWeather = briefing.sections.weather;
  return (
    <div className="briefing-content">
      <header className="briefing-intro">
        <span className="briefing-kicker">DAILY BRIEFING / {today}</span>
        <h2>{dailyGreeting(new Date(), name)}</h2>
        <p>{greetingDate()}</p>
        <button className="btn briefing-read" onClick={speak}><Volume2 size={16} />Read aloud</button>
        {speechMessage && <small className="soft" role="status">{speechMessage}</small>}
      </header>
      <div className="briefing-sections">
        {briefing.sections.quote && quote && (
          <section className="briefing-card briefing-quote">
            <h3>Today's thought</h3>
            <blockquote>“{quote.text}”</blockquote>
            <div className="briefing-attribution"><span>— {quote.author}</span><small>{quote.source}</small></div>
            <button className="link" onClick={() => bridge.launch("link", quote.sourceUrl).catch(problem)}>Read source edition</button>
          </section>
        )}
        {showWeather && (
          <section className="briefing-card">
            <h3>Local weather</h3>
            {weather.current ? (
              <p className="briefing-weather"><strong>{Math.round(weather.current.temperature_2m)}°C</strong><span>{weatherName(weather.current.weather_code)} in {weather.place?.name}<small>Feels like {Math.round(weather.current.apparent_temperature)}°C</small></span></p>
            ) : weather.error ? <p className="soft">Forecast unavailable for {weather.place?.name}. <button className="link" onClick={weather.retry}>Try again</button></p>
              : weatherPlace ? <p className="soft">Loading the forecast for {weatherPlace.name}…</p>
                : <p className="soft">Choose a town in a Weather widget to see its local forecast.</p>}
            {weatherPlace && <small className="soft">Forecast from Open-Meteo.</small>}
          </section>
        )}
        {briefing.sections.appointments && (
          <section className="briefing-card">
            <h3>Upcoming appointments</h3>
            {upcoming.length ? <ul className="briefing-list">{upcoming.map((appointment) => (
              <li key={appointment.id}><strong>{appointment.title}</strong><span>{appointmentTime(appointment.startsAt)}</span>{appointment.location && <small>{appointment.location}</small>}</li>
            ))}</ul> : <p className="soft">No upcoming appointments this week.</p>}
          </section>
        )}
        {briefing.sections.tasks && (
          <section className="briefing-card">
            <h3>Outstanding tasks</h3>
            {openTasks.length ? <ul className="briefing-list">{openTasks.map((task) => (
              <li key={task.id}><strong>{task.text}</strong>{task.due && <span>{relativeDay(task.due)} · {fromKey(task.due).toLocaleDateString("en-IE", { day: "numeric", month: "short" })}</span>}</li>
            ))}</ul> : <p className="soft">No outstanding tasks.</p>}
            {tasks.filter((task) => !task.done).length > openTasks.length && <small className="soft">Showing the next {openTasks.length} of {tasks.filter((task) => !task.done).length} open tasks.</small>}
          </section>
        )}
        {briefing.sections.priorities && (
          <section className="briefing-card">
            <h3>Your three priorities</h3>
            <ol className="briefing-priorities">{briefing.priorities.map((priority, index) => (
              <li key={index}><span>{index + 1}</span><strong>{priority.trim() || "Set this priority in Settings"}</strong></li>
            ))}</ol>
          </section>
        )}
      </div>
    </div>
  );
}
