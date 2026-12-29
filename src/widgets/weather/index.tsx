import { Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, MapPin, Moon, Sun, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { bridge } from "../../core/bridge";
import { fromKey } from "../../core/format";
import { define, type WidgetProps } from "../../core/widgets";
import { useUI } from "../../core/ui";
import "./weather.css";

interface Place { name: string; region: string; lat: number; lon: number }
interface Options { place: Place | null; wind: "kmh" | "mph" | "kn" }
interface Forecast {
  current: { temperature_2m: number; apparent_temperature: number; weather_code: number; wind_speed_10m: number; wind_gusts_10m: number; wind_direction_10m: number; is_day: number };
  daily: { time: string[]; weather_code: number[]; temperature_2m_max: number[]; temperature_2m_min: number[]; precipitation_probability_max: (number | null)[]; sunset: string[] };
}

const UNIT = { kmh: "km/h", mph: "mph", kn: "knots" };
const FROM = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];

function sky(code: number, day = true): [string, LucideIcon] {
  if (code === 0) return ["Clear", day ? Sun : Moon];
  if (code <= 2) return ["Partly cloudy", day ? CloudSun : Cloud];
  if (code === 3) return ["Overcast", Cloud];
  if (code <= 48) return ["Fog", CloudFog];
  if (code <= 57) return ["Drizzle", CloudDrizzle];
  if (code <= 67) return ["Rain", CloudRain];
  if (code <= 77) return ["Snow", CloudSnow];
  if (code <= 82) return ["Showers", CloudRain];
  if (code <= 86) return ["Snow showers", CloudSnow];
  return ["Thunderstorms", CloudLightning];
}

async function get<T>(url: string, signal: AbortSignal): Promise<T> {
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(String(r.status));
  return r.json() as Promise<T>;
}

const EVERY = 20 * 60_000;
function useForecast(place: Place | null, wind: string) {
  const [state, setState] = useState<{ data?: Forecast; failed?: boolean }>({});
  const [again, setAgain] = useState(0);
  const visible = useUI((s) => s.window.visible);
  useEffect(() => {
    if (!place || !visible) return;
    const stop = new AbortController();
    const read = () => get<Forecast>(
      `https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}&wind_speed_unit=${wind}&timezone=auto&forecast_days=5` +
      "&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,is_day" +
      "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunset", stop.signal,
    ).then((data) => setState({ data }), () => { if (!stop.signal.aborted) setState((s) => ({ ...s, failed: true })); });
    void read();
    const t = setInterval(read, EVERY);
    return () => { stop.abort(); clearInterval(t); };
  }, [place?.lat, place?.lon, wind, visible, again]);
  return { ...state, retry: () => { setState({}); setAgain((n) => n + 1); } };
}

function Weather({ options, change }: WidgetProps<Options>) {
  const { data, failed, retry } = useForecast(options.place, options.wind);
  if (!options.place) return <div className="weather-pick"><p className="soft">Where should the forecast be for?</p><PlaceSearch pick={(place) => change({ place })} /></div>;
  if (!data) {
    return failed ? <div className="empty"><p>The forecast didn't load. Check your internet connection.</p><button className="btn" onClick={retry}>Try again</button></div> : <p className="empty">Getting the forecast for {options.place.name}.</p>;
  }
  const c = data.current;
  const [name, Icon] = sky(c.weather_code, c.is_day === 1);
  const n = Math.round;
  return (
    <div className="weather">
      <div className="is">
        <Icon strokeWidth={1.4} />
        <strong className="figure">{n(c.temperature_2m)}°</strong>
        <p><b>{name}</b><span className="soft">Feels like {n(c.apparent_temperature)}°</span></p>
        <p className="place"><MapPin size={15} />{options.place.name}</p>
      </div>
      <p className="wind">Wind {n(c.wind_speed_10m)} {UNIT[options.wind]} from the {FROM[n(c.wind_direction_10m / 45) % 8]}, gusts {n(c.wind_gusts_10m)}. <span className="soft">Sunset {data.daily.sunset[0]?.slice(11, 16)}{failed && ". Last update failed"}</span></p>
      <ul>
        {data.daily.time.slice(1, 5).map((d, i) => {
          const [label, DayIcon] = sky(data.daily.weather_code[i + 1]);
          const rain = data.daily.precipitation_probability_max[i + 1];
          return (
            <li key={d} title={label}>
              <span className="soft">{fromKey(d).toLocaleDateString("en-IE", { weekday: "short" })}</span><DayIcon size={20} strokeWidth={1.6} />
              <span className="figure">{n(data.daily.temperature_2m_max[i + 1])}° <span className="soft">{n(data.daily.temperature_2m_min[i + 1])}°</span></span>
              {rain != null && <small className="soft">{rain}% rain</small>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function PlaceSearch({ pick }: { pick: (p: Place) => void }) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Place[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
    if (query.trim().length < 2) return setFound(null);
    const stop = new AbortController();
    const t = setTimeout(() => {
      get<{ results?: { name: string; admin1?: string; country?: string; latitude: number; longitude: number }[] }>(
        `https://geocoding-api.open-meteo.com/v1/search?count=5&language=en&name=${encodeURIComponent(query.trim())}`, stop.signal,
      ).then((r) => setFound((r.results ?? []).map((p) => ({ name: p.name, region: [p.admin1, p.country].filter(Boolean).join(", "), lat: p.latitude, lon: p.longitude }))),
        () => { if (!stop.signal.aborted) setFailed(true); });
    }, 300);
    return () => { clearTimeout(t); stop.abort(); };
  }, [query]);
  return (
    <div className="place-search">
      <input className="input" placeholder="Search for a town" aria-label="Search for a town" value={query} onChange={(e) => setQuery(e.target.value)} />
      {failed && <p className="soft">{bridge.kind === "preview" ? "Weather can't load in this preview. It works in the Windows app." : "Couldn't search. Check your internet connection."}</p>}
      {found && !failed && (found.length ? <ul>{found.map((p) => <li key={`${p.lat}${p.lon}`}><button className="clip" onClick={() => { pick(p); setQuery(""); }}>{p.name} <span className="soft">{p.region}</span></button></li>)}</ul> : <p className="soft">No town by that name.</p>)}
    </div>
  );
}

const PlaceOption = ({ options, change }: WidgetProps<Options>) => (
  <div className="field"><span>Town{options.place && `: ${options.place.name}, ${options.place.region}`}</span><PlaceSearch pick={(place) => change({ place })} /></div>
);

export default define<Options>({
  type: "weather",
  name: "Weather",
  about: "Conditions now, the wind, and the next four days.",
  group: "Everyday",
  icon: CloudSun,
  size: { w: 6, h: 4, minW: 4, minH: 3 },
  options: { place: null, wind: "kmh" },
  fields: [{ kind: "choice", key: "wind", label: "Wind speed", choices: [["kmh", "Kilometres an hour"], ["mph", "Miles an hour"], ["kn", "Knots"]] }],
  Options: PlaceOption,
  Widget: Weather,
});
