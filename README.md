# lithuanian-radio-sdk

Lithuanian radio stations with tested stream URLs, a browser player and a Node.js helper for Discord bots. Written in TypeScript, ships ESM and CommonJS, no runtime dependencies.

```bash
npm install lithuanian-radio-sdk
```

## Stations

```ts
import { RadioCatalog } from "lithuanian-radio-sdk";

const radio = new RadioCatalog();

radio.getStations();
radio.findStation("zip fm is kasetes");
radio.getStation("zipfm");
radio.requireStation("m1");
radio.searchStations("ziniu");
radio.getByGenre("rock");
radio.getGenres();
```

| Method                  | Returns                                                         |
| ----------------------- | --------------------------------------------------------------- |
| `findStation(nameOrId)` | One station by ID or name, or `undefined`                       |
| `getStation(id)`        | One station by exact ID, or `undefined`                         |
| `requireStation(id)`    | One station by exact ID. Throws if the ID is unknown            |
| `searchStations(query)` | Every station whose ID, name, description, city or genres match |
| `getByGenre(genre)`     | Every station with that genre                                   |
| `getGenres()`           | All genres, sorted                                              |

`findStation` is the one to use for user input, such as a Discord command. It ignores case, Lithuanian diacritics, spaces and dashes, so `"zip fm is kasetes"`, `"ZIP FM Iš kasetės"` and `"zipfm-kasete"` all find the same station. A partial name like `"power hit"` returns the first station that starts with it. `searchStations` follows the same rules, but returns every match.

Each station lists one or more streams, ordered by preference. `streamUrl` is the first one.

```ts
interface RadioStation {
  id: string;
  name: string;
  description?: string;
  genres: string[];
  city?: string;
  website?: string;
  streams: {
    url: string;
    format: "mp3" | "aac" | "ogg" | "hls";
    bitrate?: number;
  }[];
  streamUrl: string;
}
```

You can add your own stations to a catalog instance. The built-in list is frozen and is not changed.

```ts
radio.addStation({
  id: "my-station",
  name: "My Station",
  genres: ["pop"],
  streams: [{ url: "https://example.com/live.mp3", format: "mp3" }],
});
```

## Web player

```ts
import { WebPlayer } from "lithuanian-radio-sdk";

const player = new WebPlayer({ volume: 0.7 });

player.on("playing", (station) => console.log("Now playing", station.name));
player.on("error", (error) => console.error(error.message));

button.onclick = () => player.play("ZIP FM Iš kasetės");
```

`play()` accepts a station name, an ID or a station object. Names are matched the same way as `findStation`, and an unknown name throws.

What the player does:

