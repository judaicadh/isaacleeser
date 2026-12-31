import MiniSearch from "minisearch";
import { options } from "../../search/engine";
import { source } from "../../search/records";

export const prerender = true;

const join = (...v: any[]) => v.flat(3).filter(Boolean).join(" \n ");

export const GET = () => {
  const index = new MiniSearch(options);
  index.addAll(
    source.map((r, n) => ({
      n,
      title: join(r.title, r.title2),
      people: join(r.creators, r.contributors),
      subjects: join(r.subject),
      places: join(r.fromLocation, r.toLocation),
      description: join(r.description),
      other: join(r.type, r.language, r.collection, r.date, r.hebrewdate),
      text: join(r.transcription),
    })),
  );
  return new Response(JSON.stringify(index), { headers: { "Content-Type": "application/json" } });
};