- If a stream fails, it moves on to the station's next stream.
- On an `https:` page it skips `http://` streams, because browsers block them as mixed content. If you set `proxy`, it plays them through your own server instead (see below). Override this with `secureOnly`.
- HLS streams (LRT, Jazz FM) play where the browser supports HLS natively (Safari, recent Chrome). Elsewhere, pass [hls.js](https://github.com/video-dev/hls.js) in as `hls`.
- When you start a new station before the last one has loaded, the old request is cancelled.
- Browsers only allow audio to start after a user action such as a click, so call `play()` from a click handler.

| Method                                       | Description                                             |
| -------------------------------------------- | ------------------------------------------------------- |
| `play(nameOrStation?)`                       | Play a station, or restart the current one              |
| `pause()` / `resume()` / `toggle()`          | Pause control. `resume()` reconnects to the live stream |
| `stop()`                                     | Stop and clear the current station                      |
| `setVolume(0..1)` / `getVolume()`            | Volume                                                  |
| `setMuted(bool)` / `isMuted()`               | Mute                                                    |
| `isPlaying()`                                | Whether audio is playing                                |
| `getCurrentStation()` / `getCurrentStream()` | Current station and the stream actually playing         |
| `playableStreams(station)`                   | Streams this browser can play, in order                 |
| `getAudioElement()`                          | The underlying `HTMLAudioElement`                       |
| `on(event, fn)` / `once` / `off`             | Events. `on` returns an unsubscribe function            |
| `destroy()`                                  | Stop and remove all listeners                           |

Events: `loading`, `playing`, `play`, `pause`, `stop`, `stationChange`, `volumeChange`, `error`.

Options:

```ts
new WebPlayer({
  volume: 0.7,
  preload: false,
  formats: ["mp3", "aac", "hls"],
  secureOnly: true,
  audio: existingAudioElement,
  hls: Hls,
  proxy: "/api/radio",
  catalog: myCatalog,
});
```

Pass `catalog` when you have added your own stations, so that `play("My Station")` can find them.

### Playing every station on an HTTPS site

A few stations only broadcast over `http://`. To play them on an HTTPS site, add the built-in proxy to your backend and pass its path as `proxy`. It only forwards URLs from the station list, so it can't be used as an open proxy.

Next.js (App Router), `app/api/radio/route.ts`:

```ts
import { createStreamProxy } from "lithuanian-radio-sdk";

export const dynamic = "force-dynamic";
export const GET = createStreamProxy();
```

Express or `node:http`:

```ts
import { createNodeStreamProxy } from "lithuanian-radio-sdk/node";

app.get("/api/radio", createNodeStreamProxy());
```

Then:

```ts
const player = new WebPlayer({ proxy: "/api/radio" });
```

`createStreamProxy` uses only the standard `Request` and `Response`, so it also runs in Cloudflare Workers, Deno and Bun. Pass `{ stations }` if you added your own stations to the allow list.

### React

```tsx
"use client";
import { useEffect, useRef, useState } from "react";
import {
  RadioCatalog,
  WebPlayer,
  type RadioStation,
} from "lithuanian-radio-sdk";

const radio = new RadioCatalog();

export function RadioPlayer() {
  const player = useRef<WebPlayer | null>(null);
  const [current, setCurrent] = useState<RadioStation | null>(null);

  useEffect(() => {
    const p = new WebPlayer();
    p.on("stationChange", setCurrent);
    p.on("stop", () => setCurrent(null));
    player.current = p;
    return () => p.destroy();
  }, []);

  return (
    <ul>
      {radio.getStations().map((s) => (
        <li key={s.id}>
          <button onClick={() => player.current?.play(s)}>
            {current?.id === s.id ? "▶ " : ""}
            {s.name}
          </button>
        </li>
      ))}
    </ul>
  );
}
```

Create `WebPlayer` inside `useEffect` or an event handler, not during server-side rendering.

## Discord bot (Node.js)

`@discordjs/voice` reads these stream URLs directly through ffmpeg:

```ts
import {
  createAudioPlayer,
  createAudioResource,
  joinVoiceChannel,
} from "@discordjs/voice";
import type { ChatInputCommandInteraction, GuildMember } from "discord.js";
import { RadioCatalog, getWorkingStreamUrl } from "lithuanian-radio-sdk/node";

const radio = new RadioCatalog();
const player = createAudioPlayer();

export async function radioCommand(interaction: ChatInputCommandInteraction) {
  const name = interaction.options.getString("station", true);
  const station = radio.findStation(name);
  if (!station) return interaction.reply(`Station "${name}" not found`);

  const channel = (interaction.member as GuildMember).voice.channel;
  if (!channel) return interaction.reply("Join a voice channel first");

  await interaction.deferReply();
  const url = await getWorkingStreamUrl(station);
  player.play(createAudioResource(url));
  joinVoiceChannel({
    channelId: channel.id,
    guildId: channel.guild.id,
    adapterCreator: channel.guild.voiceAdapterCreator,
  }).subscribe(player);
  await interaction.editReply(`Now playing ${station.name}`);
}
```

`getWorkingStreamUrl` checks each of the station's streams in turn and returns the first one that answers. It accepts a name, an ID or a station object, the same as `play()`, and throws if the station is unknown or none of its streams work.

For a command's autocomplete, list the stations with `radio.searchStations(input)`. If you want the audio bytes yourself, use `openStream`:

```ts
import { openStream } from "lithuanian-radio-sdk/node";

const { stream, source, icyName, abort } = await openStream("zip fm");
stream.pipe(somewhere);
```

Node helpers default to `mp3`, `aac` and `ogg`. To include HLS, pass `{ formats: ["mp3", "aac", "hls"] }`. ffmpeg handles HLS fine. Requires Node 20 or newer.

## Checking streams

```ts
import { probeStream, resolveStream } from "lithuanian-radio-sdk";

await probeStream("https://stream1.zipfm.lt/zipfm128.mp3");
await resolveStream(station, { secureOnly: true });
```

`probeStream` reads the first bytes of a stream and recognises MP3, AAC, Ogg, HLS and HTML. A response that is HTML, needs authentication or isn't audio counts as broken. Inside a browser, stream servers without CORS headers cannot be probed, so use these on the server.

To check every built-in stream:

```bash
npm run build && npm run check:streams
```

## Station list

"HTTPS" means the station has at least one `https://` stream. Stations marked "no" need the proxy above to play on an HTTPS website. They work directly in Node.js and Discord bots.

| ID                     | Name                 | Genres                          | Formats  | HTTPS |
| ---------------------- | -------------------- | ------------------------------- | -------- | ----- |
| `zipfm`                | ZIP FM               | dance, pop, electronic          | mp3      | yes   |
| `zipfm-kasete`         | ZIP FM Iš kasetės    | dance, 90s, retro               | mp3      | yes   |
| `m1`                   | M-1                  | pop, top40                      | mp3, aac | yes   |
| `m1-plius`             | M-1 Plius            | adult contemporary, pop, rock   | mp3, aac | yes   |
| `m1-dance`             | M-1 Dance            | dance, house, electronic        | mp3, aac | yes   |
| `m1-laluna`            | Laluna               | pop, top40                      | mp3, aac | yes   |
| `m1-lietus`            | Lietus               | lithuanian, pop, classic hits   | mp3, aac | yes   |
| `powerhitradio`        | Power Hit Radio      | pop, top40, dance               | mp3, aac | yes   |
| `power-gold`           | Power Gold           | classic hits, 80s, 90s          | aac      | yes   |
| `radio3`               | Radio 3              | pop, rock                       | mp3      | yes   |
| `radiocentras`         | Radiocentras         | pop, adult contemporary         | mp3      | yes   |
| `relaxfm`              | Relax FM             | easy listening, pop             | mp3      | yes   |
| `relaxfm-sentimentai`  | Relax FM Sentimentai | oldies, easy listening          | mp3      | yes   |
| `relaxfm-100-hitu`     | Relax FM 100 hitų    | pop, hits                       | mp3      | yes   |
| `radiofiesta`          | Radio Fiesta         | lithuanian, pop, dance          | mp3      | yes   |
| `rockfm`               | Rock FM              | rock                            | mp3      | yes   |
| `rockfm-web`           | Rock FM Web          | rock                            | mp3      | yes   |
| `radior`               | Radio R              | pop, russian                    | mp3      | yes   |
| `radior-energy`        | Radio R Energy       | dance, russian                  | mp3      | yes   |
| `ziniuradijas`         | Žinių radijas        | news, talk                      | mp3      | yes   |
| `easyfm`               | Easy FM              | easy listening                  | mp3      | yes   |
| `startfm`              | Start FM             | alternative, indie              | mp3      | yes   |
| `lrt-radijas`          | LRT Radijas          | news, talk, public              | hls      | yes   |
| `lrt-klasika`          | LRT Klasika          | classical, culture, public      | hls      | yes   |
| `lrt-opus`             | LRT Opus             | alternative, electronic, public | hls      | yes   |
| `jazzfm`               | Jazz FM              | jazz, soul                      | hls      | yes   |
| `goldfm`               | Gold FM              | oldies, classic hits            | mp3      | yes   |
| `gerasfm`              | Geras FM             | pop, lithuanian                 | mp3, aac | yes   |
| `topfm`                | TOP FM               | pop, top40                      | mp3      | yes   |
| `europeanhitradio`     | European Hit Radio   | pop, dance                      | mp3      | yes   |
| `vilniusfm`            | Vilnius FM           | pop                             | aac      | yes   |
| `pulsas`               | Pulsas               | pop, dance                      | mp3      | yes   |
| `neringafm`            | Neringa FM           | chill, lounge                   | aac      | yes   |
| `palanga-street-radio` | Palanga Street Radio | chill, lounge                   | mp3      | yes   |
| `znadwilii`            | Radio Znad Wilii     | polish, talk, pop               | mp3      | yes   |
| `pmr`                  | PMR                  | world                           | mp3      | yes   |
| `upsoradijas`          | Upso radijas         | pop, rock                       | mp3      | yes   |
| `fm99`                 | FM99                 | pop                             | mp3      | yes   |
| `utenosradijas`        | Utenos radijas       | pop, regional                   | mp3      | yes   |
| `tavobalsas`           | Tavo Balsas          | pop                             | mp3      | yes   |
| `taktasfm`             | Taktas FM            | pop, dance                      | mp3      | yes   |
| `kelyje`               | Kelyje               | pop, lithuanian                 | mp3      | yes   |
| `patejago`             | Patejago radijas     | pop                             | mp3      | yes   |
| `playradio`            | Play Radio           | pop, dance                      | mp3      | yes   |
| `marijosradijas`       | Marijos radijas      | religious, talk                 | mp3      | no    |
| `superfm`              | Super FM             | pop                             | mp3      | no    |
| `vaikuradijas`         | Vaikų radijas        | kids                            | mp3      | no    |
| `xfm`                  | XFM                  | pop, dance                      | mp3      | no    |
| `manofm`               | Mano FM              | pop, lithuanian                 | mp3      | no    |
| `pukas`                | Pūkas                | lithuanian, pop                 | mp3      | no    |
| `kapsai`               | Kapsai               | pop, regional                   | mp3      | no    |
| `tau`                  | Radijas Tau          | pop, regional                   | mp3      | no    |

## Migrating from 1.x

- `LithuanianRadio` is still exported, as an alias of `RadioCatalog`.
- `genre: string` has become `genres: string[]`. The new `streams` array sits alongside `streamUrl`.
- `addStation` only changes the catalog instance you call it on. It no longer changes the shared station list.
- Event handlers receive typed arguments, and `on()` returns an unsubscribe function.
- All station IDs from 1.x still exist: `zipfm`, `zipfm-kasete`, `m1`, `m1-plius`, `m1-dance`, `m1-laluna` and `m1-lietus`.
- ZIP FM Iš kasetės (`zipfm-kasete`) is still in the list, with a new stream URL. Its old radioking URL returned `401 You need to authenticate`, so the browser showed a text page and no audio played. It now uses the stream that zipfm.lt itself plays.
